import {
  attachConsoleLogging,
  type CropSetting,
  type Plugin,
  type ScreenshotCaptureExtras,
  type ScreenshotVariantWithUrl,
} from "@cappa/core";
import { getLogger } from "@cappa/logger";
import type { Page } from "playwright-core";
import type {
  DiffOptionsStorybook,
  ScreenshotOptionsStorybook,
  StorybookRenderOptions,
  StoryWaitOptions,
} from "../types";
import { assignFilenames } from "./filenames";
import { waitForStoryParameters } from "./story-parameters";
import { buildStorybookIframeUrl } from "./storybook-url";
import {
  buildFilename,
  freezeUI,
  waitForStoryConditions,
  waitForVisualIdle,
} from "./util";
import { DEFAULT_STORY_WATCH_PATHS, resolveStoryTasks } from "./watch";

/**
 * Wait for the play function to complete by checking the playAfterEach flag
 * Only waits if the story actually has a play function
 */
async function waitForPlayFunctionCompletion(page: Page, storyName: string) {
  const logger = getLogger();

  try {
    // First check if this story has a play function
    const hasPlayFunction = await page.evaluate(
      () => (window as any).__cappa_has_play_function === true,
    );

    if (!hasPlayFunction) {
      return;
    }

    logger.debug(
      `Waiting for play function to complete for story: ${storyName}`,
    );

    await page.waitForFunction(() => (window as any).playAfterEach === true, {
      timeout: 10000,
    });

    logger.debug(`Play function completed for story: ${storyName}`);

    // Reset the flags for the next story
    await page.evaluate(() => {
      (window as any).playAfterEach = false;
      (window as any).__cappa_has_play_function = false;
    });
  } catch {
    // Reset flags even on timeout
    await page.evaluate(() => {
      (window as any).playAfterEach = false;
      (window as any).__cappa_has_play_function = false;
    });
  }
}

export interface StorybookStory {
  id: string;
  name: string;
  title: string;
  kind: string;
  story: string;
  type: "story" | "docs";
  /**
   * The file this story was declared in, relative to the Storybook project.
   *
   * Storybook puts it in the index; cappa carries it onto the task so watch
   * mode can map a saved file back to the stories it produces. Optional
   * because an older Storybook, or a hand-written index, may not have it — a
   * story without one simply cannot be resolved precisely.
   */
  importPath?: string;
}

/**
 * Context passed to includeStories and excludeStories predicate functions.
 * Use these fields to decide which stories to include or exclude.
 */
export interface StoryFilterContext {
  id: string;
  title: string;
  name: string;
  /** Full story path: `${title}/${name}` (e.g. "Button/Primary") */
  filePath: string;
}

function toFilterContext(story: StorybookStory): StoryFilterContext {
  return {
    id: story.id,
    title: story.title,
    name: story.name,
    filePath: `${story.title}/${story.name}`,
  };
}

interface StorybookStoriesResponse {
  entries: Record<string, StorybookStory>;
}

export interface StorybookPluginOptions {
  /** Where the running Storybook is, e.g. `http://localhost:6006`. */
  url: string;
  /**
   * Optional predicate to include stories. If provided, only stories for which
   * it returns true are included. Example: (s) => s.id === 'button--primary'
   * or (s) => s.title === 'Button'.
   */
  includeStories?: (story: StoryFilterContext) => boolean;
  /**
   * Optional predicate to exclude stories. If provided, stories for which it
   * returns true are excluded (applied after includeStories). Example:
   * (s) => s.title === 'Input'.
   */
  excludeStories?: (story: StoryFilterContext) => boolean;
  /**
   * Viewport for stories that set none. Overrides `screenshot.viewport` in the
   * cappa config for this plugin.
   */
  defaultViewport?: { width: number; height: number };
  /**
   * Extra conditions every story waits for before it is captured. A story or
   * variant can override them with its own `wait` parameter.
   */
  wait?: StoryWaitOptions;
  storybook?: StorybookRenderOptions;
  /**
   * Crop every story's screenshot to the content it renders instead of the
   * whole viewport — see `screenshot.crop` in the cappa config, which this
   * overrides for this plugin. A story or variant can override it in turn
   * with its own `crop` parameter.
   *
   * The viewport stays what the story is laid out at, so responsive styles
   * are unaffected; it becomes the most a screenshot can cover.
   */
  crop?: CropSetting;
  /**
   * Globs, relative to the working directory, that watch mode should watch on
   * top of the project sources it watches anyway.
   *
   * Defaults to Storybook's own default story patterns. Set this when the
   * project's `stories` globs point somewhere those do not reach.
   */
  watchPaths?: string[];
}

