import type { InterpretResult } from "@blazediff/interpret-native";
import type { Locator } from "playwright-core";
import type { VerdictAction, VerdictLabel } from "./agent/verdict";
import type { LogConsoleEvents } from "./consoleEvents";
import type { CropSetting } from "./crop";
import type { DeterministicSetting } from "./deterministic";
import type { BrowserConfig } from "./playwright";
import type { Plugin, PluginDef } from "./plugin";

export type PossiblePromise<T> = Promise<T> | T;

export interface ConfigEnv {
  /**
   * The CLI command being executed, for example `capture` or `review`.
   */
  command?: string;
  /**
   * The mode the CLI is running in, defaults to `process.env.NODE_ENV`.
   */
  mode: string;
  /**
   * The environment variables available when the configuration is loaded.
   */
  env: NodeJS.ProcessEnv;
}

/**
 * Configuration for the comparison of images
 */
export interface DiffConfig {
  /**
   * Matching threshold (0-1). Lower = more sensitive
   * Default = 0.1
   *
   * This affects how similar a pixel needs to be in the reference image to be considered the same.
   */
  threshold?: number;
  /**
   * Include anti-aliased pixels in diff count
   * Default = false
   *
   * When false, anti-aliased pixels are detected and ignored.
   *
   * For most users this should be false, because it makes comparisons very sensitive to sub-pixel differences of
   * fonts and other UI elements.
   */
  includeAA?: boolean;
  /**
   * Use fast buffer comparison for identical images
   * Default = true
   *
   * Screenshots whose files are byte-for-byte the same — cappa's note of where
   * they were rendered aside — pass without being decoded and compared pixel by
   * pixel. Pixel diff only.
   */
  fastBufferCheck?: boolean;
  /**
   * Maximum number of different pixels
   * Default = 0
   *
   * The amount of pixels that can be different before the comparison fails.
   */
  maxDiffPixels?: number;
  /**
   * Maximum percentage of pixels different
   * Default = 0
   *
   * The amount of pixels that can be different before the comparison fails as a percentage of the total pixels.
   * 0 = no difference, 100 = 100% difference.
   *
   * Since this is a relative value, it is affected by the size of the images. A 100px image with a 10% difference
   * is 10 pixels different, but a 1000px image with a 10% difference is 100 pixels different. On very large full page screenshots
   * this can mean that small changes still slip through.
   */
  maxDiffPercentage?: number;
  /**
   * Run structured interpretation after the raw pixel diff.
   * Default = false
   *
   * When enabled, changed screenshots get a `diff/<name>.json` sidecar describing
   * *what* changed (additions, deletions, color shifts) grouped into regions, with a
   * human-readable summary and severity. Pixel diff only — ignored when `type: 'gmsd'`.
   */
  interpret?: boolean;
}

/**
 * Configuration for the comparison of images using GMSD
 */
export interface DiffConfigGMSD {
  /**
   * The highest score that still passes. GMSD scores the image as a whole: 0
   * for no difference, higher the more it differs, rarely above 0.35.
   * @default 0.05
   */
  maxScore?: number;
  /**
   * Downsample factor:
   * - 0: full resolution (no downsampling)
   * - 1: 2x downsample using conv2 + subsampling (MATLAB-compatible)
   * @default 0
   */
  downsample?: 0 | 1;
  /**
   * Stability constant to prevent division by zero.
   * Tuned for 8-bit images (0-255 range).
   * @default 170 (from original GMSD MATLAB implementation)
   */
  c?: number;
}

export type DiffOptionsPixel = { type?: "pixel" } & DiffConfig;

export type DiffOptionsGMSD = { type: "gmsd" } & DiffConfigGMSD;

export type DiffOptions = DiffOptionsPixel | DiffOptionsGMSD;

/**
 * A server cappa starts before capturing — the app under test, such as a
 * Storybook or a preview build — and stops again when it is done.
 *
 * Not to be confused with cappa's own review server (`cappa review`,
 * `cappa serve`, `review.port`): this is what the plugins point at.
 */
