import { randomUUID } from "node:crypto";
import { relative } from "node:path";
import type { Page } from "playwright-core";
import { ScreenshotFileSystem } from "../filesystem";
import { mapWithConcurrency } from "../mapWithConcurrency";
import type { PluginTask } from "../plugin";
import type ScreenshotTool from "../screenshot";
import {
  readDeletedBaselines,
  writeDeletedBaselines,
} from "../screenshots/deletedBaselines";
import {
  readCaptureManifest,
  recordCaptureOrigins,
  type ScreenshotOrigin,
  toManifestKey,
} from "../screenshots/manifest";
import {
  findRefusedConnection,
  NO_WEB_SERVER_HINT,
} from "../webServer/unreachable";
import {
  type BrowserOutcome,
  didScreenshotFail,
  filterTasks,
  getDeletedScreenshots,
  mergeBrowserOutcomes,
  selectTasks,
  type TaskCapture,
  toTaskStatus,
  withCaptureOutcome,
  withTaskError,
} from "./tasks";
import type {
  EmittableRunEvent,
  PluginCaptureResult,
  RunDetail,
  RunEvent,
  RunEventListener,
  RunLogLevel,
  RunnablePlugin,
  RunState,
  RunSummary,
  StartRunRequest,
  Target,
  TaskFailure,
  TaskRecord,
} from "./types";
import { toSerializedError } from "./types";

export type CaptureRunnerOptions = {
  /**
   * An **already initialised** `ScreenshotTool`. The runner never calls `init()`
   * or `close()` — browser lifetime belongs to the caller, so a long-lived
   * server can keep one browser warm across many runs while the CLI can keep
   * its init/close-per-run shape.
   *
   * Several of them capture every task once each, one after the other, and the
   * task gets one result. Plugins discover with the first.
   */
  screenshotTool: ScreenshotTool | readonly ScreenshotTool[];
  plugins: RunnablePlugin[];
  /** Defaults to the screenshot tool's output directory. */
  outputDir?: string;
  /**
   * Filesystem used to clear `actual/` and `diff/`. Defaults to the screenshot
   * tool's own instance, falling back to one built from `outputDir`.
   */
  fileSystem?: ScreenshotFileSystem;
  /** Stable run id. Generated when omitted. */
  id?: string;
  /** Injectable clock, for deterministic tests. */
  now?: () => number;
  /**
   * Runs after `run:start` and before anything is cleared or discovered —
   * the engine starts its web servers here. Its log lines become run events,
   * and a rejection fails the run with `actual/` still intact.
   */
  prepare?: (
    log: (level: RunLogLevel, message: string) => void,
  ) => Promise<void>;
  /**
   * The advice appended to a refused connection, given the origin that
   * refused when the error names one. Defaults to suggesting a `webServer`.
   */
  explainUnreachable?: (origin: string | undefined) => string;
};

/**
 * Orchestrates a single capture run: discover → filter → execute, emitting
 * typed events as it goes.
 *
 * Deliberately free of any presentation or process concerns — no logger calls,
 * no `chalk`, no `process.exit`. Consumers render the events however they like:
 * the CLI writes them to the terminal, the server streams them over SSE.
 *
 * One instance represents one run. Create a new one per run.
 */
export class CaptureRunner {
  readonly id: string;

  /** The first of `screenshotTools`. */
  private readonly screenshotTool: ScreenshotTool;
  private readonly screenshotTools: readonly ScreenshotTool[];
  private readonly plugins: RunnablePlugin[];
  private readonly outputDir: string;
  private readonly fileSystem: ScreenshotFileSystem;
  private readonly now: () => number;
  private readonly prepare: CaptureRunnerOptions["prepare"];
  private readonly explainUnreachable: (origin: string | undefined) => string;
  private readonly listeners = new Set<RunEventListener>();
  private readonly controller = new AbortController();

