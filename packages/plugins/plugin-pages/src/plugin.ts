import {
  attachConsoleLogging,
  type Plugin,
  type ScreenshotCaptureExtras,
} from "@cappa/core";
import { getLogger } from "@cappa/logger";
import type { PageEntry, PagesPluginOptions } from "./types";
import {
  applyWaitStrategy,
  assertDistinctFilenames,
  deriveFilenameFromUrl,
  freezeUI,
  pageFilename,
  resolveWaitStrategy,
  waitForVisualIdle,
} from "./util";

/**
 * Pages Plugin for Cappa
 *
 * Takes screenshots of a list of URLs with configurable waiting strategies,
 * viewport overrides, masks, and delays.
 *
 * @example
 * ```ts
 * import { defineConfig } from '@cappa/core';
 * import { cappaPluginPages } from '@cappa/plugin-pages';
 *
 * export default defineConfig({
 *   plugins: [
 *     cappaPluginPages({
 *       pages: [
 *         { url: 'https://example.com', name: 'homepage' },
 *         { url: 'https://example.com/pricing', name: 'pricing' },
 *       ],
 *     }),
 *   ],
 * });
 * ```
 */
export const cappaPluginPages: Plugin<PagesPluginOptions, PageEntry> = (
  options,
) => {
  return {
    name: "PagesPlugin",
    description: "Takes screenshots of a list of URLs",

    // No `watch`: a task here is a URL, and the source behind it lives in a dev
    // server this plugin knows nothing about — there is no file-to-task mapping
    // to give. Watch mode therefore re-captures every page whenever anything in
    // the watched set changes, which is honest rather than precise. A plugin
    // that guessed would quietly miss the regression it was asked to catch.

    discover: async () => {
      if (!options) {
        throw new Error("Pages plugin options are required");
      }
      if (!options.pages || options.pages.length === 0) {
        throw new Error(
          "At least one page entry is required in the pages array",
        );
      }

      const logger = getLogger();

      assertDistinctFilenames(options.pages);

      const tasks = options.pages.map((entry) => {
        const name =
          entry.name ?? deriveFilenameFromUrl(entry.url).replace(/\.png$/, "");

        return {
          id: name,
          url: entry.url,
          data: entry,
        };
      });

      logger.start(`Found ${tasks.length} pages to screenshot...`);

      return tasks;
    },

    initPage: async (page, screenshotTool) => {
      const logger = getLogger();

      attachConsoleLogging(page, screenshotTool.logConsoleEvents, logger);

      return {};
    },

    execute: async (task, page, screenshotTool) => {
      const { data } = task;
      const entry = data as PageEntry;
      const logger = getLogger();

      try {
        const captureStart = performance.now();

        // Resolve screenshot options
        const mergedOptions = {
          ...options?.defaults,
          ...entry.options,
        };

        // Before navigating, so the page loads — and the waits below settle —
        // at the size it is captured at. Always set: the pooled page may still
        // have the previous task's viewport.
        const viewport = mergedOptions.viewport ?? screenshotTool.viewport;
        await page.setViewportSize(viewport);

        // Navigate to the page
        await page.goto(entry.url, {
          waitUntil: "domcontentloaded",
          timeout: screenshotTool.connectionTimeout,
        });

        // Freeze animations/transitions for deterministic screenshots
        await freezeUI(page);

        // Apply the resolved wait strategy
        const waitStrategy = resolveWaitStrategy(options?.wait, entry.wait);
        await applyWaitStrategy(page, waitStrategy);

        // Convert CSS selector masks to Playwright Locators
        const toLocatorMask = (mask?: string[]) =>
          mask?.map((selector: string) => page.locator(selector));

        // Build the filename
        const filename = pageFilename(entry);

        const screenshotSettings = {
          fullPage: mergedOptions.fullPage,
          crop: mergedOptions.crop,
          scale: mergedOptions.scale,
          delay: mergedOptions.delay,
          omitBackground: mergedOptions.omitBackground,
          viewport,
          mask: toLocatorMask(mergedOptions.mask),
        };

        const captureExtras: ScreenshotCaptureExtras = {
          saveDiffImage: true,
          diffImageFilename: filename,
          diff: mergedOptions.diff,
          skipBaseNavigation: true,
          waitForStability: waitForVisualIdle,
          captureStart,
        };

        const captureResult = await screenshotTool.captureWithVariants(
          page,
          filename,
          entry.url,
          screenshotSettings,
          [],
          captureExtras,
        );

        return {
          name: entry.name ?? task.id,
          url: entry.url,
          filepath: captureResult.base.filepath,
          success: captureResult.base.skipped
            ? undefined
            : captureResult.base.comparisonResult
              ? captureResult.base.comparisonResult.passed
              : false,
          isNew:
            !captureResult.base.skipped && !captureResult.base.comparisonResult
              ? true
              : undefined,
          skipped: captureResult.base.skipped,
        };
      } catch (error) {
        logger.error(
          `Error taking screenshot of ${entry.url}:`,
          (error as Error).message,
        );
        return {
          name: entry.name ?? task.id,
          url: entry.url,
          error: (error as Error)?.message ?? "Unknown error",
        };
      }
    },
  };
};
