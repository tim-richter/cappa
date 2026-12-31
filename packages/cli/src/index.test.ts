import path from "node:path";
import type {
  DiffConfig,
  DiffOptions,
  RunDetail,
  RunEvent,
  Screenshot,
} from "@cappa/core";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

const fsMock = {
  existsSync: vi.fn(),
  rmSync: vi.fn(),
  mkdirSync: vi.fn(),
  copyFileSync: vi.fn(),
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
  unlinkSync: vi.fn(),
};

vi.mock("node:fs", () => ({
  __esModule: true,
  default: fsMock,
  ...fsMock,
}));

const screenshotToolInstances: Array<{
  options: unknown;
  close: ReturnType<typeof vi.fn>;
  init: ReturnType<typeof vi.fn>;
  concurrency: number;
  getPageFromPool: ReturnType<typeof vi.fn>;
}> = [];

const screenshotFileSystemInstances: Array<{
  outputDir: string;
  clearActual: ReturnType<typeof vi.fn>;
  clearDiff: ReturnType<typeof vi.fn>;
  approveFromActualPath: ReturnType<typeof vi.fn>;
  approveScreenshots: ReturnType<typeof vi.fn>;
  getActualScreenshots: ReturnType<typeof vi.fn>;
  getDiffScreenshots: ReturnType<typeof vi.fn>;
  getExpectedScreenshots: ReturnType<typeof vi.fn>;
}> = [];

const imagesMatchMock = vi.fn();
const groupScreenshotsMock = vi.fn();
const localEngineInstances: Array<{
  options: unknown;
  close: ReturnType<typeof vi.fn>;
}> = [];

vi.mock("@cappa/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@cappa/core")>();

  type EngineOptions = {
    outputDir: string;
    plugins: unknown[];
    diff?: DiffOptions;
    retries?: number;
  };

  class MockScreenshotTool {
    options: unknown;
    close: ReturnType<typeof vi.fn<() => Promise<void>>>;
    init: ReturnType<typeof vi.fn<() => Promise<void>>>;
    concurrency: number;
    getPageFromPool: ReturnType<typeof vi.fn>;

    constructor(options: unknown) {
      this.options = options;
      this.close = vi.fn<() => Promise<void>>();
      this.init = vi.fn<() => Promise<void>>();
      this.concurrency = 1;
      this.getPageFromPool = vi.fn();
      screenshotToolInstances.push(this);
    }
  }

  class MockScreenshotFileSystem {
    outputDir: string;
    clearActual: ReturnType<typeof vi.fn>;
    clearDiff: ReturnType<typeof vi.fn>;
    approveFromActualPath: ReturnType<typeof vi.fn>;
    approveScreenshots: ReturnType<typeof vi.fn>;
    getActualScreenshots: ReturnType<typeof vi.fn>;
    getDiffScreenshots: ReturnType<typeof vi.fn>;
    getExpectedScreenshots: ReturnType<typeof vi.fn>;

    constructor(outputDir: string) {
      this.outputDir = outputDir;
      this.clearActual = vi.fn();
      this.clearDiff = vi.fn();
      const approveFromActualPath = vi.fn().mockResolvedValue({
        actualPath: "",
        expectedPath: "",
        diffPath: "",
      });
      this.approveFromActualPath = approveFromActualPath;
      this.getActualScreenshots = vi.fn();
      this.getDiffScreenshots = vi.fn();
      this.getExpectedScreenshots = vi.fn();
      this.approveScreenshots = vi.fn(
        async (screenshots: Screenshot[], diff: DiffOptions) => {
          const root = path.dirname(path.join(outputDir, "actual"));
          for (const screenshot of screenshots) {
            if (screenshot.category === "new") {
              await approveFromActualPath(
                path.resolve(root, screenshot.actualPath),
              );
            } else if (screenshot.category === "deleted") {
              fsMock.unlinkSync(path.resolve(root, screenshot.expectedPath));
            } else if (screenshot.category === "changed") {
              fsMock.unlinkSync(path.resolve(root, screenshot.diffPath));
              await approveFromActualPath(
                path.resolve(root, screenshot.actualPath),
              );
            } else if (screenshot.category === "passed") {
              if (!screenshot.expectedPath) {
                throw new Error(
                  "Expected path is required for passed screenshots",
                );
              }

              const matches = await imagesMatchMock(
                path.resolve(root, screenshot.actualPath),
                path.resolve(root, screenshot.expectedPath),
                diff.type === "gmsd"
                  ? { threshold: diff.threshold }
                  : (diff as DiffConfig),
              );

              if (!matches) {
                await approveFromActualPath(
                  path.resolve(root, screenshot.actualPath),
                );
              }
            }
          }
        },
      );
      screenshotFileSystemInstances.push(this);
    }
  }

  // `collectScreenshots` calls `groupScreenshots` through a relative import
  // inside `@cappa/core`, so mocking the package export alone would not reach
  // it. Re-implement the (tiny) glob-and-delegate here so both entry points
  // route through the same spy.
  const collectViaMocks = async (outputDir: string) => {
    const listPngs = async (dir: string) =>
      Array.fromAsync(await globMock(path.resolve(outputDir, dir, "**/*.png")));

    const [actualScreenshots, expectedScreenshots, diffScreenshots] =
      await Promise.all([
        listPngs("actual"),
        listPngs("expected"),
        listPngs("diff"),
      ]);

    return groupScreenshotsMock(
      actualScreenshots,
      expectedScreenshots,
      diffScreenshots,
      outputDir,
    );
  };

  return {
    ...actual,
    groupScreenshots: (...args: unknown[]) => groupScreenshotsMock(...args),
    collectScreenshots: collectViaMocks,
    // A functional stand-in rather than an inert double: it drives the *real*
    // `CaptureRunner` over the mocked browser layer below, so the capture tests
    // still exercise discovery, execution and deleted-baseline detection
    // through the same code path the command now takes. The real `LocalEngine`
    // cannot be used directly here because it reaches for `ScreenshotTool` and
    // `ScreenshotFileSystem` through relative imports that this package-level
    // mock does not intercept.
    //
    // The run is awaited inside `startRun` and its events buffered, so
    // `subscribeRun` can replay them synchronously. The real engine buffers and
    // replays too; doing it eagerly just makes the tests deterministic.
    LocalEngine: class {
      options: EngineOptions;
      tool: MockScreenshotTool;
      fileSystem: MockScreenshotFileSystem;
      events: RunEvent[] = [];
      detail: RunDetail | undefined;
      close: ReturnType<typeof vi.fn>;

      constructor(options: EngineOptions) {
        this.options = options;
        this.tool = new MockScreenshotTool(options);
        this.fileSystem = new MockScreenshotFileSystem(options.outputDir);
        this.close = vi.fn(async () => {
          await this.tool.close();
        });
        localEngineInstances.push(this);
      }

      async startRun(request: Record<string, unknown>) {
        const runner = new actual.CaptureRunner({
          screenshotTool: this.tool as never,
          plugins: this.options.plugins as never,
          outputDir: this.options.outputDir,
          fileSystem: this.fileSystem as never,
        });

        runner.on((entry) => {
          this.events.push(entry);
        });

        await this.tool.init();

        try {
          this.detail = await runner.run(request);
        } catch {
          // Mirrors the real engine: the failure is on the event stream and in
          // the detail, so it is not re-thrown out of `startRun`.
          this.detail = runner.getDetail();
        }

        return runner.getSummary();
      }

      subscribeRun(_id: string, onEvent: (entry: RunEvent) => void) {
        for (const entry of this.events) {
          onEvent(entry);
        }
        return () => {};
      }

      async getRun() {
        return this.detail;
      }

      async listScreenshots() {
        return collectViaMocks(this.options.outputDir);
      }
    },
    ScreenshotTool: MockScreenshotTool,
    ScreenshotFileSystem: MockScreenshotFileSystem,
  };
});