export type WebServerConfig = {
  /**
   * Shell command that starts the server, e.g. `pnpm storybook --ci`.
   *
   * Run through a shell, so `pnpm build && pnpm preview` works — including on
   * Windows. The whole process tree is stopped when cappa is done.
   */
  command: string;
  /**
   * URL that answers with a 2xx or 3xx status once the server is ready.
   * Usually the same URL a plugin is configured with.
   */
  url: string;
  /**
   * Use a server that is already answering at `url` instead of starting one.
   *
   * A reused server skips `command` entirely — build step included — and is
   * never stopped, because cappa did not start it. When `false`, an answering
   * `url` is an error.
   *
   * @default !process.env.CI
   */
  reuseExistingServer?: boolean;
  /**
   * How long `url` may take to become ready, in milliseconds, measured from
   * the moment `command` is spawned — so it covers any build step in it.
   * @default 60000
   */
  timeout?: number;
  /**
   * Directory `command` runs in. A relative path resolves against the
   * directory of `cappa.config.ts`, not the current working directory.
   * @default the directory of `cappa.config.ts`
   */
  cwd?: string;
  /** Environment variables for `command`, merged over the inherited ones. */
  env?: Record<string, string>;
};

/**
 * Config used in `cappa.config.ts`
 *
 * @example
 * import { defineConfig } from '@cappa/core'
 * export default defineConfig({
 * ...
 * })
 */
