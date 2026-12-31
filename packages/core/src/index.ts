/**
 * What a `cappa.config.ts` and a custom plugin need, and all of it public API.
 * Everything else is in `@cappa/core/internal`, for cappa's own packages.
 */
export { defineConfig } from "./config";
export {
  attachConsoleLogging,
  type ConsoleLogLevel,
  type LogConsoleEvents,
} from "./consoleEvents";
export type { ContentCropOptions, CropSetting } from "./crop";
export type {
  DeterministicOptions,
  DeterministicSetting,
} from "./deterministic";
export {
  type BrowserConfig,
  type BrowserInstance,
  type BrowserName,
  type BrowserProvider,
  type ContainerBuildOptions,
  type ContainerOptions,
  type PlaywrightProviderOptions,
  playwright,
} from "./playwright";
export type {
  Plugin,
  PluginDef,
  PluginFunction,
  PluginTask,
  PluginWatch,
  PluginWatchResolve,
} from "./plugin";
export type { PluginCaptureResult } from "./runner/types";
export type {
  default as ScreenshotTool,
  ScreenshotCaptureDetails,
  ScreenshotCaptureExtras,
  ScreenshotCaptureResult,
  ScreenshotVariantCaptureDetails,
} from "./screenshot";
export type {
  AgentReview,
  ChangedScreenshot,
  ConfigEnv,
  DeletedScreenshot,
  DiffConfig,
  DiffConfigGMSD,
  DiffMetadata,
  DiffOptions,
  DiffOptionsGMSD,
  DiffOptionsPixel,
  FailedScreenshot,
  NewScreenshot,
  PassedScreenshot,
  Screenshot,
  ScreenshotOptions,
  ScreenshotScale,
  ScreenshotSettings,
  ScreenshotVariant,
  ScreenshotVariantWithUrl,
  UserConfig,
  Viewport,
  WebServerConfig,
} from "./types";