const createLoggerInstance = () => ({
  level: 4,
  debug: vi.fn(),
  log: vi.fn(),
  info: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
  box: vi.fn(),
  start: vi.fn(),
});

let loggerInstance = createLoggerInstance();
const getLoggerMock = vi.fn(() => loggerInstance);
const initLoggerMock = vi.fn(() => loggerInstance);

vi.mock("@cappa/logger", () => ({
  getLogger: getLoggerMock,
  initLogger: initLoggerMock,
}));

const serverInstances: Array<{ listen: ReturnType<typeof vi.fn> }> = [];
const createServerMock = vi.fn(async () => {
  const server = {
    listen: vi.fn().mockResolvedValue(undefined),
  };
  serverInstances.push(server);
  return server;
});

vi.mock("@cappa/server", () => ({
  createServer: createServerMock,
  isLoopbackHost: (host: string) =>
    host === "localhost" || host === "127.0.0.1" || host.startsWith("127."),
}));

const globMock = vi.fn().mockResolvedValue([]);

vi.mock("node:fs/promises", () => ({
  __esModule: true,
  glob: globMock,
}));

const loadConfigMock = vi.fn();
const getConfigMock = vi.fn();
vi.mock("@cappa/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@cappa/config")>();

  return {
    // Keep the real `defaultConfig` template — the init test asserts on it.
    ...actual,
    loadConfig: loadConfigMock,
    getConfig: getConfigMock,
  };
});

const identity = (value: string) => value;
vi.mock("chalk", () => ({
  __esModule: true,
  default: {
    yellow: identity,
    red: identity,
    green: identity,
    blue: identity,
    bold: identity,
    dim: identity,
    cyan: identity,
    gray: identity,
  },
  yellow: identity,
  red: identity,
  green: identity,
  blue: identity,
  bold: identity,
  dim: identity,
  cyan: identity,
  gray: identity,
}));

let run: typeof import("./index").run;
const originalArgv = [...process.argv];

beforeAll(async () => {
  ({ run } = await import("./index"));
});

beforeEach(() => {
  Object.values(fsMock).forEach((mockFn) => {
    mockFn.mockReset();
  });
  imagesMatchMock.mockReset();
  screenshotToolInstances.length = 0;
  screenshotFileSystemInstances.length = 0;
  serverInstances.length = 0;
  localEngineInstances.length = 0;
  createServerMock.mockClear();
  globMock.mockReset();
  globMock.mockImplementation(() => Promise.resolve([]));
  loadConfigMock.mockReset();
  getConfigMock.mockReset();
  groupScreenshotsMock.mockReset();
  groupScreenshotsMock.mockResolvedValue([]);

  fsMock.existsSync.mockReturnValue(false);

  loggerInstance = createLoggerInstance();
  getLoggerMock.mockReset();
  getLoggerMock.mockImplementation(() => loggerInstance);
  initLoggerMock.mockReset();
  initLoggerMock.mockImplementation(() => loggerInstance);
});

afterEach(() => {
  process.argv = [...originalArgv];
  process.exitCode = undefined;
  delete process.env.CI;
  delete process.env.CAPPA_TOKEN;
});