/** Options that have moved, and what they are called now. */
const RENAMED_OPTIONS = {
  storybookUrl: "url",
  waitForSelector: "wait.waitForSelector",
  waitForTimeout: "wait.waitForTimeout",
};

/** Whether an options object was given and actually carries something. */
function hasEntries(value?: Record<string, unknown>) {
  return !!value && Object.keys(value).length > 0;
}

/**
 * Create a latch for a Promise. A latch is a Promise that can be resolved from outside.
 * @param T - The type of the Promise
 * @returns A latch for a Promise
 */
function createLatch<T>() {
  let resolve!: (v: T) => void;
  const p = new Promise<T>((r) => {
    resolve = r;
  });
  return { p, resolve };
}

/** What `discover` hands to `execute` for each story. */
type StoryTaskData = {
  story: StorybookStory;
  filename?: string;
};

/** What a page keeps between the stories captured on it. */
type StoryPageContext = {
  /** By story id: resolves with the parameters the story reports. */
  latchMap: Map<string, ParametersLatch>;
};

type ParametersLatch = {
  p: Promise<ScreenshotOptionsStorybook>;
  resolve: (v: ScreenshotOptionsStorybook) => void;
};

/**
 * Storybook Plugin for Cappa
 * Fetches stories from a running Storybook server and takes screenshots of each story.
 * Supports includeStories and excludeStories predicate functions for filtering.
 */
export const cappaPluginStorybook: Plugin<
  StorybookPluginOptions,
  StoryTaskData,
  StoryPageContext
