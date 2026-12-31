import { glob } from "node:fs/promises";
import path from "node:path";
import { type Filter, matchFilter } from "../filter";
import type { PluginTask } from "../plugin";
import type { FailedCapture, PluginCaptureResult, TaskStatus } from "./types";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * Decide whether a plugin's `execute` result represents a failed screenshot.
 *
 * Plugins return loosely-shaped objects, so this inspects the three signals that
 * matter: an explicit `error`, an explicit `success: false`, or a missing
 * `filepath` on a task that was not skipped.
 */
export const didScreenshotFail = (result: unknown): boolean => {
  if (!isObject(result)) {
    return false;
  }

  if ("error" in result && result.error != null) {
    return true;
  }

  if ("success" in result) {
    const { success } = result as PluginCaptureResult;
    if (success === false) {
      return true;
    }
  }

  if ("filepath" in result) {
    const { filepath, skipped } = result as PluginCaptureResult;
    if (!filepath && skipped !== true) {
      return true;
    }
  }

  return false;
};

/**
 * Map a plugin result onto the status shown in the UI.
 *
 * Mirrors the screenshot categories: a capture with no baseline is `new`, a
 * failing comparison is `changed`, and anything `didScreenshotFail` flags for
 * another reason is `failed`.
 */
export const toTaskStatus = (result: unknown): TaskStatus => {
  if (!isObject(result)) {
    return "passed";
  }

  const typed = result as PluginCaptureResult;

  if (typed.skipped === true) {
    return "skipped";
  }

  if ("error" in typed && typed.error != null) {
    return "failed";
  }

  if (typed.isNew === true) {
    return "new";
  }

  if (typed.success === false) {
    return "changed";
  }

  if (didScreenshotFail(typed)) {
    return "failed";
  }

  return "passed";
};

/** One screenshot a task took, as `ScreenshotTool` reported it. */
export type TaskCapture = {
  name: string;
  filepath?: string;
  status: "passed" | FailedCapture["status"];
};

/**
 * Correct a plugin's result with what its task actually captured.
 *
 * A plugin only has to say what it alone knows. Whether a screenshot passed is
 * not that: a plugin that forgets to look at its variants, or returns nothing
 * at all, would otherwise pass a run with a regression in it. The other way
 * round it is trusted — a plugin may fail a task whose screenshots all match.
 */
export const withCaptureOutcome = (
  result: unknown,
  captures: readonly TaskCapture[],
): unknown => {
  const typed = isObject(result) ? (result as PluginCaptureResult) : {};
  const failedScreenshots = captures.flatMap(({ name, status }) =>
    status === "passed" ? [] : [{ name, status }],
  );

  if (typed.error != null || failedScreenshots.length === 0) {
    return result;
  }

  return {
    ...typed,
    success: false,
    skipped: false,
    isNew: failedScreenshots.every(({ status }) => status === "new"),
    filepath: typed.filepath ?? captures[0]?.filepath,
    failedScreenshots,
  } satisfies PluginCaptureResult;
};

/** Fail a task with `error`, unless it already failed with one of its own. */
export const withTaskError = (result: unknown, error: string): unknown => {
  const typed = isObject(result) ? (result as PluginCaptureResult) : {};
  return typed.error != null
    ? result
    : ({ ...typed, success: false, error } satisfies PluginCaptureResult);
};

/** What a task came to in one browser. */
export type BrowserOutcome = { browser: string; result: unknown };

const toMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * One result for a task that ran in several browsers: it passed when it passed
 * in all of them.
 */
export const mergeBrowserOutcomes = (
  outcomes: readonly BrowserOutcome[],
): unknown => {
  const results = outcomes.map(({ result }) => result);
  if (results.length <= 1) {
    return results[0];
  }

  const typed = results.map((result) =>
    isObject(result) ? (result as PluginCaptureResult) : {},
  );
  const shown =
    results.find(didScreenshotFail) ??
    results.find((_, index) => typed[index]?.skipped !== true) ??
    results[0];

  const errors = outcomes.flatMap(({ browser }, index) => {
    const error = typed[index]?.error;
    return error == null ? [] : [{ browser, message: toMessage(error) }];
  });
  if (errors.length > 0) {
    const messages = new Set(errors.map(({ message }) => message));
    return {
      ...(shown as PluginCaptureResult),
      success: false,
      // The app being down is not about a browser: said once, the report can
      // still collapse it over all tasks.
      error:
        errors.length === outcomes.length && messages.size === 1
          ? errors[0]?.message
          : errors
              .map(({ browser, message }) => `${browser}: ${message}`)
              .join("\n"),
    } satisfies PluginCaptureResult;
  }

  const failedScreenshots = typed.flatMap(
    (result) => result.failedScreenshots ?? [],
  );
  if (failedScreenshots.length === 0) {
    return shown;
  }
  return {
    ...(shown as PluginCaptureResult),
    isNew: failedScreenshots.every(({ status }) => status === "new"),
    failedScreenshots,
  } satisfies PluginCaptureResult;
};

/** Restrict `tasks` to those whose id matches `filter` — see `matchFilter`. */
export function filterTasks(tasks: PluginTask[], filter: Filter): PluginTask[] {
  return matchFilter(tasks, filter, (task) => [task.id]);
}

/** Restrict `tasks` to an explicit set of ids. */
export function selectTasks(
  tasks: PluginTask[],
  taskIds: readonly string[],
): PluginTask[] {
  const wanted = new Set(taskIds);
  return tasks.filter((task) => wanted.has(task.id));
}

/**
 * Baselines in `expected/` that have no counterpart in `actual/`.
 *
 * Only candidates for deletion: whether a screenshot is gone or merely was not
 * captured is for `CaptureRunner` to tell, which knows what the run did.
 */
export async function getDeletedScreenshots(
  outputDir: string,
): Promise<string[]> {
  const actualDir = path.resolve(outputDir, "actual");
  const expectedDir = path.resolve(outputDir, "expected");

  const [actualFiles, expectedFiles] = await Promise.all([
    Array.fromAsync(glob(path.join(actualDir, "**/*.png"))),
    Array.fromAsync(glob(path.join(expectedDir, "**/*.png"))),
  ]);

  const actualRelative = new Set(
    actualFiles.map((p) => path.relative(actualDir, p)),
  );

  return expectedFiles
    .map((p) => path.relative(expectedDir, p))
    .filter((rel) => !actualRelative.has(rel));
}
