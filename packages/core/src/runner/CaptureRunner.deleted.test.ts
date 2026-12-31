import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type ScreenshotTool from "../screenshot";
import {
  collectScreenshots,
  listUncapturedBaselines,
} from "../screenshots/collectScreenshots";
import { CaptureRunner } from "./CaptureRunner";
import type { RunnablePlugin, StartRunRequest } from "./types";

/**
 * Approving a `deleted` screenshot removes its baseline, so only a run that
 * established the screenshot is gone may call it that. Everything else without
 * a capture is merely uncaptured.
 */

let outputDir: string;

beforeEach(async () => {
  outputDir = await fsp.mkdtemp(path.join(os.tmpdir(), "cappa-deleted-"));
});

afterEach(async () => {
  await fsp.rm(outputDir, { recursive: true, force: true });
});

const write = async (bucket: string, name: string) => {
  const file = path.join(outputDir, bucket, `${name}.png`);
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(file, "");
};

type Behaviour = string[] | "error" | "throw" | "skip";

/** Run tasks that each write the listed screenshots, or fail as told. */
const run = async (
  tasks: Record<string, Behaviour>,
  request: StartRunRequest = {},
  onTask?: (runner: CaptureRunner) => void,
) => {
  let sink: ((page: unknown, filename: string) => void) | null = null;
  const page = {};
  const plugin: RunnablePlugin = {
    name: "pages",
    discover: async () =>
      Object.keys(tasks).map((id) => ({ id, url: `http://localhost/${id}` })),
    execute: async (task) => {
      onTask?.(runner);
      const behaviour = tasks[task.id] ?? [];
      if (behaviour === "throw") throw new Error("plugin exploded");
      if (behaviour === "error") return { error: "story threw" };
      if (behaviour === "skip") return { skipped: true };
      for (const name of behaviour) {
        await write("actual", name);
        sink?.(page, `${name}.png`);
      }
      return { success: true, filepath: "x.png" };
    },
  };
  const runner = new CaptureRunner({
    screenshotTool: {
      outputDir,
      concurrency: 1,
      getPageFromPool: () => page,
      setCaptureSink: (next: typeof sink) => {
        sink = next;
      },
    } as unknown as ScreenshotTool,
    plugins: [plugin],
    outputDir,
  });
  return runner.run(request);
};

/** Names listed as `deleted`, i.e. what `cappa approve` would remove. */
const deleted = async () =>
  (await collectScreenshots(outputDir))
    .filter((s) => s.category === "deleted")
    .map((s) => s.name)
    .sort();

const approved = async (...names: string[]) => {
  for (const name of names) await write("expected", name);
};

describe("deleted baselines", () => {
  it("lists nothing as deleted before anything was captured", async () => {
    await approved("a", "b");

    expect(await collectScreenshots(outputDir)).toEqual([]);
    expect((await listUncapturedBaselines(outputDir)).sort()).toEqual([
      "a",
      "b",
    ]);
  });

  it("lists a baseline a full run no longer captures", async () => {
    await approved("a", "gone");

    const detail = await run({ a: ["a"] });

    expect(detail.deletedScreenshots).toEqual(["gone.png"]);
    expect(await deleted()).toEqual(["gone"]);
    expect(await listUncapturedBaselines(outputDir)).toEqual([]);
  });

  it("keeps the baseline of a task that errored", async () => {
    await approved("a", "b");
    await run({ a: ["a"], b: ["b"] });

    const detail = await run({ a: ["a"], b: "error" });

    expect(detail.deletedScreenshots).toEqual([]);
    expect(await deleted()).toEqual([]);
    expect(await listUncapturedBaselines(outputDir)).toEqual(["b"]);
  });

  it("still finds a removed task when another one errored", async () => {
    await approved("a", "b", "gone", "unknown");
    await run({ a: ["a"], b: ["b"], gone: ["gone"] });

    const detail = await run({ a: ["a"], b: "error" });

    // `unknown` was never captured here, so it may well be b's.
    expect(detail.deletedScreenshots).toEqual(["gone.png"]);
    expect(await deleted()).toEqual(["gone"]);
  });

  it("says nothing about tasks a filter left out", async () => {
    await approved("a", "b");

    const detail = await run({ a: ["a"], b: ["b"] }, { filter: "a" });

    expect(detail.deletedScreenshots).toEqual([]);
    expect(await deleted()).toEqual([]);
  });

  it("finds a variant its own filtered task stopped capturing", async () => {
    await approved("a", "a--dark", "b");
    await run({ a: ["a", "a--dark"], b: ["b"] });

    await fsp.rm(path.join(outputDir, "actual/a--dark.png"));
    await run({ a: ["a"], b: ["b"] }, { filter: "a", clearActual: false });

    expect(await deleted()).toEqual(["a--dark"]);
  });

  it("remembers earlier deletions across a filtered run", async () => {
    await approved("a", "b", "gone");
    await run({ a: ["a"], b: ["b"] });

    await run({ a: ["a"], b: ["b"] }, { filter: "a", clearActual: false });
    expect(await deleted()).toEqual(["gone"]);

    // And forgets one once it is captured again.
    await run({ gone: ["gone"] }, { filter: "gone", clearActual: false });
    expect(await deleted()).toEqual([]);
  });

  it("claims nothing for tasks a cancelled run never reached", async () => {
    await approved("a", "b", "c");

    const detail = await run({ a: ["a"], b: ["b"] }, {}, (runner) =>
      runner.abort(),
    );

    expect(detail.state).toBe("cancelled");
    expect(await deleted()).toEqual([]);
  });

  it("drops earlier deletions when a clearing run dies halfway", async () => {
    await approved("a", "gone");
    await run({ a: ["a"] });
    expect(await deleted()).toEqual(["gone"]);

    await expect(run({ a: "throw" })).rejects.toThrow("plugin exploded");

    expect(await deleted()).toEqual([]);
  });

  it("treats a skipped task's baseline as deleted", async () => {
    await approved("a", "b");
    await run({ a: ["a"], b: ["b"] });

    await run({ a: ["a"], b: "skip" });

    expect(await deleted()).toEqual(["b"]);
  });
});