  private seq = 0;
  private state: RunState = "idle";
  private request: StartRunRequest = {};
  private startedAt = 0;
  private finishedAt: number | undefined;
  private error: unknown;
  private anyTasksRan = false;
  private deletedScreenshots: string[] = [];
  private readonly taskRecords = new Map<string, TaskRecord>();
  private readonly failures: TaskFailure[] = [];
  private started = false;

  /**
   * Which task currently owns each pooled page.
   *
   * Tasks run concurrently, one per page, so the page is what disambiguates
   * the capture sink's reports. Populated only while a task is executing.
   */
  private readonly taskByPage = new Map<unknown, ScreenshotOrigin>();
  /**
   * What the task on each page has captured so far, by screenshot name: a
   * plugin that captures the same screenshot again means the last one.
   */
  private readonly capturesByPage = new Map<
    unknown,
    Map<string, TaskCapture>
  >();
  /**
   * Which task captured each file of this run, by its name in lower case:
   * macOS and Windows keep one file for names that differ in case only.
   */
  private readonly fileOwners = new Map<
    string,
    { origin: ScreenshotOrigin; tool: ScreenshotTool }
  >();
  /** What a task did to another's file, by the page it is running on. */
  private readonly overwritesByPage = new Map<unknown, string>();
  /** Screenshot name → the task that captured it, for the capture manifest. */
  private readonly capturedOrigins = new Map<string, ScreenshotOrigin>();

  constructor(options: CaptureRunnerOptions) {
    this.screenshotTools = [options.screenshotTool].flat();
    const [first] = this.screenshotTools;
    if (!first) {
      throw new Error("CaptureRunner needs at least one ScreenshotTool");
    }
    this.screenshotTool = first;
    this.plugins = options.plugins;
    this.outputDir = options.outputDir ?? first.outputDir;
    this.fileSystem =
      options.fileSystem ??
      first.filesystem ??
      new ScreenshotFileSystem(this.outputDir);
    this.id = options.id ?? randomUUID();
    this.now = options.now ?? (() => Date.now());
    this.prepare = options.prepare;
    this.explainUnreachable =
      options.explainUnreachable ?? (() => NO_WEB_SERVER_HINT);
  }