export type UserConfig = {
  /**
   * The directory to save screenshots and other files in
   */
  outputDir?: string;
  /**
   * Configuration for the comparison of images
   */
  diff?: DiffOptions;
  /**
   * How often to capture a screenshot again when it does not match its
   * baseline, after the first attempt. `0` compares once.
   * @default 1
   */
  retries?: number;
  /**
   * The number of parallel browser contexts to use for taking screenshots
   */
  concurrency?: number;
  /**
   * Which browser console events to log while executing capture tasks.
   *
   * - `true` (default): every console message, at the logger's debug level
   * - `false`: none
   * - `"error" | "warn" | "info" | "log" | "debug"`: only messages at or above
   *   that severity, logged at their matching level (so `"error"` surfaces
   *   browser errors without `--log-level` tweaks)
   *
   * Uncaught page errors are always logged.
   */
  logConsoleEvents?: LogConsoleEvents;
  /**
   * Timeout in milliseconds for network connections (e.g. fetching stories,
   * navigating to pages). If a connection does not respond within this time,
   * the operation throws an error instead of waiting indefinitely.
   * @default 20000
   */
  connectionTimeout?: number;
  /**
   * An array of Cappa plugins used for generation.
   * Each plugin may have additional configurable options (defined within the plugin itself).
   */
  plugins?: Array<Plugin<any, any, any> | PluginDef<any, any>>;
  /**
   * Server(s) cappa starts before capturing and stops when it is done — the
   * app the plugins point at. Several entries start in parallel, and all must
   * be ready before anything is captured.
   *
   * @example
   * webServer: {
   *   command: "pnpm storybook --ci",
   *   url: "http://localhost:6006",
   * }
   */
  webServer?: WebServerConfig | WebServerConfig[];
  /**
   * Callback executed when screenshots fail comparison.
   * Receives the failing screenshots so they can be uploaded or processed.
   */
  onFail?: (screenshots: FailedScreenshot[]) => PossiblePromise<void>;
  /**
   * Default screenshot settings applied globally.
   * Plugins and per-task options can override these.
   */
  screenshot?: {
    /**
     * Whether to take full page screenshots by default.
     * @default true
     */
    fullPage?: boolean;
    /**
     * Default viewport size for screenshots.
     *
     * With `crop`, this is the size the page is laid out at — the most a
     * screenshot can cover, not the size it always has.
     * @default { width: 1920, height: 1080 }
     */
    viewport?: Viewport;
    /**
     * Crop screenshots to the content actually painted on the page instead
     * of capturing the whole viewport (or page).
     *
     * A small component on a 1920px wide viewport is mostly empty canvas,
     * which dilutes every percentage a diff reports: a changed word is 0.01%
     * of the viewport but several percent of the component. Cropping keeps
     * screenshots, diffs and thresholds about the content.
     *
     * `true` measures `body` with 8px of padding; pass an object to change
     * either. Plugins and per-screenshot options can override it.
     * @default false
     */
    crop?: CropSetting;
    /**
     * How a screenshot's pixels map to the page's — Playwright's `scale`.
     *
     * - `"css"`: one image pixel per CSS pixel, whatever the context's
     *   `deviceScaleFactor`. A 100×40 button is a 100×40 PNG.
     * - `"device"`: one image pixel per device pixel, so the PNG is
     *   `deviceScaleFactor` times larger — sharp captures of small components.
     *   Set `deviceScaleFactor` through `browser.provider`'s `contextOptions`.
     *
     * Changing it changes the size of every screenshot, so existing baselines
     * need re-approving. Pixel-count thresholds (`maxDiffPixels`) grow with
     * the square of the scale factor; `maxDiffPercentage` does not.
     * Plugins and per-screenshot options can override it.
     * @default "css"
     */
    scale?: ScreenshotScale;
  };
  /**
   * Give every page the same clock and the same random numbers on every run,
   * so "3 minutes ago" and shuffled placeholders stop failing the diff.
   *
   * `Date` stands still at `time` (in UTC unless `contextOptions.timezoneId`
   * says otherwise) while timers and `performance.now()` keep running;
   * `Math.random()` and `crypto.randomUUID()` are seeded. Off by default: a
   * page that waits for `Date.now()` to advance would wait forever.
   *
   * @default false
   * @example
   * deterministic: { time: "2024-01-15T12:00:00Z", seed: 1 }
   */
  deterministic?: DeterministicSetting;
  /**
   * The browser screenshots are taken in. Shaped like Vitest browser mode's
   * `browser` block.
   *
   * @example
   * import { playwright } from "@cappa/core/playwright";
   *
   * browser: {
   *   provider: playwright({
   *     // unset → cappa launches a local browser
   *     connectOptions: { wsEndpoint: process.env.CAPPA_BROWSER_WS },
   *   }),
   * }
   */
  browser?: BrowserConfig;
  /**
   * Configuration for the review UI.
   */
  review?: {
    /**
     * Color theme for the review UI.
     * - `'light'`: Light mode (default)
     * - `'dark'`: Dark mode
     */
    theme?: "light" | "dark";
    /**
     * Port for the review UI server.
     * @default 3000
     */
    port?: number;
    /**
     * How long the browser stays warm between captures started from the UI,
     * in milliseconds.
     *
     * Keeping it alive makes an interactive capture feel immediate instead of
     * paying browser startup on every click; evicting it when idle stops a
     * forgotten review session holding a browser process indefinitely. Set to
     * `0` to shut the browser down after every run.
     *
     * @default 300000 (5 minutes)
     */
    browserIdleTimeout?: number;
  };
};

export type Viewport = { width: number; height: number };

/** See `UserConfig.screenshot.scale`. */
export type ScreenshotScale = "css" | "device";

export type ScreenshotSettings = {
  fullPage?: boolean;
  /**
   * Crop to the content painted on the page — see `UserConfig.screenshot.crop`.
   * Overrides the global setting for this screenshot.
   */
  crop?: CropSetting;
  delay?: number;
  skip?: boolean;
  mask?: Locator[];
  omitBackground?: boolean;
  viewport?: Viewport;
  /**
   * `"css"` or `"device"` pixels — see `UserConfig.screenshot.scale`.
   * Overrides the global setting for this screenshot.
   */
  scale?: ScreenshotScale;
};

export type ScreenshotVariant = {
  id: string;
  label?: string;
  filename?: string;
  options?: ScreenshotSettings;
};

export type ScreenshotVariantWithUrl = {
  id: string;
  label?: string;
  filename?: string;
  url: string;
  options?: ScreenshotSettings;
};

