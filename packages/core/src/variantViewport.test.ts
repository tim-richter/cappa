import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initLogger } from "@cappa/logger";
import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ScreenshotTool from "./screenshot";

let browser: Browser;
let page: Page;
let tool: ScreenshotTool;

beforeAll(async () => {
  initLogger(0);
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  tool = new ScreenshotTool({
    outputDir: await fs.mkdtemp(path.join(os.tmpdir(), "cappa-viewport-")),
  });
  tool.browser = browser;
});
afterAll(async () => {
  await browser?.close();
});

/** Remembers the width it was loaded at, as a component reading it on mount. */
const url = (id: string) =>
  `data:text/html,<p>${id}</p><script>window.mountedAt=innerWidth</script>`;

/** Capture and return the width each page was loaded and settled at. */
const capture = async (skipBaseNavigation: boolean) => {
  const widths: unknown[] = [];
  await tool.captureWithVariants(
    page,
    "x.png",
    url("base"),
    { viewport: { width: 700, height: 500 } },
    [
      {
        id: "mobile",
        url: url("mobile"),
        options: { viewport: { width: 375, height: 667 } },
      },
      { id: "inherits", url: url("inherits") },
    ],
    {
      skipBaseNavigation,
      waitForStability: async (p) => {
        widths.push(await p.evaluate("[window.mountedAt, innerWidth]"));
      },
    },
  );
  return widths;
};

describe("captureWithVariants viewports", () => {
  it("loads and settles each variant at the size it is captured at", async () => {
    expect(await capture(true)).toEqual([
      [375, 375],
      [700, 700],
    ]);
    expect(page.viewportSize()).toEqual({ width: 800, height: 600 });
  });

  it("does the same for the base screenshot when it navigates", async () => {
    expect((await capture(false))[0]).toEqual([700, 700]);
  });
});