describe("cappa CLI", () => {
  test("capture command cleans directories and runs plugins", async () => {
    const pluginExecute = vi.fn().mockResolvedValue(undefined);
    const pluginDiscover = vi.fn().mockResolvedValue([]);

    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screenshots",
      diff: { threshold: 0.2 },
      retries: 5,
      plugins: [
        { name: "plugin", discover: pluginDiscover, execute: pluginExecute },
      ],
    });

    process.argv = ["node", "cappa", "capture"];
    await run();

    expect(getConfigMock).toHaveBeenCalled();
    expect(screenshotFileSystemInstances).toHaveLength(1);
    expect(screenshotFileSystemInstances[0]).toMatchObject({
      outputDir: "/tmp/screenshots",
    });
    expect(screenshotFileSystemInstances[0]?.clearActual).toHaveBeenCalled();
    expect(screenshotFileSystemInstances[0]?.clearDiff).toHaveBeenCalled();

    expect(pluginDiscover).toHaveBeenCalledTimes(1);
    expect(pluginExecute).toHaveBeenCalledTimes(0); // No tasks to execute
    expect(screenshotToolInstances).toHaveLength(1);
    expect(pluginDiscover).toHaveBeenCalledWith(screenshotToolInstances[0]);
    expect(screenshotToolInstances[0]?.close).toHaveBeenCalled();
    expect(screenshotToolInstances[0]).toMatchObject({
      options: {
        outputDir: "/tmp/screenshots",
        diff: { threshold: 0.2 },
        retries: 5,
      },
    });
  });

  test("capture command does not trigger onFail callback without ci mode", async () => {
    const onFail = vi.fn().mockResolvedValue(undefined);

    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screenshots",
      diff: { threshold: 0.2 },
      retries: 2,
      concurrency: 1,
      plugins: [],
      onFail,
    });

    process.argv = ["node", "cappa", "capture"];

    await run();

    // onFail should not be called by capture command
    expect(onFail).not.toHaveBeenCalled();
    expect(groupScreenshotsMock).not.toHaveBeenCalled();
  });

  test("capture --ci triggers onFail callback with failing screenshots", async () => {
    const onFail = vi.fn().mockResolvedValue(undefined);

    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screenshots",
      diff: { threshold: 0.2 },
      retries: 2,
      concurrency: 1,
      plugins: [],
      onFail,
    });

    globMock.mockImplementation((pattern: string) => {
      if (pattern.includes("/actual/")) {
        return Promise.resolve([
          "/tmp/screenshots/actual/button.png",
          "/tmp/screenshots/actual/passed.png",
        ]);
      }
      if (pattern.includes("/expected/")) {
        return Promise.resolve([
          "/tmp/screenshots/expected/button.png",
          "/tmp/screenshots/expected/passed.png",
        ]);
      }
      if (pattern.includes("/diff/")) {
        return Promise.resolve(["/tmp/screenshots/diff/button.png"]);
      }

      return Promise.resolve([]);
    });

    groupScreenshotsMock.mockReturnValue([
      {
        id: "1",
        name: "button",
        category: "changed",
        actualPath: "actual/button.png",
        expectedPath: "expected/button.png",
        diffPath: "diff/button.png",
      },
      {
        id: "2",
        name: "passed",
        category: "passed",
        actualPath: "actual/passed.png",
        expectedPath: "expected/passed.png",
      },
    ]);

    process.argv = ["node", "cappa", "capture", "--ci"];

    await run();

    expect(groupScreenshotsMock).toHaveBeenCalledWith(
      [
        "/tmp/screenshots/actual/button.png",
        "/tmp/screenshots/actual/passed.png",
      ],
      [
        "/tmp/screenshots/expected/button.png",
        "/tmp/screenshots/expected/passed.png",
      ],
      ["/tmp/screenshots/diff/button.png"],
      "/tmp/screenshots",
    );

    expect(onFail).toHaveBeenCalledWith([
      expect.objectContaining({
        id: "1",
        name: "button",
        category: "changed",
        actualPath: "actual/button.png",
        expectedPath: "expected/button.png",
        diffPath: "diff/button.png",
        absoluteActualPath: path.resolve(
          "/tmp/screenshots",
          "actual/button.png",
        ),
        absoluteExpectedPath: path.resolve(
          "/tmp/screenshots",
          "expected/button.png",
        ),
        absoluteDiffPath: path.resolve("/tmp/screenshots", "diff/button.png"),
      }),
    ]);
  });

  test("capture command triggers onFail callback when CI=true", async () => {
    const onFail = vi.fn().mockResolvedValue(undefined);

    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screenshots",
      diff: { threshold: 0.2 },
      retries: 2,
      concurrency: 1,
      plugins: [],
      onFail,
    });

    globMock.mockImplementation((pattern: string) => {
      if (pattern.includes("/actual/")) {
        return Promise.resolve(["/tmp/screenshots/actual/button.png"]);
      }
      if (pattern.includes("/expected/")) {
        return Promise.resolve(["/tmp/screenshots/expected/button.png"]);
      }
      if (pattern.includes("/diff/")) {
        return Promise.resolve(["/tmp/screenshots/diff/button.png"]);
      }

      return Promise.resolve([]);
    });

    groupScreenshotsMock.mockReturnValue([
      {
        id: "1",
        name: "button",
        category: "changed",
        actualPath: "actual/button.png",
        expectedPath: "expected/button.png",
        diffPath: "diff/button.png",
      },
    ]);

    process.env.CI = "true";
    process.argv = ["node", "cappa", "capture"];

    await run();

    expect(groupScreenshotsMock).toHaveBeenCalled();
    expect(onFail).toHaveBeenCalledWith([
      expect.objectContaining({
        id: "1",
        name: "button",
        category: "changed",
        absoluteActualPath: path.resolve(
          "/tmp/screenshots",
          "actual/button.png",
        ),
      }),
    ]);

    delete process.env.CI;
  });
  test("capture --ci does not trigger onFail callback when there are no failing screenshots", async () => {
    const onFail = vi.fn().mockResolvedValue(undefined);

    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screenshots",
      diff: { threshold: 0.2 },
      retries: 2,
      concurrency: 1,
      plugins: [],
      onFail,
    });

    globMock.mockImplementation((pattern: string) => {
      if (pattern.includes("/actual/")) {
        return Promise.resolve(["/tmp/screenshots/actual/passed.png"]);
      }
      if (pattern.includes("/expected/")) {
        return Promise.resolve(["/tmp/screenshots/expected/passed.png"]);
      }
      if (pattern.includes("/diff/")) {
        return Promise.resolve([]);
      }

      return Promise.resolve([]);
    });

    groupScreenshotsMock.mockReturnValue([
      {
        id: "1",
        name: "passed",
        category: "passed",
        actualPath: "actual/passed.png",
        expectedPath: "expected/passed.png",
      },
    ]);

    process.argv = ["node", "cappa", "capture", "--ci"];

    await run();

    expect(groupScreenshotsMock).toHaveBeenCalled();
    // onFail should not be called when all screenshots pass
    expect(onFail).not.toHaveBeenCalled();
  });

  test("capture command reports the diff interpretation of changed screenshots", async () => {
    const pluginDiscover = vi
      .fn()
      .mockResolvedValue([{ id: "task-1", url: "http://localhost" }]);
    const pluginExecute = vi
      .fn()
      .mockResolvedValue({ success: false, filepath: "actual/button.png" });

    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screenshots",
      diff: { threshold: 0.2, interpret: true },
      retries: 1,
      concurrency: 1,
      plugins: [
        { name: "plugin", discover: pluginDiscover, execute: pluginExecute },
      ],
    });

    groupScreenshotsMock.mockResolvedValue([
      {
        id: "1",
        name: "button",
        category: "changed",
        actualPath: "actual/button.png",
        expectedPath: "expected/button.png",
        diffPath: "diff/button.png",
        diffMeta: {
          numDiffPixels: 100,
          percentDifference: 1.87,
          interpretation: {
            summary: "Moderate visual change detected",
            diffCount: 100,
            totalRegions: 1,
            severity: "Medium",
            diffPercentage: 1.87,
            width: 100,
            height: 100,
            regions: [
              {
                changeType: "ContentChange",
                position: "center",
                percentage: 1.87,
                bbox: { x: 10, y: 20, width: 30, height: 40 },
              },
            ],
          },
        },
      },
    ]);

    process.exit = vi.fn() as unknown as typeof process.exit;

    process.argv = ["node", "cappa", "capture"];

    await run();

    const changedBox = loggerInstance.box.mock.calls.find(
      ([arg]) => arg?.title === "Changed Screenshots",
    );

    expect(changedBox).toBeDefined();
    expect(changedBox?.[0].message).toContain("button");
    expect(changedBox?.[0].message).toContain("MEDIUM");
    expect(changedBox?.[0].message).toContain("1.87%");
    expect(changedBox?.[0].message).toContain(
      "Moderate visual change detected",
    );
    expect(changedBox?.[0].message).toContain("content");
    expect(changedBox?.[0].message).toContain("30x40 at (10, 20)");
    expect(process.exit).toHaveBeenCalledWith(1);
  });

  test("capture --max-regions caps the region breakdown", async () => {
    const pluginDiscover = vi
      .fn()
      .mockResolvedValue([{ id: "task-1", url: "http://localhost" }]);
    const pluginExecute = vi
      .fn()
      .mockResolvedValue({ success: false, filepath: "actual/button.png" });

    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screenshots",
      diff: { threshold: 0.2, interpret: true },
      retries: 1,
      concurrency: 1,
      plugins: [
        { name: "plugin", discover: pluginDiscover, execute: pluginExecute },
      ],
    });

    groupScreenshotsMock.mockResolvedValue([
      {
        id: "1",
        name: "button",
        category: "changed",
        actualPath: "actual/button.png",
        expectedPath: "expected/button.png",
        diffPath: "diff/button.png",
        diffMeta: {
          numDiffPixels: 100,
          percentDifference: 1.87,
          interpretation: {
            summary: "Moderate visual change detected",
            diffCount: 100,
            totalRegions: 2,
            severity: "Medium",
            diffPercentage: 1.87,
            width: 100,
            height: 100,
            regions: [
              {
                changeType: "ColorChange",
                position: "top",
                percentage: 0.1,
                bbox: { x: 0, y: 0, width: 10, height: 10 },
              },
              {
                changeType: "Addition",
                position: "center",
                percentage: 1.77,
                bbox: { x: 10, y: 20, width: 30, height: 40 },
              },
            ],
          },
        },
      },
    ]);

    process.exit = vi.fn() as unknown as typeof process.exit;

    process.argv = ["node", "cappa", "capture", "--max-regions", "1"];

    await run();

    const changedBox = loggerInstance.box.mock.calls.find(
      ([arg]) => arg?.title === "Changed Screenshots",
    );

    // Only the largest region is listed, the rest is collapsed.
    expect(changedBox?.[0].message).toContain("added at center");
    expect(changedBox?.[0].message).not.toContain("color at top");
    expect(changedBox?.[0].message).toContain("and 1 more region");
  });

  test("capture command exits with code 1 when a screenshot comparison fails", async () => {
    const pluginDiscover = vi
      .fn()
      .mockResolvedValue([{ id: "task-1", url: "http://localhost" }]);
    const pluginExecute = vi
      .fn()
      .mockResolvedValue({ success: false, filepath: "actual/task-1.png" });

    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screenshots",
      diff: { threshold: 0.2 },
      retries: 1,
      concurrency: 1,
      plugins: [
        { name: "plugin", discover: pluginDiscover, execute: pluginExecute },
      ],
    });

    process.exit = vi.fn() as unknown as typeof process.exit;

    process.argv = ["node", "cappa", "capture"];

    await run();

    expect(process.exit).toHaveBeenCalledWith(1);
  });

  test("capture command exits with code 1 when a screenshot task throws", async () => {
    const pluginDiscover = vi
      .fn()
      .mockResolvedValue([{ id: "task-1", url: "http://localhost" }]);
    const pluginExecute = vi
      .fn()
      .mockResolvedValue({ error: "Failed to capture" });

    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screenshots",
      diff: { threshold: 0.2 },
      retries: 1,
      concurrency: 1,
      plugins: [
        { name: "plugin", discover: pluginDiscover, execute: pluginExecute },
      ],
    });

    process.exit = vi.fn() as unknown as typeof process.exit;

    process.argv = ["node", "cappa", "capture"];

    await run();

    expect(process.exit).toHaveBeenCalledWith(1);
  });

  test("review command builds a local engine and starts the server", async () => {
    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      retries: 2,
      concurrency: 1,
      logConsoleEvents: true,
      connectionTimeout: 20000,
      screenshot: { fullPage: true, viewport: { width: 1920, height: 1080 } },
      diff: {
        type: "pixel",
        threshold: 0.1,
        includeAA: false,
        fastBufferCheck: true,
        maxDiffPixels: 0,
        maxDiffPercentage: 0,
      },
      review: { theme: "light", port: 4000 },
    });

    process.argv = ["node", "cappa", "review"];
    await run();

    // The engine is built here, in the process that evaluated the config, and
    // injected into the server.
    expect(localEngineInstances).toHaveLength(1);
    expect(localEngineInstances[0]?.options).toMatchObject({
      outputDir: path.resolve("/tmp/screens"),
      plugins: [],
      retries: 2,
      concurrency: 1,
    });

    expect(createServerMock).toHaveBeenCalledWith({
      engine: localEngineInstances[0],
      isProd: true,
      ui: true,
      outputDir: path.resolve("/tmp/screens"),
      logger: true,
      theme: "light",
      readOnly: false,
      token: undefined,
    });

    expect(serverInstances).toHaveLength(1);
    expect(serverInstances[0]?.listen).toHaveBeenCalledWith({
      port: 4000,
      host: "127.0.0.1",
    });
    expect(loggerInstance.success).toHaveBeenCalledWith(
      "Review UI available at http://localhost:4000",
    );
  });

  test("review --port and --read-only override the config", async () => {
    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });
    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
      screenshot: {},
      review: { theme: "light", port: 4000 },
    });

    process.argv = ["node", "cappa", "review", "--port", "5555", "--read-only"];
    await run();

    expect(createServerMock).toHaveBeenCalledWith(
      expect.objectContaining({ readOnly: true }),
    );
    expect(serverInstances[0]?.listen).toHaveBeenCalledWith({
      port: 5555,
      host: "127.0.0.1",
    });
    expect(loggerInstance.info).toHaveBeenCalledWith(
      "Running read-only: capture and approval are disabled.",
    );
  });

  test("review generates an access token when bound off loopback", async () => {
    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });
    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
      screenshot: {},
      review: { theme: "light", port: 4000 },
    });

    process.argv = ["node", "cappa", "review", "--host", "0.0.0.0"];
    await run();

    const options = (createServerMock.mock.calls.at(-1) as unknown[])[0] as {
      token?: string;
    };
    expect(options.token).toEqual(expect.any(String));
    expect(options.token).not.toHaveLength(0);
    expect(loggerInstance.warn).toHaveBeenCalledWith(
      expect.stringContaining("requiring an access token"),
    );
  });

  test("review repeats the generated token at a visible log level", async () => {
    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });
    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
      screenshot: {},
      review: { theme: "light", port: 4000 },
    });
    // `success` is info-level, so at -l 2 the URL carrying the token would
    // otherwise never be shown and the server would be unreachable.
    loggerInstance.level = 2;

    process.argv = ["node", "cappa", "review", "--host", "0.0.0.0"];
    await run();

    const warned = loggerInstance.warn.mock.calls
      .map(([message]) => String(message))
      .filter((message) => message.includes("Review UI available at"));

    expect(warned).toHaveLength(1);
    expect(warned[0]).toContain("token=");
  });

  test("review does not repeat the URL when the log level already shows it", async () => {
    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });
    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
      screenshot: {},
      review: { theme: "light", port: 4000 },
    });

    process.argv = ["node", "cappa", "review", "--host", "0.0.0.0"];
    await run();

    expect(
      loggerInstance.warn.mock.calls
        .map(([message]) => String(message))
        .filter((message) => message.includes("Review UI available at")),
    ).toHaveLength(0);
  });

  const serveConfig = () => {
    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });
    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
      screenshot: {},
      review: { theme: "light", port: 4000 },
    });
  };

  test("serve starts a server with the UI on by default", async () => {
    serveConfig();

    process.argv = ["node", "cappa", "serve"];
    await run();

    expect(createServerMock).toHaveBeenCalledWith(
      expect.objectContaining({ ui: true, readOnly: false, token: undefined }),
    );
    expect(serverInstances[0]?.listen).toHaveBeenCalledWith({
      port: 4000,
      host: "127.0.0.1",
    });
    expect(loggerInstance.log).toHaveBeenCalledWith(
      expect.stringContaining("cappa serve listening"),
    );
  });

  test("serve --no-ui serves the API without registering the UI", async () => {
    serveConfig();

    process.argv = ["node", "cappa", "serve", "--no-ui"];
    await run();

    expect(createServerMock).toHaveBeenCalledWith(
      expect.objectContaining({ ui: false }),
    );
    // Nothing points a human at a URL when there is no UI to open.
    expect(
      loggerInstance.info.mock.calls
        .map(([message]) => String(message))
        .filter((message) => message.includes("Review UI available at")),
    ).toHaveLength(0);
  });

  test("serve requires a token off loopback and never generates one", async () => {
    serveConfig();
    process.exit = vi.fn() as unknown as typeof process.exit;

    process.argv = ["node", "cappa", "serve", "--host", "0.0.0.0"];
    await run();

    expect(process.exit).toHaveBeenCalledWith(1);
    expect(createServerMock).not.toHaveBeenCalled();

    const message = String(loggerInstance.error.mock.calls[0]?.[0]);
    expect(message).toContain("--token");
    expect(message).toContain("CAPPA_TOKEN");
  });

  /** The next server's `listen` fails with EADDRINUSE `times` times. */
  const portTakenFor = (times: number) => {
    createServerMock.mockImplementationOnce(async () => {
      const listen = vi.fn();
      for (let i = 0; i < times; i++) {
        listen.mockRejectedValueOnce(
          Object.assign(new Error("listen EADDRINUSE"), { code: "EADDRINUSE" }),
        );
      }
      listen.mockResolvedValue(undefined);
      const server = { listen };
      serverInstances.push(server);
      return server;
    });
  };

  test("review moves to the next free port and prints the real URL", async () => {
    serveConfig();
    portTakenFor(2);

    process.argv = ["node", "cappa", "review"];
    await run();

    expect(
      serverInstances[0]?.listen.mock.calls.map(([options]) => options.port),
    ).toEqual([4000, 4001, 4002]);
    expect(loggerInstance.warn).toHaveBeenCalledWith(
      "Port 4000 is in use, using 4002 instead.",
    );
    expect(loggerInstance.success).toHaveBeenCalledWith(
      "Review UI available at http://localhost:4002",
    );
  });

  test("serve reports the port it actually bound", async () => {
    serveConfig();
    portTakenFor(1);

    process.argv = ["node", "cappa", "serve", "--port", "5000"];
    await run();

    // The structured line is what a CI job greps for the address to hand to
    // `capture --server`, so it must carry the bound port, not the asked one.
    expect(loggerInstance.log).toHaveBeenCalledWith(
      expect.stringContaining("port=5001"),
    );
  });

  test.each(["review", "serve"])(
    "%s --strict-port exits on a taken port instead of moving on",
    async (command) => {
      serveConfig();
      portTakenFor(1);
      process.exit = vi.fn(() => {
        throw new Error("process.exit");
      }) as unknown as typeof process.exit;

      process.argv = ["node", "cappa", command, "--strict-port"];
      await expect(run()).rejects.toThrow("process.exit");

      expect(serverInstances[0]?.listen).toHaveBeenCalledTimes(1);
      expect(process.exit).toHaveBeenCalledWith(1);
      expect(loggerInstance.error).toHaveBeenCalledWith(
        expect.stringContaining("Port 4000 on 127.0.0.1 is in use."),
      );
    },
  );

  test("serve accepts an explicit token off loopback", async () => {
    serveConfig();

    process.argv = [
      "node",
      "cappa",
      "serve",
      "--host",
      "0.0.0.0",
      "--token",
      "secret",
    ];
    await run();

    expect(createServerMock).toHaveBeenCalledWith(
      expect.objectContaining({ token: "secret" }),
    );
  });

  test("serve reads the token from CAPPA_TOKEN", async () => {
    serveConfig();
    process.env.CAPPA_TOKEN = "from-env";

    process.argv = ["node", "cappa", "serve", "--host", "0.0.0.0"];
    await run();

    expect(createServerMock).toHaveBeenCalledWith(
      expect.objectContaining({ token: "from-env" }),
    );
  });

  test("serve off loopback is allowed without a token when read-only", async () => {
    serveConfig();

    process.argv = [
      "node",
      "cappa",
      "serve",
      "--host",
      "0.0.0.0",
      "--read-only",
    ];
    await run();

    expect(createServerMock).toHaveBeenCalledWith(
      expect.objectContaining({ readOnly: true, token: undefined }),
    );
  });

  test("review reads the token from CAPPA_TOKEN instead of generating one", async () => {
    serveConfig();
    process.env.CAPPA_TOKEN = "from-env";

    process.argv = ["node", "cappa", "review", "--host", "0.0.0.0"];
    await run();

    expect(createServerMock).toHaveBeenCalledWith(
      expect.objectContaining({ token: "from-env" }),
    );
    // `localhost`, not the bind address: `0.0.0.0` is somewhere to listen, not
    // somewhere a browser can go, and this URL exists to be opened.
    expect(loggerInstance.success).toHaveBeenCalledWith(
      "Review UI available at http://localhost:4000?token=from-env",
    );
  });

  test("approve command copies filtered screenshots and cleans diffs", async () => {
    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
    });

    const actualScreenshots = [
      "/tmp/screens/actual/foo.png",
      "/tmp/screens/actual/bar.png",
    ];

    const originalPush = screenshotFileSystemInstances.push;
    screenshotFileSystemInstances.push = function (instance) {
      const result = originalPush.call(this, instance);
      instance.getActualScreenshots.mockResolvedValue(actualScreenshots);
      instance.getDiffScreenshots.mockResolvedValue([]);
      instance.getExpectedScreenshots.mockResolvedValue([]);
      return result;
    };

    groupScreenshotsMock.mockReturnValue([
      {
        id: "foo-id",
        name: "foo",
        category: "new",
        actualPath: "actual/foo.png",
      },
      {
        id: "bar-id",
        name: "bar",
        category: "new",
        actualPath: "actual/bar.png",
      },
    ]);

    process.argv = ["node", "cappa", "approve", "--filter", "foo"];

    await run();

    expect(screenshotFileSystemInstances).toHaveLength(1);
    expect(
      screenshotFileSystemInstances[0]?.approveFromActualPath,
    ).toHaveBeenCalledTimes(1);
    expect(
      screenshotFileSystemInstances[0]?.approveFromActualPath,
    ).toHaveBeenCalledWith("/tmp/screens/actual/foo.png");
    expect(loggerInstance.success).toHaveBeenCalledWith(
      "1 screenshot(s) approved (filtered)",
    );
  });

  test("approve command skips copying when screenshots already match", async () => {
    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
    });

    const actualScreenshots = ["/tmp/screens/actual/foo.png"];
    const expectedPath = "/tmp/screens/expected/foo.png";
    const diffPath = "/tmp/screens/diff/foo.png";

    const originalPush = screenshotFileSystemInstances.push;
    screenshotFileSystemInstances.push = function (instance) {
      const result = originalPush.call(this, instance);
      instance.getActualScreenshots.mockResolvedValue(actualScreenshots);
      instance.getDiffScreenshots.mockResolvedValue([]);
      instance.getExpectedScreenshots.mockResolvedValue([expectedPath]);
      return result;
    };

    fsMock.existsSync.mockImplementation((filepath: string) => {
      if (
        filepath === expectedPath ||
        filepath === diffPath ||
        filepath === "/tmp/screens/actual/foo.png"
      ) {
        return true;
      }

      return false;
    });

    imagesMatchMock.mockResolvedValue(true);

    groupScreenshotsMock.mockReturnValue([
      {
        id: "foo-id",
        name: "foo",
        category: "passed",
        actualPath: "actual/foo.png",
        expectedPath: "expected/foo.png",
      },
    ]);

    process.argv = ["node", "cappa", "approve"];

    await run();

    expect(screenshotFileSystemInstances).toHaveLength(1);
    expect(imagesMatchMock).toHaveBeenCalledWith(
      "/tmp/screens/actual/foo.png",
      expectedPath,
      {},
    );
    expect(
      screenshotFileSystemInstances[0]?.approveFromActualPath,
    ).not.toHaveBeenCalled();
    expect(loggerInstance.success).toHaveBeenCalledWith(
      "All screenshots approved",
    );
  });

  test("approve command replaces expected screenshots when they change", async () => {
    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
    });

    const actualPath = "/tmp/screens/actual/foo.png";
    const otherActualPath = "/tmp/screens/actual/bar.png";
    const expectedPath = "/tmp/screens/expected/foo.png";

    const originalPush = screenshotFileSystemInstances.push;
    screenshotFileSystemInstances.push = function (instance) {
      const result = originalPush.call(this, instance);
      instance.getActualScreenshots.mockResolvedValue([
        actualPath,
        otherActualPath,
      ]);
      instance.getDiffScreenshots.mockResolvedValue([]);
      instance.getExpectedScreenshots.mockResolvedValue([expectedPath]);
      return result;
    };

    fsMock.existsSync.mockImplementation((filepath: string) => {
      if (
        filepath === expectedPath ||
        filepath === actualPath ||
        filepath === otherActualPath
      ) {
        return true;
      }

      return false;
    });

    imagesMatchMock.mockResolvedValue(false);

    groupScreenshotsMock.mockReturnValue([
      {
        id: "foo-id",
        name: "foo",
        category: "passed",
        actualPath: "actual/foo.png",
        expectedPath: "expected/foo.png",
      },
      {
        id: "bar-id",
        name: "bar",
        category: "new",
        actualPath: "actual/bar.png",
      },
    ]);

    process.argv = ["node", "cappa", "approve", "--filter", "foo"];

    await run();

    expect(imagesMatchMock).toHaveBeenCalledTimes(1);
    expect(imagesMatchMock).toHaveBeenCalledWith(actualPath, expectedPath, {});
    expect(
      screenshotFileSystemInstances[0]?.approveFromActualPath,
    ).toHaveBeenCalledTimes(1);
    expect(
      screenshotFileSystemInstances[0]?.approveFromActualPath,
    ).toHaveBeenCalledWith("/tmp/screens/actual/foo.png");
    expect(loggerInstance.success).toHaveBeenCalledWith(
      "1 screenshot(s) approved (filtered)",
    );
  });

  test("approve command warns when no screenshots match filter", async () => {
    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
    });

    const originalPush = screenshotFileSystemInstances.push;
    screenshotFileSystemInstances.push = function (instance) {
      const result = originalPush.call(this, instance);
      instance.getActualScreenshots.mockResolvedValue([
        "/tmp/screens/actual/foo.png",
      ]);
      instance.getDiffScreenshots.mockResolvedValue([]);
      instance.getExpectedScreenshots.mockResolvedValue([]);
      return result;
    };

    groupScreenshotsMock.mockReturnValue([
      {
        id: "foo-id",
        name: "foo",
        category: "new",
        actualPath: "actual/foo.png",
      },
    ]);

    process.argv = ["node", "cappa", "approve", "--filter", "bar"];

    await run();

    expect(loggerInstance.error).toHaveBeenCalledWith(
      "No screenshot matches --filter bar",
    );
    expect(process.exitCode).toBe(1);
    process.exitCode = undefined;
    expect(loggerInstance.success).not.toHaveBeenCalledWith(
      expect.stringContaining("approved"),
    );
  });

  test("approve command removes expected screenshots without matching actual", async () => {
    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
    });

    const lonelyExpectedPath = "expected/foo.png";
    const lonelyDiffPath = "diff/foo.png";

    fsMock.existsSync.mockImplementation((filepath: string) => {
      if (filepath === lonelyDiffPath) {
        return true;
      }

      return false;
    });

    // Set up mocks that will apply to the instance created by run()
    // We need to set them up after the instance is created but before methods are called
    // Since run() is async, we can intercept the instance creation
    const originalPush = screenshotFileSystemInstances.push;
    screenshotFileSystemInstances.push = function (instance) {
      const result = originalPush.call(this, instance);
      // Set up mocks immediately when instance is created
      instance.getActualScreenshots.mockResolvedValue([]);
      instance.getDiffScreenshots.mockResolvedValue([]);
      instance.getExpectedScreenshots.mockResolvedValue([lonelyExpectedPath]);
      return result;
    };

    // Mock groupScreenshots to return a deleted screenshot
    groupScreenshotsMock.mockReturnValue([
      {
        id: "test-id",
        name: "foo",
        category: "deleted",
        expectedPath: "expected/foo.png",
      },
    ]);

    process.argv = ["node", "cappa", "approve"];

    await run();

    expect(fsMock.unlinkSync).toHaveBeenCalledWith(
      path.resolve("/tmp/screens", lonelyExpectedPath),
    );
    // Note: The approve command only deletes the expected file for "deleted" category,
    // not the diff file (even if it exists)
    expect(loggerInstance.success).toHaveBeenCalledWith(
      "All screenshots approved",
    );
  });

  test("status command sets process.exitCode to 1 when screenshots have drifted", async () => {
    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
    });

    groupScreenshotsMock.mockResolvedValue([
      { category: "new" },
      { category: "changed" },
      { category: "passed" },
    ]);

    process.argv = ["node", "cappa", "status"];
    await run();

    expect(process.exitCode).toBe(1);
  });

  test("status command leaves process.exitCode unset when all screenshots pass", async () => {
    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
    });

    groupScreenshotsMock.mockResolvedValue([{ category: "passed" }]);

    process.argv = ["node", "cappa", "status"];
    await run();

    expect(process.exitCode).toBeUndefined();
  });

  test("status command summarizes grouped screenshots", async () => {
    loadConfigMock.mockResolvedValue({
      filepath: "cappa.config.ts",
      config: {},
    });

    getConfigMock.mockResolvedValue({
      outputDir: "/tmp/screens",
      plugins: [],
      diff: {},
    });

    globMock.mockImplementation((pattern: string) => {
      if (pattern.includes("/actual/")) {
        return Promise.resolve(["/tmp/screens/actual/new.png"]);
      }
      if (pattern.includes("/expected/")) {
        return Promise.resolve([
          "/tmp/screens/expected/changed.png",
          "/tmp/screens/expected/passed.png",
        ]);
      }
      if (pattern.includes("/diff/")) {
        return Promise.resolve(["/tmp/screens/diff/changed.png"]);
      }
      return Promise.resolve([]);
    });

    groupScreenshotsMock.mockResolvedValue([
      { category: "new" },
      { category: "deleted" },
      { category: "changed" },
      { category: "passed" },
    ]);

    process.argv = ["node", "cappa", "status"];
    await run();

    expect(groupScreenshotsMock).toHaveBeenCalled();
    expect(loggerInstance.box).toHaveBeenCalledWith({
      title: "Screenshot Status",
      message:
        "New screenshots: 1\nDeleted screenshots: 1\nChanged screenshots: 1\nPassed screenshots: 1",
    });
  });

  test("init command creates config and updates package scripts", async () => {
    const configPath = path.resolve(process.cwd(), "cappa.config.ts");
    const packageJsonPath = path.resolve(process.cwd(), "package.json");

    fsMock.existsSync.mockImplementation((target: string) => {
      if (target === configPath) {
        return false;
      }
      if (target === packageJsonPath) {
        return true;
      }
      return false;
    });

    fsMock.readFileSync.mockReturnValue(
      JSON.stringify({ name: "test", scripts: {} }),
    );

    process.argv = ["node", "cappa", "init"];
    await run();

    expect(fsMock.writeFileSync).toHaveBeenCalledWith(
      configPath,
      expect.stringContaining("defineConfig"),
    );

    const packageWriteCall = fsMock.writeFileSync.mock.calls.find(
      ([target]) => target === packageJsonPath,
    );
    expect(packageWriteCall).toBeDefined();
    const updatedPackageJson = JSON.parse(
      (packageWriteCall as [string, string])[1],
    );
    expect(updatedPackageJson.scripts.cappa).toBe("cappa capture");
    expect(updatedPackageJson.scripts["cappa:review"]).toBe("cappa review");

    expect(loggerInstance.success).toHaveBeenCalledWith(
      "Created cappa.config.ts",
    );
    expect(loggerInstance.success).toHaveBeenCalledWith(
      "Added 'cappa' scripts to package.json",
    );
    expect(loggerInstance.warn).toHaveBeenCalledWith(
      "cappa relies on playwright to capture screenshots. Please install playwright and browsers before running cappa.",
    );
  });

  test("a failing command prints its message and exits 1 instead of rejecting", async () => {
    const error = new Error("Config not found. Please create a config file.");
    loadConfigMock.mockRejectedValue(error);
    getConfigMock.mockRejectedValue(error);
    const exitFn = vi.fn();

    process.argv = ["node", "cappa", "status"];
    await run(exitFn);

    expect(loggerInstance.error).toHaveBeenCalledExactlyOnceWith(error.message);
    expect(loggerInstance.debug).toHaveBeenCalledWith(error);
    expect(exitFn).toHaveBeenCalledExactlyOnceWith(1);
  });

  test("a command that throws a non-Error still reports it", async () => {
    getConfigMock.mockRejectedValue("plain string");
    const exitFn = vi.fn();

    process.argv = ["node", "cappa", "status"];
    await run(exitFn);

    expect(loggerInstance.error).toHaveBeenCalledExactlyOnceWith(
      "plain string",
    );
    expect(exitFn).toHaveBeenCalledExactlyOnceWith(1);
  });
});
