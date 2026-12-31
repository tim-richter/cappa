import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initLogger } from "@cappa/logger";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import ScreenshotTool from "../screenshot";
import { collectScreenshots } from "../screenshots/collectScreenshots";
import { CaptureRunner } from "./CaptureRunner";
import type { RunnablePlugin } from "./types";

/**
 * One run over several browsers. Both tools start Chromium, as the other
 * browsers are not installed everywhere the tests run: what is tested is the
 * naming and the bookkeeping, and the second tool renders at its own viewport
 * so that a mix-up between the two would show in the pixels.
 */

const html = (color: string) =>
  `data:text/html,${encodeURIComponent(
    `<body style="margin:0;background:${color}"></body>`,
  )}`;

let outputDir: string;
let tools: [ScreenshotTool, ScreenshotTool];

beforeAll(() => {
  initLogger(0);
});

beforeEach(async () => {
  outputDir = await fsp.mkdtemp(path.join(os.tmpdir(), "cappa-browsers-"));
  const createTool = (width: number, filenameSuffix?: string) =>
    new ScreenshotTool({
      outputDir,
      retries: 0,
      viewport: { width, height: 40 },
      filenameSuffix,
    });
  tools = [createTool(80), createTool(60, "@firefox")];
  await Promise.all(tools.map((tool) => tool.init()));
});

afterEach(async () => {
  await Promise.all(tools.map((tool) => tool.close()));
  await fsp.rm(outputDir, { recursive: true, force: true });
});

type Colors = { chromium: string; firefox: string };

const createPlugin = (
  colors: Colors,
  tasks = [{ id: "home", url: "" }],
): RunnablePlugin => ({
  name: "pages",
  discover: async () => tasks,
  execute: async (task, page, tool: ScreenshotTool) => {
    const url = html(tool === tools[0] ? colors.chromium : colors.firefox);
    const { base } = await tool.captureWithVariants(
      page,
      `pages/${task.id}.png`,
      url,
      {},
      [{ id: "dark", url }],
      { saveDiffImage: true },
    );
    return { success: true, filepath: base.filepath };
  },
});

const run = (
  colors: Colors,
  options: {
    screenshotTool?: ScreenshotTool | ScreenshotTool[];
    tasks?: { id: string; url: string }[];
    filter?: string[];
  } = {},
) =>
  new CaptureRunner({
    screenshotTool: options.screenshotTool ?? tools,
    plugins: [createPlugin(colors, options.tasks)],
    outputDir,
  }).run({ filter: options.filter });

const files = async (dir: string) =>
  (
    await fsp
      .readdir(path.join(outputDir, dir), { recursive: true })
      .catch(() => [])
  )
    .filter((file) => file.endsWith(".png"))
    .map((file) => file.split(path.sep).join("/"))
    .sort();

const approveAll = () =>
  fsp.cp(path.join(outputDir, "actual"), path.join(outputDir, "expected"), {
    recursive: true,
  });

const red = { chromium: "red", firefox: "red" };

describe("CaptureRunner with several browsers", () => {
  it("names the screenshots of every browser but the first", async () => {
    const detail = await run(red);

    expect(await files("actual")).toEqual([
      "pages/home--dark.png",
      "pages/home--dark@firefox.png",
      "pages/home.png",
      "pages/home@firefox.png",
    ]);
    expect(detail.tasks).toHaveLength(1);
    expect(detail.tasks[0]?.status).toBe("new");
    expect(detail.failures[0]?.result.failedScreenshots).toHaveLength(4);
  });

  it("changes no name with one browser", async () => {
    await run(red, { screenshotTool: tools[0] });

    expect(await files("actual")).toEqual([
      "pages/home--dark.png",
      "pages/home.png",
    ]);
  });

  it("compares every browser with its own baseline", async () => {
    await run(red);
    await approveAll();
    expect((await run(red)).failures).toEqual([]);

    const detail = await run({ chromium: "red", firefox: "blue" });

    expect(detail.tasks[0]?.status).toBe("changed");
    expect(detail.failures[0]?.result.failedScreenshots).toEqual([
      { name: "pages/home@firefox", status: "changed" },
      { name: "pages/home--dark@firefox", status: "changed" },
    ]);
    expect(await files("diff")).toEqual([
      "pages/home--dark@firefox.png",
      "pages/home@firefox.png",
    ]);
  });

  it("keeps the first browser's baselines when another is added", async () => {
    await run(red, { screenshotTool: tools[0] });
    await approveAll();

    const detail = await run(red);

    expect(detail.tasks[0]?.status).toBe("new");
    expect(detail.failures[0]?.result.failedScreenshots).toEqual([
      { name: "pages/home@firefox", status: "new" },
      { name: "pages/home--dark@firefox", status: "new" },
    ]);
  });

  it("reports the baselines of a removed browser as deleted", async () => {
    await run(red);
    await approveAll();

    const detail = await run(red, { screenshotTool: tools[0] });

    expect([...detail.deletedScreenshots].sort()).toEqual([
      "pages/home--dark@firefox.png",
      "pages/home@firefox.png",
    ]);
  });

  it("links every browser's screenshot to the task that captures it", async () => {
    await run(red);

    const screenshots = await collectScreenshots(outputDir);

    expect(screenshots).toHaveLength(4);
    expect(screenshots.map(({ taskId }) => taskId)).toEqual(
      Array(4).fill("home"),
    );
  });

  it("refuses a variant named like another browser's screenshot", async () => {
    const [, firefox] = tools;
    const page = firefox.pages[0];
    if (!page) throw new Error("no page");

    await expect(
      firefox.capture(page, "home.png", {
        variants: [{ id: "x", filename: "home@firefox.png" }],
      }),
    ).rejects.toThrow("would both be saved as home@firefox.png");
  });

  it("fails a task that takes another browser's file", async () => {
    const detail = await run(red, {
      tasks: [
        { id: "home", url: "" },
        { id: "home@firefox", url: "" },
      ],
    });

    expect(detail.failures.map(({ result }) => result.error)).toContainEqual(
      expect.stringContaining("home@firefox"),
    );
  });

  it("captures a filtered task in every browser", async () => {
    const tasks = [
      { id: "home", url: "" },
      { id: "about", url: "" },
    ];
    await run(red, { tasks, filter: ["about"] });

    expect(await files("actual")).toEqual([
      "pages/about--dark.png",
      "pages/about--dark@firefox.png",
      "pages/about.png",
      "pages/about@firefox.png",
    ]);
  });
});
