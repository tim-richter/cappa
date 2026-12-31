import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initLogger } from "@cappa/logger";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ScreenshotTool from "../screenshot";
import { CaptureRunner } from "./CaptureRunner";
import type { RunnablePlugin } from "./types";

/**
 * What a task counts as is decided by the screenshots it took, not by what its
 * plugin says about them. Runs a real `ScreenshotTool`, since the wiring
 * between the two is exactly what these tests are about.
 */

const html = (color: string) =>
  `data:text/html,${encodeURIComponent(
    `<body style="margin:0"><div style="width:80px;height:40px;background:${color}"></div></body>`,
  )}`;

let outputDir: string;
let tool: ScreenshotTool;

beforeAll(async () => {
  initLogger(0);
  outputDir = await fsp.mkdtemp(path.join(os.tmpdir(), "cappa-outcomes-"));
  tool = new ScreenshotTool({
    outputDir,
    retries: 0,
    viewport: { width: 200, height: 100 },
  });
  await tool.init();
});

afterAll(async () => {
  await tool?.close();
  await fsp.rm(outputDir, { recursive: true, force: true });
});

type Colors = { base: string; variant: string };

const runWith = async (
  colors: Colors,
  toResult: (filepath?: string) => unknown,
) => {
  const plugin: RunnablePlugin = {
    name: "pages",
    discover: async () => [{ id: "home", url: html(colors.base) }],
    execute: async (task, page, screenshotTool: ScreenshotTool) => {
      const { base } = await screenshotTool.captureWithVariants(
        page,
        "home.png",
        task.url,
        {},
        [{ id: "dark", url: html(colors.variant) }],
        { saveDiffImage: true },
      );
      return toResult(base.filepath);
    },
  };
  return new CaptureRunner({
    screenshotTool: tool,
    plugins: [plugin],
    outputDir,
  }).run();
};

const approveAll = () =>
  fsp.cp(path.join(outputDir, "actual"), path.join(outputDir, "expected"), {
    recursive: true,
  });

const success = (filepath?: string) => ({ success: true, filepath });

describe("CaptureRunner task outcomes", () => {
  it("fails a task whose variant changed although the plugin reports success", async () => {
    await runWith({ base: "red", variant: "blue" }, success);
    await approveAll();

    const unchanged = await runWith({ base: "red", variant: "blue" }, success);
    expect(unchanged.failures).toEqual([]);
    expect(unchanged.tasks[0]?.status).toBe("passed");

    const changed = await runWith({ base: "red", variant: "green" }, success);
    expect(changed.tasks[0]?.status).toBe("changed");
    expect(changed.failures).toHaveLength(1);
    expect(changed.failures[0]?.result).toMatchObject({
      success: false,
      isNew: false,
      failedScreenshots: [{ name: "home--dark", status: "changed" }],
    });
  });

  it("reports a variant without a baseline as new", async () => {
    await runWith({ base: "red", variant: "blue" }, success);
    await approveAll();
    await fsp.rm(path.join(outputDir, "expected/home--dark.png"));

    const detail = await runWith({ base: "red", variant: "blue" }, success);

    expect(detail.tasks[0]?.status).toBe("new");
    expect(detail.failures[0]?.result.failedScreenshots).toEqual([
      { name: "home--dark", status: "new" },
    ]);
  });

  it("does not need the plugin to return anything", async () => {
    await runWith({ base: "red", variant: "blue" }, success);
    await approveAll();

    const detail = await runWith(
      { base: "green", variant: "blue" },
      () => undefined,
    );

    expect(detail.tasks[0]?.status).toBe("changed");
    // A filepath, so reports do not call it a task that produced nothing.
    expect(detail.failures[0]?.result.filepath).toBe(
      path.join(outputDir, "actual/home.png"),
    );
  });

  it("keeps a failure only the plugin knows about", async () => {
    await runWith({ base: "red", variant: "blue" }, success);
    await approveAll();

    const detail = await runWith({ base: "red", variant: "blue" }, () => ({
      error: "console error on the page",
    }));

    expect(detail.tasks[0]?.status).toBe("failed");
    expect(detail.failures[0]?.result).toEqual({
      error: "console error on the page",
    });
  });

  it("waits a configured delay before comparing the first time", async () => {
    const page = tool.pages[0];
    if (!page) throw new Error("no page");
    const url = `data:text/html,${encodeURIComponent(
      `<body style="margin:0"><div id="b" style="width:80px;height:40px;background:red"></div><script>setTimeout(() => { b.style.background = "blue" }, 400)</script></body>`,
    )}`;
    const capture = async () =>
      (
        await tool.captureWithVariants(
          page,
          "delayed.png",
          url,
          { delay: 900 },
          [],
        )
      ).base;

    await capture();
    await approveAll();

    expect((await capture()).comparisonResult?.passed).toBe(true);
  });

  it("refuses variants that would be saved to the same file", async () => {
    const page = tool.pages[0];
    if (!page) throw new Error("no page");

    await expect(
      tool.captureWithVariants(page, "home.png", html("red"), {}, [
        { id: "a b", url: html("red") },
        { id: "a-b", url: html("blue") },
      ]),
    ).rejects.toThrow('"a b" and "a-b" would both be saved as home--a-b.png');
    await expect(
      tool.capture(page, "home.png", {
        variants: [{ id: "x", filename: "home.png" }],
      }),
    ).rejects.toThrow("would both be saved as home.png");
  });
});
