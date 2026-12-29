import { initLogger } from "@cappa/logger";
import { type Browser, chromium, type Page } from "playwright-core";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ScreenshotTool from "./screenshot";

let browser: Browser;
let page: Page;
let tool: ScreenshotTool;

beforeAll(async () => {
  initLogger(0);
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 60, height: 20 } });
  tool = new ScreenshotTool({ outputDir: "/tmp" });
  tool.browser = browser;
});
afterAll(async () => {
  await browser?.close();
});

/** Playwright's mask colour. */
const MASK = [255, 0, 255];

/** The colour in the middle of each of three 20px wide boxes. */
const capture = async (attributes: string[], mask?: string[]) => {
  await page.setContent(
    `<body style="margin:0;display:flex">${attributes
      .map((a) => `<div ${a} style="width:20px;height:20px;background:#0f0">`)
      .join("</div>")}</div>`,
  );
  const shot = await tool.takeScreenshotBuffer(page, {
    fullPage: false,
    mask: mask?.map((selector) => page.locator(selector)),
  });
  const { data, info } = await sharp(shot)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return [10, 30, 50].map((x) => {
    const i = (10 * info.width + x) * info.channels;
    const pixel = [...data.subarray(i, i + 3)];
    return pixel.every((v, c) => v === MASK[c]) ? "masked" : "shown";
  });
};

describe("data-cappa-mask", () => {
  it("masks elements carrying it, with no mask configured", async () => {
    expect(
      await capture([
        "data-cappa-mask",
        'data-cappa-mask="false"',
        'data-cappa-mask="live-feed"',
      ]),
    ).toEqual(["masked", "shown", "masked"]);
  });

  it("adds to the configured selectors", async () => {
    expect(await capture(["data-cappa-mask", "id=x", ""], ["#x"])).toEqual([
      "masked",
      "masked",
      "shown",
    ]);
  });
});
