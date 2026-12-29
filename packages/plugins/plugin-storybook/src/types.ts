import type { CropSetting, DiffOptions, ScreenshotScale } from "@cappa/core";

export interface StorybookRenderOptions {
  viewMode?: "story" | "docs";
  args?: Record<string, unknown>;
  globals?: Record<string, string | number | boolean>;
  query?: Record<string, string | number | boolean>;
  fullscreen?: boolean;
  singleStory?: boolean;
}

export type DiffOptionsStorybook = DiffOptions;

/**
 * What else to wait for before a story is captured. Cappa always waits for the
 * load event, fonts, images, a quiet DOM and the play function.
 */
export interface StoryWaitOptions {
  /** Wait for an element matching this selector to be visible. */
  waitForSelector?: string;
  /**
   * Wait until no request has been in flight for 500ms, for stories that fetch
   * after rendering. Gives up after 15s, and costs every story it is set for
   * at least those 500ms.
   * @default false
   */
  waitForNetworkIdle?: boolean;
  /** Wait this long (ms) after everything else. */
  waitForTimeout?: number;
}

export interface ScreenshotVariantOverrideStorybook {
  fullPage?: boolean;
  /**
   * Crop the screenshot to what the story renders instead of the whole
   * viewport. `true` crops with 8px of padding; `{ padding }` changes it.
   * Overrides the plugin's and the config's `crop`.
   */
  crop?: CropSetting;
  /**
   * `"device"` captures at the context's `deviceScaleFactor` instead of one
   * pixel per CSS pixel. Overrides the config's `screenshot.scale`.
   */
  scale?: ScreenshotScale;
  delay?: number;
  /**
   * Extra conditions to wait for before capturing, merged over the plugin's
   * `wait` — and, on a variant, over the story's.
   */
  wait?: StoryWaitOptions;
  skip?: boolean;
  mask?: string[];
  omitBackground?: boolean;
  viewport?: { width: number; height: number };
  /**
   * Storybook args to render this screenshot with, merged over the
   * plugin-level `storybook.args` — and, on a variant, over the story's own
   * `args`.
   */
  args?: Record<string, unknown>;
  /**
   * Storybook globals to render this screenshot with, merged over the
   * plugin-level `storybook.globals` — and, on a variant, over the story's own
   * `globals`.
   *
   * Args and globals are the only render inputs Storybook decodes from the
   * iframe URL, which is what makes them settable per screenshot: cappa
   * rebuilds the URL and loads it again. Parameters cannot work this way —
   * they are fixed when the story is prepared.
   */
  globals?: Record<string, string | number | boolean>;
  /**
   * Optional diff settings override applied when comparing this screenshot.
   * Supports both pixel (default) and gmsd algorithms.
   */
  diff?: DiffOptionsStorybook;
}

export interface ScreenshotVariantOptionsStorybook {
  id: string;
  label?: string;
  filename?: string;
  options?: ScreenshotVariantOverrideStorybook;
}

export interface ScreenshotOptionsStorybook
  extends ScreenshotVariantOverrideStorybook {
  variants?: ScreenshotVariantOptionsStorybook[];
}