> = (options) => {
  // Thrown while the config loads, not once a capture has started.
  for (const [before, now] of Object.entries(RENAMED_OPTIONS)) {
    if (options && before in options) {
      throw new Error(
        `cappaPluginStorybook: the \`${before}\` option is now called \`${now}\`.`,
      );
    }
  }

  // One warning per run: a missing addon affects every story the same way.
  let warnedMissingAddon = false;

  return {
    name: "StorybookPlugin",
    description:
      "Takes screenshots of Storybook stories with configurable options",

    discover: async (screenshotTool) => {
      if (!options) {
        throw new Error("Storybook plugin options are required");
      }
      if (!options.url) {
        throw new Error("url is required");
      }

      const logger = getLogger();

      const {
        url: storybookUrl,
        includeStories,
        excludeStories,
        storybook: defaultStorybookOptions,
      } = options;

      const storiesUrl = `${storybookUrl}/index.json`;
      logger.debug(`Fetching stories from: ${storiesUrl}`);

      const timeout = screenshotTool.connectionTimeout;

      let response: Response;
      try {
        response = await fetch(storiesUrl, {
          signal: AbortSignal.timeout(timeout),
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === "TimeoutError") {
          throw new Error(
            `Connection to Storybook at ${storybookUrl} timed out after ${timeout}ms. Make sure Storybook is running and accessible.`,
            { cause: error },
          );
        }
        // `cause` carries the `ECONNREFUSED` that `fetch failed` hides, which
        // is what lets the runner recognise an unreachable Storybook.
        throw new Error(
          `Failed to connect to Storybook at ${storybookUrl}. Make sure Storybook is running and accessible. Error: ${(error as Error).message}`,
          { cause: error },
        );
      }
      if (!response.ok) {
        throw new Error(
          `Failed to fetch stories: ${response.status} ${response.statusText}`,
        );
      }

      const data = (await response.json()) as StorybookStoriesResponse;
      const stories = Object.values(data.entries);

      // Before filtering, so a story is named the same whatever is selected.
      const filenames = assignFilenames(
        stories.filter((story) => story.type === "story"),
      );

      let filteredStories = stories;

      if (includeStories) {
        filteredStories = filteredStories.filter((story) =>
          includeStories(toFilterContext(story)),
        );
      }

      if (excludeStories) {
        filteredStories = filteredStories.filter(
          (story) => !excludeStories(toFilterContext(story)),
        );
      }

      filteredStories = filteredStories.filter(
        (story) => story.type === "story",
      );

      logger.start(`Found ${filteredStories.length} stories to screenshot...`);

      // Return tasks
      return filteredStories.map((story) => ({
        id: story.id,
        url: buildStorybookIframeUrl({
          baseUrl: storybookUrl,
          storyId: story.id,
          viewMode: defaultStorybookOptions?.viewMode,
          args: defaultStorybookOptions?.args,
          globals: defaultStorybookOptions?.globals,
          query: defaultStorybookOptions?.query,
          fullscreen: defaultStorybookOptions?.fullscreen,
          singleStory: defaultStorybookOptions?.singleStory,
        }),
        data: {
          story,
          filename: filenames.get(story.id),
        },
      }));
    },

    /**
     * Precise watch resolution, which is what makes watch mode worth running:
     * the story index already knows which file produced which story, so a saved
     * story file re-captures only its own stories. Everything else — the
     * components those stories render — resolves to `null` and re-runs the
     * plugin, because the index cannot say more than that.
     */
    watch: {
      paths: options?.watchPaths ?? DEFAULT_STORY_WATCH_PATHS,
      resolve: resolveStoryTasks,
    },

    initPage: async (page, screenshotTool) => {
      const logger = getLogger();

      const latchMap = new Map<string, ParametersLatch>();

      await page.exposeFunction(
        "__cappa_parameters",
        async (id: string, payload: ScreenshotOptionsStorybook) => {
          latchMap.get(id)?.resolve?.(payload);
        },
      );

      attachConsoleLogging(page, screenshotTool.logConsoleEvents, logger);

      return { latchMap };
    },

    // Phase 2: Execute single story
    execute: async (task, page, screenshotTool, context) => {
      const { url } = task;
      const data = task.data as StoryTaskData;
      const { story } = data;
      const logger = getLogger();
      const { storybook: defaultStorybookOptions } = options || {};

      try {
        // Setup latch for this story's parameters
        const currentLatch = createLatch<ScreenshotOptionsStorybook>();
        context.latchMap.set(story.id, currentLatch);

        // Navigate to story. The viewport is always set first: the pooled page
        // may still have the previous story's, and a component that reads the
        // width on mount would keep the layout for it.
        const captureStart = performance.now();
        const initialViewport =
          options?.defaultViewport ?? screenshotTool.viewport;
        await page.setViewportSize(initialViewport);
        await page.goto(url, { timeout: screenshotTool.connectionTimeout });

        // Get story parameters. The decorator reports them; a story it never
        // runs for must not hang the capture, so give up on it once
        // Storybook shows the story (or an error) without the decorator.
        const { parameters: storyParameters, status: parametersStatus } =
          await waitForStoryParameters(
            page,
            currentLatch.p,
            screenshotTool.connectionTimeout,
          );
        context.latchMap.delete(story.id);

        if (parametersStatus === "missing-addon") {
          if (!warnedMissingAddon) {
            warnedMissingAddon = true;
            logger.warn(
              `Story ${story.title} - ${story.name} rendered without the cappa addon, so story-level \`cappa\` parameters (skip, variants, viewport, masks, …) are ignored. ` +
                `Register it in .storybook/main.ts with \`addons: ["@cappa/plugin-storybook"]\`. ` +
                `If .storybook/preview.ts uses definePreview (CSF Next), also add it there: ` +
                `\`import cappa from "@cappa/plugin-storybook/preview"\` and \`definePreview({ addons: [cappa()] })\`.`,
            );
          } else {
            logger.debug(
              `Story ${story.title} - ${story.name} rendered without the cappa addon`,
            );
          }
        } else if (parametersStatus !== "reported") {
          logger.debug(
            `No cappa parameters for story ${story.title} - ${story.name} (${parametersStatus}); capturing with defaults`,
          );
        }

        const variantParameters = storyParameters?.variants ?? [];

        if (storyParameters?.skip) {
          logger.warn(`Skipping story ${story.title} - ${story.name}`);
          return {
            storyId: story.id,
            storyName: `${story.title} - ${story.name}`,
            skipped: true,
          };
        }

        if (storyParameters && Object.keys(storyParameters).length > 0) {
          logger.debug("Taking screenshot with options", storyParameters);
        }

        const resolvedViewport = storyParameters?.viewport ?? initialViewport;
        const viewportChanged =
          resolvedViewport.width !== initialViewport.width ||
          resolvedViewport.height !== initialViewport.height;
        if (viewportChanged) {
          await page.setViewportSize(resolvedViewport);
        }

        // Story-level args and globals, layered over the plugin-level ones.
        // Variants layer their own overrides on top of these.
        const storyArgs = {
          ...defaultStorybookOptions?.args,
          ...storyParameters?.args,
        };
        const storyGlobals = {
          ...defaultStorybookOptions?.globals,
          ...storyParameters?.globals,
        };

        // The story was loaded before it had told cappa anything, so args and
        // globals it asked for only reach it by rebuilding that URL, and its
        // own viewport is only there on mount, by loading it again. The reload
        // is paid only by stories that actually set one of them, and it
        // happens before the freeze/idle/play sequence below so that those all
        // wait on the render that is about to be captured.
        const baseUrl =
          hasEntries(storyParameters?.args) ||
          hasEntries(storyParameters?.globals)
            ? buildStorybookIframeUrl({
                baseUrl: options?.url || "",
                storyId: story.id,
                viewMode: defaultStorybookOptions?.viewMode,
                args: storyArgs,
                globals: storyGlobals,
                query: defaultStorybookOptions?.query,
                fullscreen: defaultStorybookOptions?.fullscreen,
                singleStory: defaultStorybookOptions?.singleStory,
              })
            : url;

        if (baseUrl !== url || viewportChanged) {
          logger.debug(`Reloading story with story-level render options`);
          await page.goto(baseUrl, {
            timeout: screenshotTool.connectionTimeout,
          });
        }

        const storyWait: StoryWaitOptions = {
          ...options?.wait,
          ...storyParameters?.wait,
        };
        // Every navigation renders the story — and runs its play function —
        // again, so variants wait for exactly what the base shot waits for.
        const settle = async (page: Page, wait: StoryWaitOptions) => {
          await waitForStoryConditions(page, wait);
          await waitForVisualIdle(page);
          await waitForPlayFunctionCompletion(
            page,
            `${story.title} - ${story.name}`,
          );
          if (wait.waitForTimeout) {
            await page.waitForTimeout(wait.waitForTimeout);
          }
        };

        await freezeUI(page);
        await settle(page, storyWait);

        const toLocatorMask = (mask?: string[]) =>
          mask?.map((selector) => page.locator(selector));

        const filename = data.filename ?? buildFilename(story);

        // Convert variants to the new format with URLs
        const variantsWithUrls: ScreenshotVariantWithUrl[] = [];
        const variantExtrasEntries: [
          string,
          {
            saveDiffImage: boolean;
            diffImageFilename?: string;
            diff?: DiffOptionsStorybook;
            waitForStability: (page: Page) => Promise<void>;
          },
        ][] = [];

        for (const variant of variantParameters) {
          // `getVariantFilename` also sanitizes an explicit `variant.filename`,
          // which is story-author input here, so it must not be used directly.
          const variantFilename = screenshotTool.getVariantFilename(filename, {
            id: variant.id,
            label: variant.label,
            filename: variant.filename,
          });

          // Variant args and globals layer over the story-level ones, which
          // already layer over the plugin-level defaults. Globals are what a
          // themed variant rides on: Storybook decodes them from the iframe
          // URL, so each variant renders under its own theme.
          const mergedArgs = { ...storyArgs, ...variant.options?.args };
          const mergedGlobals = {
            ...storyGlobals,
            ...variant.options?.globals,
          };

          variantsWithUrls.push({
            id: variant.id,
            label: variant.label,
            filename: variantFilename,
            url: buildStorybookIframeUrl({
              baseUrl: options?.url || "",
              storyId: story.id,
              viewMode: defaultStorybookOptions?.viewMode,
              args: mergedArgs,
              globals: mergedGlobals,
              query: defaultStorybookOptions?.query,
              fullscreen: defaultStorybookOptions?.fullscreen,
              singleStory: defaultStorybookOptions?.singleStory,
            }),
            options: variant.options
              ? {
                  ...variant.options,
                  mask: toLocatorMask(variant.options.mask),
                }
              : undefined,
          });

          variantExtrasEntries.push([
            variant.id,
            {
              saveDiffImage: true,
              diffImageFilename: variantFilename,
              diff: variant.options?.diff,
              waitForStability: (page) =>
                settle(page, { ...storyWait, ...variant.options?.wait }),
            },
          ]);
        }

        const baseOptions = {
          fullPage: storyParameters?.fullPage,
          crop: storyParameters?.crop ?? options?.crop,
          scale: storyParameters?.scale,
          delay: storyParameters?.delay,
          omitBackground: storyParameters?.omitBackground,
          skip: storyParameters?.skip,
          viewport: resolvedViewport,
          mask: toLocatorMask(storyParameters?.mask),
        };

        const variantFilenameMap = new Map<string, string>();
        for (const variant of variantsWithUrls) {
          const variantFilename = variant.filename;
          if (!variantFilename) continue; // Skip if no filename

          variantFilenameMap.set(variant.id, variantFilename);
        }

        const captureExtras: ScreenshotCaptureExtras = {
          saveDiffImage: true,
          diffImageFilename: filename,
          diff: storyParameters?.diff,
          variants: variantExtrasEntries.length
            ? Object.fromEntries(variantExtrasEntries)
            : undefined,
          skipBaseNavigation: true,
          captureStart,
        };

        const captureResult = await screenshotTool.captureWithVariants(
          page,
          filename,
          baseUrl,
          baseOptions,
          variantsWithUrls,
          captureExtras,
        );

        return {
          storyId: story.id,
          storyName: `${story.title} - ${story.name}`,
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
          `Error taking screenshot of story ${story.title} - ${story.name}:`,
          (error as Error).message,
        );
        return {
          storyId: story.id,
          storyName: `${story.title} - ${story.name}`,
          error: (error as Error)?.message ?? "Unknown error",
        };
      }
    },
  };
};