export type ScreenshotOptions = ScreenshotSettings & {
  variants?: ScreenshotVariant[];
};

export type NewScreenshot = {
  actualPath: string;
  category: "new";
};

export type DeletedScreenshot = {
  category: "deleted";
  expectedPath: string;
};

/**
 * Pixel-diff statistics and optional structured interpretation for a changed
 * screenshot. Persisted as a `diff/<name>.json` sidecar next to the diff image
 * and read back when the review UI / CLI rebuild state from disk.
 */
export interface DiffMetadata {
  /** Number of differing pixels reported by the pixel diff. */
  numDiffPixels: number;
  /** Percentage of differing pixels (0-100). */
  percentDifference: number;
  /** Structured interpretation, present only when `diff.interpret` is enabled. */
  interpretation?: InterpretResult;
}

/**
 * A judge's verdict on a changed screenshot, as applied by the last
 * `cappa agent check` and shown in the review UI.
 */
export interface AgentReview {
  label: VerdictLabel;
  headline: string;
  rationale: string[];
  action: VerdictAction;
  /**
   * Always `agent`: only a judge labels a change. The wire format also
   * allows `heuristic`, which engines before 0.18 sent.
   */
  source: "agent";
  /** 0-1, when the judge gave one. */
  confidence?: number;
  /** Always false: a screenshot awaiting judgment carries no review. */
  pending: false;
  /** When the check that produced this ran (ISO 8601). */
  reviewedAt: string;
}

export type ChangedScreenshot = {
  category: "changed";
  diffPath: string;
  actualPath: string;
  expectedPath: string;
  /**
   * Diff statistics and optional interpretation loaded from the
   * `diff/<name>.json` sidecar. Absent if the sidecar was not written.
   */
  diffMeta?: DiffMetadata;
  /**
   * The judge's verdict from the last `cappa agent check`. Absent when it is
   * not judged yet, or when either image changed since — a verdict about other pixels is not one
   * worth showing.
   */
  review?: AgentReview;
};

export type PassedScreenshot = {
  category: "passed";
  actualPath: string;
  expectedPath: string;
};

export type Screenshot = {
  id: string;
  name: string;
  approved?: boolean;
  /**
   * The capture task that produced this screenshot, read back from the capture
   * manifest.
   *
   * A screenshot's name is a filename a plugin chose; a task id is that
   * plugin's own address for the thing it captured, and the two are unrelated
   * (Storybook writes `example/button/primary` for task
   * `example-button--primary`). Only a run can record the link, so this is
   * absent for anything captured before the manifest existed — a consumer that
   * needs a task id, such as re-capturing a single screenshot, must handle it
   * being missing rather than falling back to `name`.
   */
  taskId?: string;
  /** Plugin that owns `taskId`. Absent whenever `taskId` is. */
  plugin?: string;
  /**
   * Image pixels per CSS pixel of the actual / expected PNG, as stamped at
   * capture (`screenshot.scale: "device"` → the `deviceScaleFactor`). Absent
   * means 1. Divide an image's size by it to show it at its CSS size; two
   * different ratios mean the baseline predates a scale change.
   */
  actualPixelRatio?: number;
  expectedPixelRatio?: number;
  /**
   * OS and browser build the actual / expected PNG was rendered with, e.g.
   * `linux chromium/159.0.8154.112`. Only set, together, on a changed
   * screenshot whose baseline was rendered somewhere else — which may be the
   * whole difference. See `describeEnvironmentMismatch`.
   */
  actualEnvironment?: string;
  expectedEnvironment?: string;
} & (NewScreenshot | DeletedScreenshot | ChangedScreenshot | PassedScreenshot);

export type FailedScreenshot = Screenshot & {
  /**
   * Absolute path to the actual screenshot on disk.
   */
  absoluteActualPath?: string;
  /**
   * Absolute path to the expected screenshot on disk.
   */
  absoluteExpectedPath?: string;
  /**
   * Absolute path to the diff screenshot on disk.
   */
  absoluteDiffPath?: string;
};