  /** Subscribe to run events. Returns an unsubscribe function. */
  on(listener: RunEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  /**
   * Request cancellation. In-flight tasks finish (Playwright gives us no safe
   * mid-screenshot abort), but no further tasks are started.
   */
  abort(): void {
    if (this.state === "completed" || this.state === "failed") {
      return;
    }
    this.controller.abort();
  }

  getSummary(): RunSummary {
    const tasks = [...this.taskRecords.values()];
    const completedTasks = tasks.filter(
      (task) => task.status !== "pending" && task.status !== "running",
    ).length;

    return {
      id: this.id,
      state: this.state,
      request: this.request,
      startedAt: this.startedAt,
      finishedAt: this.finishedAt,
      durationMs:
        this.finishedAt === undefined
          ? undefined
          : this.finishedAt - this.startedAt,
      totalTasks: tasks.length,
      completedTasks,
      failedTasks: this.failures.length,
      deletedScreenshots: this.deletedScreenshots,
      anyTasksRan: this.anyTasksRan,
      error:
        this.error === undefined ? undefined : toSerializedError(this.error),
    };
  }

  getDetail(): RunDetail {
    return {
      ...this.getSummary(),
      tasks: [...this.taskRecords.values()],
      failures: [...this.failures],
    };
  }

  /**
   * Whether the run produced at least one failing screenshot or detected a
   * deleted baseline — the condition the CLI exits non-zero on.
   */
  get hasScreenshotFailure(): boolean {
    return this.failures.length > 0 || this.deletedScreenshots.length > 0;
  }

  private emit(event: EmittableRunEvent): void {
    this.seq += 1;
    const full = {
      ...event,
      seq: this.seq,
      runId: this.id,
      at: this.now(),
    } as RunEvent;

    for (const listener of this.listeners) {
      try {
        listener(full);
      } catch {
        // A misbehaving observer must never take down the run.
      }
    }
  }

  private log(level: RunLogLevel, message: string, ...args: unknown[]): void {
    this.emit({ type: "log", level, message, args });
  }

  /**
   * Run the capture. Resolves with the final detail; rejects if a plugin threw,
   * after emitting `run:error`.
   */
  async run(request: StartRunRequest = {}): Promise<RunDetail> {
    if (this.started) {
      throw new Error(`Run ${this.id} has already been started`);
    }
    this.started = true;

    this.request = request;
    this.startedAt = this.now();
    this.emit({ type: "run:start", request });

    // For the duration of the run, the tool's own output becomes part of the
    // event stream rather than going straight to whatever logger this process
    // happens to have. That is what lets a client watching a remote run see
    // "Screenshot saved" and the retry warnings at all.
    this.attachToolLogSink();
    this.attachToolCaptureSink();

    try {
      try {
        if (this.prepare) {
          // Not `idle`: starting the app can take as long as a build, and a
          // client polling the run should see it working.
          this.state = "discovering";
          await this.prepare((level, message) => this.log(level, message));
        }

        if (request.clearActual ?? true) {
          this.log("debug", `Cleaning output directory: ${this.outputDir}`);
          this.fileSystem.clearActual();
          this.fileSystem.clearDiff();
        }

        const pluginTasks = await this.discover(request);

        if (!this.controller.signal.aborted) {
          await this.execute(pluginTasks);
        }
      } catch (thrown) {
        const error = this.toUnreachableError(thrown) ?? thrown;
        this.error = error;
        this.state = "failed";
        this.finishedAt = this.now();
        this.emit({ type: "run:error", error: toSerializedError(error) });
        throw error;
      }

      await this.collectDeleted();

      // Before the terminal event, not after: consumers refresh their
      // screenshot index the moment they see `run:complete`, and a manifest
      // written after that would leave the re-capture button dark until the
      // next refresh.
      await this.persistCaptureOrigins();

      this.finishedAt = this.now();
      this.state = this.controller.signal.aborted ? "cancelled" : "completed";

      if (this.state === "cancelled") {
        this.emit({ type: "run:cancelled" });
      }

      const summary = this.getSummary();
      this.emit({ type: "run:complete", summary });

      return this.getDetail();
    } finally {
      this.detachToolLogSink();
      this.detachToolCaptureSink();
      // Runs after the terminal event on purpose: a cancelled or failed run
      // still captured something, and the origins it did record are what make
      // those screenshots re-capturable.
      await this.persistCaptureOrigins();
    }
  }

  /**
   * Route `ScreenshotTool`'s log output through this run's events.
   *
   * Guarded rather than called outright: tests inject minimal stand-ins for the
   * tool, and a fake without the method should not fail a run.
   */
  private attachToolLogSink(): void {
    for (const tool of this.screenshotTools) {
      tool.setLogSink?.((level, message, ...args) => {
        this.log(level, message, ...args);
      });
    }
  }

  private detachToolLogSink(): void {
    for (const tool of this.screenshotTools) {
      tool.setLogSink?.(null);
    }
  }

  /**
   * Record which task produces which screenshot file, and how it compared.
   *
   * Guarded like the log sink: tests inject minimal tool stand-ins, and one
   * without the method must not fail a run — it only loses the manifest.
   */
  private attachToolCaptureSink(): void {
    for (const tool of this.screenshotTools) {
      this.attachCaptureSinkTo(tool);
    }
  }

  private attachCaptureSinkTo(tool: ScreenshotTool): void {
    tool.setCaptureSink?.((page, filename, details) => {
      const origin = this.taskByPage.get(page);
      if (!origin) {
        return;
      }

      const name = toManifestKey(filename);
      this.capturedOrigins.set(name, origin);

      const owner = this.fileOwners.get(name.toLowerCase());
      if (!owner) {
        this.fileOwners.set(name.toLowerCase(), { origin, tool });
      } else if (
        owner.tool !== tool ||
        owner.origin.taskId !== origin.taskId ||
        owner.origin.plugin !== origin.plugin
      ) {
        this.overwritesByPage.set(
          page,
          `Screenshot "${name}" was already captured by task "${owner.origin.taskId}" of ${owner.origin.plugin}, and one of the two replaced the other. Give them different names.`,
        );
      }

      if (details) {
        const { comparisonResult, filepath } = details;
        this.capturesByPage.get(page)?.set(name, {
          name,
          filepath,
          status: !comparisonResult
            ? "new"
            : comparisonResult.passed
              ? "passed"
              : "changed",
        });
      }
    });
  }

  private detachToolCaptureSink(): void {
    for (const tool of this.screenshotTools) {
      tool.setCaptureSink?.(null);
    }
    this.taskByPage.clear();
    this.capturesByPage.clear();
    this.fileOwners.clear();
    this.overwritesByPage.clear();
  }

  /**
   * Write what this run learned about screenshot origins.
   *
   * Idempotent, because it is called once on the happy path and again from
   * `run`'s `finally` for the paths that never reach it. Existing entries are
   * preserved and only names that no longer exist on disk are dropped, so a
   * run of one task does not erase every other screenshot's origin.
   */
  private async persistCaptureOrigins(): Promise<void> {
    if (this.capturedOrigins.size === 0) {
      return;
    }

    const origins = Object.fromEntries(this.capturedOrigins);
    this.capturedOrigins.clear();

    let knownNames: string[] | undefined;
    try {
      const [actual, expected] = await Promise.all([
        this.fileSystem.getActualScreenshots(),
        this.fileSystem.getExpectedScreenshots(),
      ]);
      knownNames = [
        ...actual.map((file) =>
          toManifestKey(relative(this.fileSystem.getActualDir(), file)),
        ),
        ...expected.map((file) =>
          toManifestKey(relative(this.fileSystem.getExpectedDir(), file)),
        ),
      ];
    } catch {
      // Could not enumerate what exists, so prune nothing rather than
      // discarding entries that are probably still valid.
      knownNames = undefined;
    }

    const written = await recordCaptureOrigins(
      this.outputDir,
      origins,
      knownNames,
    );

    if (!written) {
      this.log(
        "debug",
        "Could not write the capture manifest; re-capturing a single screenshot may be unavailable.",
      );
    }
  }

  private async discover(
    request: StartRunRequest,
  ): Promise<{ plugin: RunnablePlugin; tasks: PluginTask[] }[]> {
    this.state = "discovering";

    const wanted = request.plugins ? new Set(request.plugins) : undefined;
    const plugins = wanted
      ? this.plugins.filter((plugin) => wanted.has(plugin.name))
      : this.plugins;

    this.emit({
      type: "discover:start",
      plugins: plugins.map((plugin) => plugin.name),
    });

    const pluginTasks = await Promise.all(
      plugins.map(async (plugin) => {
        this.log("debug", `Discovering tasks for plugin: ${plugin.name}`);
        const tasks = await plugin.discover(this.screenshotTool);
        this.emit({
          type: "discover:plugin",
          plugin: plugin.name,
          taskCount: tasks.length,
        });
        return { plugin, tasks };
      }),
    );

    const targets: Target[] = pluginTasks.flatMap(({ plugin, tasks }) =>
      tasks.map((task) => ({
        id: task.id,
        url: task.url,
        plugin: plugin.name,
      })),
    );

    this.emit({
      type: "discover:complete",
      targets,
      totalTasks: targets.length,
    });

    if (request.filter === undefined && request.taskIds === undefined) {
      return pluginTasks;
    }

    const applied: { plugin: string; before: number; after: number }[] = [];

    // Over every plugin's tasks at once: an exact id in one of them means that
    // task alone, not also what contains it in another.
    const matching =
      request.filter === undefined
        ? undefined
        : new Set(
            filterTasks(
              pluginTasks.flatMap(({ tasks }) => tasks),
              request.filter,
            ),
          );

    for (const entry of pluginTasks) {
      const before = entry.tasks.length;
      let tasks = entry.tasks;

      if (matching) {
        tasks = tasks.filter((task) => matching.has(task));
      }
      if (request.taskIds !== undefined) {
        tasks = selectTasks(tasks, request.taskIds);
      }

      entry.tasks = tasks;
      applied.push({ plugin: entry.plugin.name, before, after: tasks.length });
    }

    this.emit({
      type: "filter:applied",
      filter: request.filter,
      taskIds: request.taskIds,
      plugins: applied,
    });

    return pluginTasks;
  }

  private async execute(
    pluginTasks: { plugin: RunnablePlugin; tasks: PluginTask[] }[],
  ): Promise<void> {
    this.state = "running";

    for (const { plugin, tasks } of pluginTasks) {
      if (tasks.length === 0) {
        continue;
      }

      if (this.controller.signal.aborted) {
        return;
      }

      this.anyTasksRan = true;
      let pluginHasFailure = false;

      for (const task of tasks) {
        this.taskRecords.set(task.id, {
          id: task.id,
          url: task.url,
          plugin: plugin.name,
          status: "pending",
        });
      }

      this.emit({
        type: "plugin:start",
        plugin: plugin.name,
        taskCount: tasks.length,
      });

      this.log(
        "debug",
        `Processing ${tasks.length} tasks with concurrency ${this.screenshotTool.concurrency}`,
      );

      let completedTasks = 0;
      /** By browser and worker: a page is set up once. */
      const pageContexts = new Map<string, unknown>();

      const results = await mapWithConcurrency(
        this.screenshotTool.concurrency,
        tasks,
        async (task, workerIndex) => {
          if (this.controller.signal.aborted) {
            return undefined;
          }

          const record = this.taskRecords.get(task.id);
          if (record) {
            record.status = "running";
          }

          this.emit({
            type: "task:start",
            plugin: plugin.name,
            taskId: task.id,
            url: task.url,
          });

          const taskStart = this.now();
          const outcomes: BrowserOutcome[] = [];
          for (const [toolIndex, tool] of this.screenshotTools.entries()) {
            const page = tool.getPageFromPool(workerIndex);
            const key = `${toolIndex}:${workerIndex}`;
            if (!pageContexts.has(key) && plugin.initPage) {
              pageContexts.set(key, await plugin.initPage(page, tool));
            }
            outcomes.push({
              browser: tool.browserType,
              result: await this.executeTask(
                plugin,
                task,
                tool,
                page,
                pageContexts.get(key),
              ),
            });
          }
          const result = mergeBrowserOutcomes(outcomes);
          const durationMs = this.now() - taskStart;

          completedTasks++;

          const failed = didScreenshotFail(result);
          const status = toTaskStatus(result);
          const typedResult = result as PluginCaptureResult | undefined;

          if (record) {
            record.status = status;
            record.durationMs = durationMs;
            record.result = typedResult;
          }

          if (failed) {
            pluginHasFailure = true;
            this.failures.push({
              taskId: task.id,
              taskUrl: task.url,
              result: typedResult ?? {},
              pluginName: plugin.name,
            });
          }

          this.emit({
            type: "task:complete",
            plugin: plugin.name,
            taskId: task.id,
            url: task.url,
            status,
            completed: completedTasks,
            total: tasks.length,
            durationMs,
            result: typedResult,
          });

          return result;
        },
      );

      this.emit({
        type: "plugin:complete",
        plugin: plugin.name,
        resultCount: results.length,
        failed: pluginHasFailure,
      });
    }
  }

  /** Run one task in one browser, and judge it by what it captured there. */
  private async executeTask(
    plugin: RunnablePlugin,
    task: PluginTask,
    tool: ScreenshotTool,
    page: Page,
    context: unknown,
  ): Promise<unknown> {
    // Claim the page for this task so the capture sink can attribute the files
    // written during `execute` — including variants, whose filenames only the
    // tool ever sees.
    this.taskByPage.set(page, { taskId: task.id, plugin: plugin.name });
    const captures = new Map<string, TaskCapture>();
    this.capturesByPage.set(page, captures);
    let result: unknown;
    let overwrite: string | undefined;
    try {
      result = await plugin.execute(task, page, tool, context);
    } finally {
      this.taskByPage.delete(page);
      this.capturesByPage.delete(page);
      overwrite = this.overwritesByPage.get(page);
      this.overwritesByPage.delete(page);
    }

    result = withCaptureOutcome(this.explainTaskError(result), [
      ...captures.values(),
    ]);
    // Neither comparison can be trusted: one of them describes a file that is
    // no longer there.
    return overwrite ? withTaskError(result, overwrite) : result;
  }

  /**
   * The message for a refused connection: where, and what to do about it.
   *
   * Identical for every task that hit the same server — no task id, no path —
   * so a report can collapse 300 of them into one line.
   */
  private unreachableMessage(origin: string | undefined): string {
    const where = origin ?? "the app under test";
    return `Cannot reach ${where}: connection refused. ${this.explainUnreachable(origin)}`;
  }

  private toUnreachableError(error: unknown): Error | undefined {
    const refused = findRefusedConnection(error);
    if (!refused) {
      return undefined;
    }
    return new Error(this.unreachableMessage(refused.origin), {
      cause: error,
    });
  }

  /**
   * Replace a plugin's refused-connection error with the explained one.
   *
   * Reads the result rather than asking the plugin, so third-party plugins get
   * the same message without an API change.
   */
  private explainTaskError(result: unknown): unknown {
    const error = (result as PluginCaptureResult | undefined)?.error;
    if (error === undefined || error === null) {
      return result;
    }

    const refused = findRefusedConnection(error);
    if (!refused) {
      return result;
    }

    return {
      ...(result as PluginCaptureResult),
      error: this.unreachableMessage(refused.origin),
    };
  }

  private async collectDeleted(): Promise<void> {
    if (!this.anyTasksRan) {
      return;
    }

    try {
      this.deletedScreenshots = await this.confirmDeleted(
        await getDeletedScreenshots(this.outputDir),
      );
    } catch (error) {
      this.log("warn", "Could not check for deleted screenshots:", error);
      return;
    }

    if (
      !(await writeDeletedBaselines(this.outputDir, this.deletedScreenshots))
    ) {
      this.log(
        "warn",
        "Could not record the deleted screenshots; they will not be listed for approval.",
      );
    }
  }

  /**
   * Of the baselines without a capture, those this run established are gone.
   *
   * Approving a deletion removes the baseline, so "was not captured" is not
   * enough. A run in which every task went through covers everything. Any other
   * can only speak for a baseline whose task it knows, from the manifest: gone
   * when that task ran and no longer captured it, or was not discovered at all.
   */
  private async confirmDeleted(withoutCapture: string[]): Promise<string[]> {
    const { filter, taskIds, plugins } = this.request;
    const partial =
      filter !== undefined ||
      taskIds !== undefined ||
      plugins !== undefined ||
      this.controller.signal.aborted;
    const wentThrough = ({ status }: TaskRecord) =>
      status !== "failed" && status !== "pending" && status !== "running";

    if (!partial && [...this.taskRecords.values()].every(wentThrough)) {
      return withoutCapture;
    }

    const [manifest, alreadyDeleted] = await Promise.all([
      readCaptureManifest(this.outputDir),
      readDeletedBaselines(this.outputDir),
    ]);

    return withoutCapture.filter((filename) => {
      const name = toManifestKey(filename);
      const origin = manifest.screenshots[name];
      const record = origin && this.taskRecords.get(origin.taskId);

      if (record && record.plugin === origin.plugin) {
        return wentThrough(record);
      }
      return alreadyDeleted.has(name) || (!partial && origin !== undefined);
    });
  }
}

export type { TaskRecord };
