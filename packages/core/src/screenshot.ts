import fsp from "node:fs/promises";
import path from "node:path";
import { getLogger, type Logger } from "@cappa/logger";
import {
  type Browser,
  type BrowserContext,
  type BrowserType,
  chromium,
  firefox,
  type Page,
  type PageScreenshotOptions,
  webkit,
} from "playwright-core";
import {
  compareImagesGMSD,
  DEFAULT_GMSD_MAX_SCORE,
  type CompareResult as GMSDCompareResult,
} from "./compare/gmsd";
import {
  compareImages,
  createDiffSizePngImage,
  type CompareResult as PixelCompareResult,
} from "./compare/pixel";
import type { LogConsoleEvents } from "./consoleEvents";
import {
  ensurePlaywrightContainer,
  installedPlaywrightPackageDir,
  installedPlaywrightVersion,
  type PlaywrightContainer,
} from "./container";
import { type CropSetting, measureContentClip, resolveCrop } from "./crop";
import {
  applyDeterministic,
  type DeterministicSetting,
  type ResolvedDeterministic,
  resolveDeterministic,
} from "./deterministic";
import {
  describeEnvironmentMismatch,
  formatEnvironment,
  osFromPlatform,
  osFromUserAgent,
  readEnvironment,
  withEnvironment,
} from "./features/png/environment";
import {
  describePixelRatioMismatch,
  type PixelRatioPair,
  readPixelRatio,
  withPixelRatio,
} from "./features/png/pixelRatio";
import { ScreenshotFileSystem } from "./filesystem";
import { sanitizeScreenshotFilename } from "./paths";
import {
  type BrowserConfig,
  type BrowserName,
  type ResolvedBrowserConfig,
  resolveBrowserConfig,
  resolveContainerOptions,
  resolveLaunchOptions,
  toBrowserRuns,
} from "./playwright";
import type { RunLogLevel } from "./runner/types";
import type {
  DiffConfig,
  DiffConfigGMSD,
  DiffOptions,
  DiffOptionsGMSD,
  DiffOptionsPixel,
  ScreenshotOptions,
  ScreenshotScale,
  ScreenshotSettings,
  ScreenshotVariant,
  ScreenshotVariantWithUrl,
} from "./types";

/**
 * `deviceScaleFactor` for contexts whose `contextOptions` set none. With the
 * default `scale: "css"` it only changes how the page renders, not the PNG.
 */
const DEFAULT_DEVICE_SCALE_FACTOR = 2;

/**
 * Elements masked in every screenshot, whatever its `mask` says. React renders
 * `data-cappa-mask={false}` as `"false"`, so that turns it off.
 */
const MASK_ATTRIBUTE_SELECTOR =
  '[data-cappa-mask]:not([data-cappa-mask="false"])';

const defaultPixelDiffConfig: DiffOptionsPixel = {
  type: "pixel",
  threshold: 0.1,
  includeAA: false,
  fastBufferCheck: true,
  maxDiffPixels: 0,
  maxDiffPercentage: 0,
};

/** Ignoring it would compare against the default without saying so. */
const GMSD_THRESHOLD_RENAMED =
  'diff.threshold only applies to type "pixel". For "gmsd", the limit is now called maxScore.';

const defaultGMSDDiffConfig: DiffOptionsGMSD = {
  type: "gmsd",
  maxScore: DEFAULT_GMSD_MAX_SCORE,
  downsample: 0,
  c: 170,
};

export interface ScreenshotCaptureDetails {
  filename: string;
  filepath?: string;
  comparisonResult?: PixelCompareResult | GMSDCompareResult;
  diffImagePath?: string;
  skipped?: boolean;
}

export interface ScreenshotVariantCaptureDetails
  extends ScreenshotCaptureDetails {
  id: string;
  label?: string;
}

export interface ScreenshotCaptureResult {
  base: ScreenshotCaptureDetails;
  variants: ScreenshotVariantCaptureDetails[];
}

export interface ScreenshotCaptureExtras {
  saveDiffImage?: boolean;
  diffImageFilename?: string;
  variants?: Record<
    string,
    {
      saveDiffImage?: boolean;
      diffImageFilename?: string;
      diff?: DiffOptions;
      /** Used for this variant instead of the shared `waitForStability`. */
      waitForStability?: (page: Page) => Promise<void>;
    }
  >;
  /**
   * Optional diff configuration override applied to this capture.
   * Merged on top of the global ScreenshotTool diff config.
   */
  diff?: DiffOptions;
  /**
   * Skip navigating to the base URL before capturing the base screenshot.
   * Use this when the page is already at the correct URL and in a stable state,
   * to avoid the redundant navigation.
   */
  skipBaseNavigation?: boolean;
  /**
   * Optional callback invoked after each navigation (variants only, or base when
   * skipBaseNavigation is false) to wait for visual stability before capturing.
   */
  waitForStability?: (page: Page) => Promise<void>;
  /**
   * Timestamp (from `performance.now()`) marking when the screenshot process
   * started — i.e. when the browser first navigated to the page. When provided,
   * the logged duration covers the full journey: navigation → stability waits →
   * capture. When omitted, timing begins at the capture step itself.
   */
  captureStart?: number;
}

/** The logger surface `ScreenshotTool` actually uses. */
export type ScreenshotLogger = Pick<
  Logger,
  "debug" | "info" | "warn" | "error" | "success"
>;

/** Receives this tool's log output instead of the global logger. */
export type ScreenshotLogSink = (
  level: RunLogLevel,
  message: string,
  ...args: unknown[]
) => void;

/**
 * Notified whenever this tool writes a screenshot.
 *
 * `page` identifies the caller: a run captures several tasks in parallel, one
 * per pooled page, so the page is the only thing that ties a filename back to
 * the task that asked for it. `details` carries the comparison, or none when
 * there was no baseline to compare with.
 */
export type ScreenshotCaptureSink = (
  page: Page,
  filename: string,
  details: ScreenshotCaptureDetails,
) => void;

const LOG_SINK_LEVELS = [
  "debug",
  "info",
  "warn",
  "error",
  "success",
] as const satisfies readonly RunLogLevel[];

/** A logger-shaped object that forwards every call to `sink`. */
const toSinkLogger = (sink: ScreenshotLogSink): ScreenshotLogger =>
  Object.fromEntries(
    LOG_SINK_LEVELS.map((level) => [
      level,
      (message: unknown, ...args: unknown[]) =>
        sink(level, String(message), ...args),
    ]),
  ) as ScreenshotLogger;

const browserMap: Record<BrowserName, BrowserType> = {
  chromium,
  firefox,
  webkit,
};

/** Where the remote-browser recipe lives; linked from connection errors. */
const REMOTE_BROWSER_DOCS =
  "https://tim-richter.github.io/cappa/configuration/#connecting-to-a-remote-browser";

/**
 * Turn a raw `browserType.connect()` failure into something actionable.
 *
 * Exported for tests.
 */
export const describeConnectError = (
  error: unknown,
  wsEndpoint: string,
  clientVersion: string | null = installedPlaywrightVersion(),
  container?: { image: string },
): Error => {
  const message = error instanceof Error ? error.message : String(error);

  if (
    container &&
    (/version mismatch/i.test(message) || /\b428\b/.test(message))
  ) {
    return new Error(
      `The container image ${container.image} runs a different Playwright version than this client${
        clientVersion ? ` (playwright-core ${clientVersion})` : ""
      }. A custom playwright({ container: { image } }) must be built from the official image for the same version — use {version} in the tag.\n\n${message}`,
      { cause: error },
    );
  }

  if (/version mismatch/i.test(message) || /\b428\b/.test(message)) {
    const image = clientVersion
      ? `mcr.microsoft.com/playwright:v${clientVersion}-noble`
      : "the mcr.microsoft.com/playwright image matching your playwright-core";
    return new Error(
      `The Playwright server at ${wsEndpoint} runs a different Playwright version than this client${
        clientVersion ? ` (playwright-core ${clientVersion})` : ""
      }. Run the server from ${image}.\n\n${message}`,
      { cause: error },
    );
  }

  if (/timeout/i.test(message) && /exceeded/i.test(message)) {
    return new Error(
      `Timed out connecting to the Playwright server at ${wsEndpoint}. See ${REMOTE_BROWSER_DOCS}\n\n${message}`,
      { cause: error },
    );
  }

  return new Error(
    `No Playwright server at ${wsEndpoint}. Start one with \`playwright run-server\`, or unset connectOptions.wsEndpoint to launch a local browser. See ${REMOTE_BROWSER_DOCS}\n\n${message}`,
    { cause: error },
  );
};

class ScreenshotTool {
  browserType: BrowserName;
  headless: boolean;
  /** Browser provider, headless mode and instance — see `UserConfig.browser`. */
  browserConfig: ResolvedBrowserConfig;
  /**
   * Set when the browser goes away underneath the tool — a remote browser
   * server restarting, or a local browser crashing. `WarmBrowser` checks it so
   * it starts a fresh browser instead of handing out a dead one.
   */
  disconnected = false;
  viewport: { width: number; height: number };
  fullPage: boolean;
  /** Default content crop; a screenshot's own `crop` overrides it. */
  crop: CropSetting;
  /** Default `scale`; a screenshot's own `scale` overrides it. */
  scale: ScreenshotScale;
  outputDir: string;
  browser: Browser | null = null;
  context: BrowserContext | null = null;
  page: Page | null = null;
  concurrency: number;
  contexts: BrowserContext[] = [];
  pages: Page[] = [];
  diff: DiffOptions;
  /**
   * Where this tool's own output goes.
   *
   * Normally the global logger. While a `CaptureRunner` owns the tool it is
   * swapped for a shim that forwards into the run's event stream instead — see
   * `setLogSink`.
   */
  logger: ScreenshotLogger;
  retries: number;
  filesystem: ScreenshotFileSystem;
  logConsoleEvents: LogConsoleEvents;
  connectionTimeout: number;
  /** The container `init()` started or reused, when `container` is on. */
  container: PlaywrightContainer | null = null;
  /** Fixed clock and seeded randomness, or `null` when off. */
  deterministic: ResolvedDeterministic | null;
  /**
   * OS and browser build screenshots are rendered with, stamped into each PNG.
   * `null` until `init()`, and when the browser does not say.
   */
  environment: string | null = null;
  /** Goes at the end of every screenshot name — see `BrowserRun`. */
  readonly filenameSuffix: string;
  private defaultUserAgent = "";
  /** The real logger, kept so `setLogSink(null)` restores the same instance. */
  private readonly baseLogger: ScreenshotLogger;
  /** Set while a `CaptureRunner` owns this tool — see `setCaptureSink`. */
  private captureSink: ScreenshotCaptureSink | null = null;

  constructor(options: {
    /**
     * Provider, headless mode and instance. When given, `browserType` and
     * `headless` are ignored — they are derived from it.
     */
    browser?: BrowserConfig;
    /** See `BrowserRun`. One tool is one browser. */
    filenameSuffix?: string;
    browserType?: BrowserName;
    headless?: boolean;
    viewport?: { width: number; height: number };
    fullPage?: boolean;
    crop?: CropSetting;
    scale?: ScreenshotScale;
    outputDir?: string;
    diff?: DiffOptions;
    retries?: number;
    concurrency?: number;
    logConsoleEvents?: LogConsoleEvents;
    connectionTimeout?: number;
    /** See `UserConfig.deterministic`. */
    deterministic?: DeterministicSetting;
  }) {
    const [{ browser }] = toBrowserRuns(
      resolveBrowserConfig(
        options.browser ?? {
          headless: options.headless !== false, // Default to headless
          instances: [{ browser: options.browserType || "chromium" }],
        },
      ),
    );
    this.browserConfig = browser;
    this.filenameSuffix = options.filenameSuffix ?? "";
    this.browserType = this.browserConfig.instances[0].browser;
    this.headless = this.browserConfig.headless;
    this.viewport = options.viewport || { width: 1920, height: 1080 };
    this.fullPage = options.fullPage ?? true;
    this.crop = options.crop ?? false;
    this.scale = options.scale ?? "css";
    this.outputDir = options.outputDir || "./screenshots";
    this.diff = this.resolveDiffOptions(options.diff);
    this.concurrency = Math.max(1, options.concurrency || 1);
    this.logConsoleEvents = options.logConsoleEvents ?? true;
    this.connectionTimeout = options.connectionTimeout ?? 20000;
    this.deterministic = resolveDeterministic(options.deterministic);

    this.baseLogger = getLogger();
    this.logger = this.baseLogger;
    this.retries = options.retries ?? 1;
    this.filesystem = new ScreenshotFileSystem(this.outputDir);
  }

  /**
   * Send this tool's own log output to `sink` instead of the global logger.
   *
   * `ScreenshotTool` writes lines a user expects to see — "Screenshot saved",
   * "Screenshot passed visual comparison", the retry warnings — straight to the
   * logger. That is fine in-process and useless over a network: with the
   * browser on another machine those lines would stay in the *host's* terminal
   * while the client showed a run with no commentary. A `CaptureRunner` installs
   * a sink for the duration of a run so they travel as `log` events instead.
   *
   * Pass `null` to restore the real logger.
   */
  setLogSink(sink: ScreenshotLogSink | null): void {
    this.logger = sink ? toSinkLogger(sink) : this.baseLogger;
  }

  /**
   * Report every screenshot this tool writes to `sink`.
   *
   * A `CaptureRunner` installs one for the duration of a run so it can record
   * which task produced which file. Nothing else can know: a plugin picks the
   * filename inside `execute` and is free to derive it from the task however
   * it likes, so the only reliable observation point is the write itself —
   * which also catches variants, whose filenames the plugin never states.
   *
   * Pass `null` to stop reporting.
   */
  setCaptureSink(sink: ScreenshotCaptureSink | null): void {
    this.captureSink = sink;
  }

  private resolveDiffOptions(diff?: DiffOptions): DiffOptions {
    if (diff?.type === "gmsd") {
      return { ...defaultGMSDDiffConfig, ...diff };
    }

    return { ...defaultPixelDiffConfig, ...diff, type: "pixel" };
  }

  private mergeDiffOptions(override?: DiffOptions): DiffOptions {
    const base = this.resolveDiffOptions(this.diff);

    if (!override) {
      return base;
    }

    // The other algorithm's settings mean nothing to this one, so switching
    // starts from its defaults.
    const type = override.type ?? base.type;
    const merged =
      type === base.type
        ? { ...base, ...override, type }
        : this.resolveDiffOptions({ ...override, type } as DiffOptions);

    if (type === "gmsd" && (merged as DiffConfig).threshold !== undefined) {
      throw new Error(GMSD_THRESHOLD_RENAMED);
    }

    return merged as DiffOptions;
  }

  /**
   * Initialize playwright and page
   */
  async init() {
    const browserType = browserMap[this.browserType];
    if (!browserType) {
      throw new Error(`Unsupported browser type: ${this.browserType}`);
    }

    const { connectOptions, cdpOptions, contextOptions } =
      this.browserConfig.provider.options;
    const launch = resolveLaunchOptions(this.browserConfig);

    const container = resolveContainerOptions(
      this.browserConfig.provider.options.container,
    );
    let connect = connectOptions?.wsEndpoint
      ? { ...connectOptions, wsEndpoint: connectOptions.wsEndpoint }
      : null;
    if (connect && container) {
      this.logger.debug(
        `connectOptions.wsEndpoint is set (${connect.wsEndpoint}); not starting a container.`,
      );
    } else if (container) {
      const version = installedPlaywrightVersion();
      const packageDir = installedPlaywrightPackageDir();
      if (!version || !packageDir) {
        throw new Error(
          "playwright({ container }) needs the installed playwright-core, but its package.json could not be read.",
        );
      }
      this.container = await ensurePlaywrightContainer({
        ...container,
        version,
        packageDir,
        log: (message) => this.logger.info(message),
      });
      connect = {
        // The container is cappa's own, on this machine: let it reach the
        // dev server on localhost unless the config says otherwise.
        exposeNetwork: "<loopback>",
        ...connectOptions,
        wsEndpoint: this.container.wsEndpoint,
      };
    }

    let browser: Browser;
    if (cdpOptions) {
      const version = installedPlaywrightVersion();
      const [major = 0, minor = 0] = (version ?? "").split(".").map(Number);
      if (!(major > 1 || (major === 1 && minor >= 60))) {
        throw new Error(
          "Connecting over CDP requires playwright-core 1.60 or newer.",
        );
      }
      try {
        // Leave the attached browser's default context unchanged.
        browser = await chromium.connectOverCDP(cdpOptions.endpointURL, {
          noDefaults: true,
          timeout: cdpOptions.timeout,
        });
      } catch {
        // Playwright's connection error can contain a bearer URL or headers.
        throw new Error(
          "Could not connect to Chromium over CDP. Check the browser endpoint, credentials, and reachability.",
        );
      }
    } else if (connect) {
      const { wsEndpoint, ...options } = connect;
      try {
        browser = await browserType.connect(wsEndpoint, {
          ...options,
          headers: {
            "x-playwright-launch-options": JSON.stringify(launch),
            ...options.headers,
          },
        });
      } catch (error) {
        throw describeConnectError(
          error,
          wsEndpoint,
          undefined,
          this.container ?? undefined,
        );
      }
      if (!options.headers?.["x-playwright-launch-options"]) {
        await this.warnAboutDroppedArgs(browser, launch.args ?? []);
      }
    } else {
      browser = await browserType.launch(launch);
    }

    if (!browser)
      throw new Error("Something went wrong with starting the browser.");

    this.browser = browser;
    this.disconnected = false;
    browser.on("disconnected", () => {
      // Only the browser this tool currently owns; a stale listener from a
      // closed browser must not mark its replacement dead.
      if (this.browser === browser) {
        this.disconnected = true;
      }
    });

    try {
      // A custom user agent needs no measuring — it is used as given.
      if (!contextOptions?.userAgent) {
        const tempCtx = await browser.newContext();
        try {
          const tempPage = await tempCtx.newPage();
          this.defaultUserAgent = await tempPage.evaluate(
            () => navigator.userAgent,
          );
        } finally {
          await tempCtx.close();
        }
      }

      const os = this.container
        ? "linux"
        : connect || cdpOptions
          ? osFromUserAgent(this.defaultUserAgent)
          : osFromPlatform(process.platform);
      this.environment = os
        ? formatEnvironment(os, this.browserType, browser.version())
        : null;

      await this.createContexts();
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  /**
   * Playwright servers since 1.60 ignore a client's launch arguments without
   * saying so, unless started with `--unsafe`. Ask the browser what it was
   * really started with, so the difference is not left to the pixels.
   */
  private async warnAboutDroppedArgs(browser: Browser, args: string[]) {
    if (this.browserType !== "chromium" || args.length === 0) return;
    try {
      const session = await browser.newBrowserCDPSession();
      const { commandLine } = await session.send("SystemInfo.getInfo");
      await session.detach();
      // By switch name: Chromium quotes values its own way.
      const dropped = args.filter(
        (arg) => !commandLine.includes(arg.split("=", 1)[0] ?? arg),
      );
      if (!commandLine || dropped.length === 0) return;
      this.logger.warn(
        `The Playwright server ignored these browser launch arguments: ${dropped.join(" ")}. ` +
          "Start it with `run-server --unsafe`, on an address only trusted clients reach, so it honours them. " +
          `See ${REMOTE_BROWSER_DOCS}`,
      );
    } catch (error) {
      this.logger.debug("Could not read the browser's command line:", error);
    }
  }

  /**
   * Create the pool of browser contexts and pages.
   *
   * `contextOptions` from the provider merge over cappa's defaults; the
   * viewport and the `CappaStorybook` user-agent suffix always win, because
   * plugins and `isCappa()` rely on them.
   */
  private async createContexts() {
    const browser = this.browser;
    if (!browser) {
      throw new Error("Browser not initialized");
    }

    const { contextOptions, actionTimeout } =
      this.browserConfig.provider.options;
    const { viewport: _ignored, ...extraContextOptions } = (contextOptions ??
      {}) as NonNullable<typeof contextOptions> & { viewport?: unknown };

    // Create N contexts and pages in parallel
    const results = await Promise.all(
      Array.from({ length: this.concurrency }, async () => {
        const context = await browser.newContext({
          reducedMotion: "reduce",
          deviceScaleFactor: DEFAULT_DEVICE_SCALE_FACTOR,
          // A fixed instant still reads differently in every time zone.
          ...(this.deterministic ? { timezoneId: "UTC" } : {}),
          ...extraContextOptions,
          userAgent: `${contextOptions?.userAgent ?? this.defaultUserAgent} CappaStorybook`,
          viewport: this.viewport,
        });
        if (actionTimeout) {
          context.setDefaultTimeout(actionTimeout);
        }
        if (this.deterministic) {
          await applyDeterministic(context, this.deterministic);
        }
        const page = await context.newPage();
        return { context, page };
      }),
    );

    this.contexts = results.map((r) => r.context);
    this.pages = results.map((r) => r.page);

    // Backward compatibility
    this.context = this.contexts[0] ?? null;
    this.page = this.pages[0] ?? null;
  }

  /**
   * Closes every context and page, leaving the browser process running.
   */
  async closeContexts() {
    for (const context of this.contexts) {
      await context.close();
    }

    this.contexts = [];
    this.pages = [];
    this.context = null;
    this.page = null;
  }

  /**
   * Throw away the current contexts and build a fresh pool on the same browser.
   *
   * A long-lived process that keeps the browser warm between capture runs must
   * call this first: contexts accumulate cookies, storage and scroll position,
   * and a screenshot taken against leaked state is not the screenshot the CLI
   * would have taken with a fresh browser.
   */
  async recycleContexts() {
    if (!this.browser) {
      throw new Error("Browser not initialized");
    }

    await this.closeContexts();
    await this.createContexts();
  }

  /**
   * Closes browser
   * If not closed, the process will not exit
   *
   * Tolerant of a browser that is already gone. A Ctrl-C in a terminal is
   * delivered to the whole foreground process group, Chromium included, so by
   * the time a signal handler gets here every context can already be dead and
   * closing one throws `Failed to find context with id …`. Letting that escape
   * turns a clean shutdown into an uncaught exception, which is the one thing
   * teardown must never do.
   */
  async close() {
    try {
      await this.closeContexts();
    } catch (error) {
      getLogger().debug("Error closing browser contexts:", error);
      this.contexts = [];
      this.pages = [];
      this.context = null;
      this.page = null;
    }

    const browser = this.browser;
    if (browser) {
      // Detach first, so our own close is not reported as a lost browser.
      this.browser = null;
      try {
        await browser.close();
      } catch (error) {
        getLogger().debug("Error closing the browser:", error);
      }
    }
    this.disconnected = false;

    const container = this.container;
    this.container = null;
    const options = resolveContainerOptions(
      this.browserConfig.provider.options.container,
    );
    // Only remove a container this tool started: a reused one belongs to
    // whichever run is still connected to it.
    if (container && options && !options.keepAlive && !container.reused) {
      try {
        await container.stop();
      } catch (error) {
        getLogger().debug("Error removing the Playwright container:", error);
      }
    }
  }

  /**
   * Navigates to a URL with "domcontentloaded" waitUntil
   */
  async goTo(page: Page, url: string) {
    if (!this.context) {
      throw new Error("Browser not initialized");
    }
    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: this.connectionTimeout,
    });
  }

  /**
   * Takes a screenshot of the page
   */
  async takeScreenshot(
    page: Page,
    filename: string,
    options: ScreenshotSettings,
  ) {
    if (!this.browser) {
      throw new Error("Browser not initialized");
    }

    if (options.skip) {
      return;
    }

    try {
      // Generate filename - save to actual directory
      const filepath = this.filesystem.getActualFilePath(
        this.toBrowserFilename(filename),
      );

      // Ensure parent directories exist before taking screenshot
      await this.filesystem.ensureParentDir(filepath);

      await this.shoot(page, options, filepath);

      this.logger.success(`Screenshot saved: ${filepath}`);

      return filepath;
    } catch (error) {
      this.logger.error(
        `Error taking screenshot of ${page.url()}:`,
        (error as Error).message,
      );
      throw error;
    }
  }

  /**
   * Take one screenshot with `options`, under its viewport and after its
   * delay, cropped to the page's content when `crop` asks for it.
   *
   * The crop is measured right before the shot, after the delay, so it sees
   * the same render the screenshot does — and every retry measures afresh.
   */
  private async shoot(
    page: Page,
    options: ScreenshotSettings,
    filepath?: string,
  ): Promise<Buffer> {
    const fullPage = options.fullPage ?? this.fullPage;
    const crop = resolveCrop(options.crop ?? this.crop);

    return this.withViewport(page, options.viewport, async () => {
      if (options.delay) {
        this.logger.debug(
          `Waiting ${options.delay}ms before taking screenshot`,
        );
        await page.waitForTimeout(options.delay);
      }

      const clip = crop
        ? await measureContentClip(page, crop, fullPage)
        : undefined;
      if (crop && !clip) {
        this.logger.debug(
          `Nothing painted inside "${crop.root}" to crop to; taking the uncropped screenshot`,
        );
      }

      const screenshotOptions = {
        fullPage,
        clip,
        type: "png" as const,
        timeout: 60000,
        mask: [...(options.mask ?? []), page.locator(MASK_ATTRIBUTE_SELECTOR)],
        omitBackground: options.omitBackground,
        scale: options.scale ?? this.scale,
        animations: "disabled",
        caret: "hide",
      } satisfies PageScreenshotOptions;

      let buffer = withPixelRatio(
        await page.screenshot(screenshotOptions),
        this.pixelRatioFor(options),
      );
      if (this.environment) {
        buffer = withEnvironment(buffer, this.environment);
      }
      if (filepath) {
        await fsp.writeFile(filepath, buffer);
      }
      return buffer;
    });
  }

  /**
   * Image pixels per CSS pixel for a screenshot taken with `options`: the
   * context's `deviceScaleFactor` with `scale: "device"`, else 1.
   *
   * Stamped into every PNG (see `features/png/pixelRatio.ts`) so a baseline
   * remembers the ratio it was captured at.
   */
  pixelRatioFor(options: Pick<ScreenshotSettings, "scale">): number {
    if ((options.scale ?? this.scale) !== "device") return 1;
    const contextOptions = this.browserConfig.provider.options.contextOptions;
    return contextOptions?.deviceScaleFactor ?? DEFAULT_DEVICE_SCALE_FACTOR;
  }

  /**
   * Sets the viewport size and executes the action, ensuring the original viewport is restored
   * even if the action throws an error.
   */
  private async withViewport<T>(
    page: Page,
    viewport: ScreenshotSettings["viewport"],
    action: () => Promise<T>,
  ): Promise<T> {
    if (!viewport) {
      return action();
    }

    const previousViewport = page.viewportSize();

    // Check if the new viewport is the same as the current one
    if (
      previousViewport &&
      previousViewport.width === viewport.width &&
      previousViewport.height === viewport.height
    ) {
      return action();
    }

    await page.setViewportSize(viewport);

    try {
      return await action();
    } finally {
      // Always restore the original viewport, even if the action throws an error
      if (previousViewport) {
        await page.setViewportSize(previousViewport);
      }
    }
  }

  /**
   * Takes a screenshot and returns the buffer (for comparison purposes)
   */
  async takeScreenshotBuffer(
    page: Page,
    options: ScreenshotSettings,
  ): Promise<Buffer> {
    if (!this.browser) {
      throw new Error("Browser not initialized");
    }

    if (options.skip) {
      throw new Error("Screenshot skipped");
    }

    try {
      // Take screenshot without saving to file
      return await this.shoot(page, options);
    } catch (error) {
      this.logger.error(
        `Error taking screenshot of ${page.url()}:`,
        (error as Error).message,
      );
      throw error;
    }
  }

  async takeScreenshotWithComparison(
    page: Page,
    filename: string,
    referenceImage: string | Buffer,
    options: ScreenshotSettings & {
      saveDiffImage?: boolean;
      diffImageFilename?: string;
    },
    diffOverride?: DiffOptions,
  ): Promise<{
    screenshotPath: string;
    comparisonResult: PixelCompareResult | GMSDCompareResult;
    diffImagePath?: string;
    /** Set when the baseline was captured at another pixel ratio. */
    pixelRatio?: PixelRatioPair;
  }> {
    if (!this.browser) {
      throw new Error("Browser not initialized");
    }

    try {
      // Generate filename and take screenshot - save to actual directory
      const actualFilename = this.toBrowserFilename(filename);
      const filepath = this.filesystem.getActualFilePath(actualFilename);

      const screenshotSettings: ScreenshotSettings = {
        fullPage: options.fullPage ?? this.fullPage,
        crop: options.crop,
        scale: options.scale,
        mask: options.mask,
        omitBackground: options.omitBackground,
        delay: options.delay,
        viewport: options.viewport,
      };

      const retryScreenshot = await this.retryScreenshot(
        page,
        referenceImage,
        screenshotSettings,
        diffOverride,
      );

      if (!retryScreenshot.screenshotPath) {
        throw new Error("Screenshot buffer is undefined");
      }

      // Save screenshot to actual directory
      await this.filesystem.writeActualFile(
        actualFilename,
        retryScreenshot.screenshotPath,
      );
      this.logger.debug(`Actual screenshot saved: ${filepath}`);

      if (retryScreenshot.passed) {
        this.logger.success(`Screenshot passed visual comparison`);
      } else {
        this.logger.error(`Screenshot failed visual comparison`);
      }

      let diffImagePath: string | undefined;

      // Save diff image if requested and there are differences
      if (
        options.saveDiffImage &&
        retryScreenshot.comparisonResult?.diffBuffer &&
        !retryScreenshot.passed
      ) {
        const diffFilename = this.toBrowserFilename(
          options.diffImageFilename || filename,
        );
        // Save to diff directory
        diffImagePath = this.filesystem.getDiffFilePath(diffFilename);

        await this.filesystem.writeDiffFile(
          diffFilename,
          retryScreenshot.comparisonResult.diffBuffer,
        );

        this.logger.debug(`Diff image saved: ${diffImagePath}`);

        // When interpretation is enabled, persist diff stats + interpretation as
        // a sidecar so the review UI and CLI can surface them after rebuilding
        // state from disk. Skipped entirely otherwise so no extra files appear
        // for users who have not opted in (pixel only).
        const result = retryScreenshot.comparisonResult;
        if ("numDiffPixels" in result && result.interpretation) {
          await this.filesystem.writeDiffMetaFile(diffFilename, {
            numDiffPixels: result.numDiffPixels,
            percentDifference: result.percentDifference,
            interpretation: result.interpretation,
          });
        }
      }

      // Size changes are diffed on a padded canvas, so the diff written above
      // already shows where the images diverge. The placeholder is only for a
      // comparison that produced no diff image at all (e.g. the padded images
      // matched because only fully transparent rows were added).
      if (
        retryScreenshot.comparisonResult !== null &&
        typeof retryScreenshot.comparisonResult === "object" &&
        "differentSizes" in retryScreenshot.comparisonResult &&
        retryScreenshot.comparisonResult.differentSizes
      ) {
        if (!retryScreenshot.pixelRatio) {
          this.logger.warn(
            `Screenshot has different sizes than reference image`,
          );
        }

        if (!diffImagePath) {
          const diffFilename = this.toBrowserFilename(
            options.diffImageFilename || filename,
          );
          diffImagePath = this.filesystem.getDiffFilePath(diffFilename);
          const diffBuffer = await createDiffSizePngImage(200, 200);

          await this.filesystem.writeDiffFile(diffFilename, diffBuffer);

          this.logger.debug(`Diff Size image saved: ${diffImagePath}`);
        }
      }

      return {
        screenshotPath: filepath,
        comparisonResult: retryScreenshot.comparisonResult,
        diffImagePath,
        ...(retryScreenshot.pixelRatio
          ? { pixelRatio: retryScreenshot.pixelRatio }
          : {}),
      };
    } catch (error) {
      this.logger.error(
        `Error taking screenshot with comparison of ${page.url()}:`,
        (error as Error).message,
      );
      throw error;
    }
  }

  async retryScreenshot(
    page: Page,
    referenceImage: string | Buffer,
    options: ScreenshotSettings,
    diffOverride?: DiffOptions,
  ) {
    const diffConfig = this.mergeDiffOptions(diffOverride);

    // A baseline captured at another pixel ratio differs in size everywhere,
    // so retrying cannot help: compare once (for the diff image) and say why.
    const pixelRatio = {
      expected: await readPixelRatio(referenceImage),
      actual: this.pixelRatioFor(options),
    };
    const ratioMismatch = pixelRatio.expected !== pixelRatio.actual;
    if (ratioMismatch) {
      this.logger.error(
        describePixelRatioMismatch(pixelRatio.expected, pixelRatio.actual),
      );
    }
    const attempts = ratioMismatch ? 1 : this.retries + 1;

    for (let i = 0; i < attempts; i++) {
      try {
        const screenshotBuffer = await this.takeScreenshotBuffer(page, {
          ...options,
          delay: this.getIncBackoffDelay(i, options.delay || 0),
        });

        if (!screenshotBuffer) {
          throw new Error("Screenshot buffer is undefined");
        }

        const comparisonResult =
          diffConfig.type === "gmsd"
            ? await compareImagesGMSD(
                referenceImage,
                screenshotBuffer,
                true,
                diffConfig as DiffConfigGMSD,
              )
            : await compareImages(
                referenceImage,
                screenshotBuffer,
                true,
                diffConfig as DiffConfig,
              );

        // last retry
        if (i === attempts - 1 && !comparisonResult.passed) {
          if (!ratioMismatch) {
            this.logger.error(
              `Failed to match screenshot after ${attempts} attempt(s)`,
            );
            const elsewhere = describeEnvironmentMismatch(
              await readEnvironment(referenceImage),
              this.environment ?? undefined,
            );
            if (elsewhere) this.logger.warn(elsewhere);
          }
          return {
            screenshotPath: screenshotBuffer,
            comparisonResult,
            passed: false,
            ...(ratioMismatch ? { pixelRatio } : {}),
          };
        }

        if (comparisonResult.passed) {
          return {
            screenshotPath: screenshotBuffer,
            comparisonResult,
            passed: true,
          };
        } else {
          const summary =
            "numDiffPixels" in comparisonResult
              ? `${comparisonResult.differentSizes ? "different image sizes, " : ""}${comparisonResult.numDiffPixels} pixels different (${comparisonResult.percentDifference.toFixed(2)}%)`
              : `gmsd score ${comparisonResult.gmsd.toFixed(4)}`;

          this.logger.warn(
            `Comparison did not match. Retrying in ${this.getIncBackoffDelay(i + 1, options.delay || 0)}ms... \nComparison result: ${summary}`,
          );
        }
      } catch (error) {
        this.logger.error(
          `Error taking screenshot on attempt ${i + 1} of ${attempts}:`,
          (error as Error).message,
        );
      }
    }

    return {
      screenshotPath: null,
      comparisonResult: null,
      passed: false,
    };
  }

  /**
   * What this browser saves the screenshot a plugin calls `filename` as.
   *
   * Applied wherever a file is written, not once at the top, because a plugin
   * can enter at any of those points. Naming a file twice changes nothing.
   */
  private toBrowserFilename(filename: string): string {
    const name = filename.replace(/\.png$/i, "");
    if (!this.filenameSuffix || name.endsWith(this.filenameSuffix)) {
      return filename;
    }
    return `${name}${this.filenameSuffix}${filename.slice(name.length)}`;
  }

  /**
   * Resolve the filename a variant is written under.
   *
   * An explicit `variant.filename` wins, but it is sanitized first: for
   * `@cappa/plugin-storybook` it arrives from the browser as a story parameter,
   * so it is story-author input and could otherwise carry `../` or an absolute
   * path into the write sink. A name left empty by sanitization falls back to
   * the derived one.
   */
  getVariantFilename(filename: string, variant: ScreenshotVariant): string {
    if (variant.filename) {
      const safeFilename = sanitizeScreenshotFilename(variant.filename);

      if (safeFilename !== variant.filename) {
        this.logger.warn(
          `Variant filename "${variant.filename}" is not a valid screenshot path, using "${safeFilename || "the derived name"}" instead`,
        );
      }

      if (safeFilename) {
        return safeFilename;
      }
    }

    const parsed = path.parse(filename);
    const sanitizedId = variant.id
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    const suffix = sanitizedId || "variant";
    const ext = parsed.ext || ".png";
    const variantName = `${parsed.name}--${suffix}${ext}`;

    return parsed.dir ? path.join(parsed.dir, variantName) : variantName;
  }

  /**
   * Fail when two of a capture's screenshots would be saved as the same file,
   * where the last one would silently win. Case is ignored, as macOS and
   * Windows do. Skipped variants write nothing, so they cannot clash.
   */
  private assertDistinctFilenames(
    filename: string,
    variants: readonly ScreenshotVariant[],
  ) {
    const seen = new Map([
      [this.toBrowserFilename(filename).toLowerCase(), "The screenshot itself"],
    ]);

    for (const variant of variants) {
      if (variant.options?.skip) continue;
      const variantFilename = this.toBrowserFilename(
        this.getVariantFilename(filename, variant),
      );
      const other = seen.get(variantFilename.toLowerCase());
      if (other) {
        throw new Error(
          `${other} and "${variant.id}" would both be saved as ${variantFilename}. Give each variant its own \`id\` or \`filename\`.`,
        );
      }
      seen.set(variantFilename.toLowerCase(), `"${variant.id}"`);
    }
  }

  /**
   * Captures a single screenshot with the given options
   */
  private async captureSingleScreenshot(
    page: Page,
    pluginFilename: string,
    options: ScreenshotSettings,
    extras: {
      saveDiffImage?: boolean;
      diffImageFilename?: string;
      diff?: DiffOptions;
      captureStart?: number;
    } = {},
  ): Promise<ScreenshotCaptureDetails> {
    const filename = this.toBrowserFilename(pluginFilename);
    const result: ScreenshotCaptureDetails = { filename };

    if (options.skip) {
      result.skipped = true;
      return result;
    }

    const start = extras.captureStart ?? performance.now();
    const saveDiff = extras.saveDiffImage ?? false;
    const diffFilename = this.toBrowserFilename(
      extras.diffImageFilename ?? filename,
    );
    const diffOverride = extras.diff;

    // This capture decides the screenshot's diff afresh: whatever the last run
    // left in `diff/` describes an image that is about to be replaced.
    await this.filesystem.removeDiffFiles(diffFilename);

    if (!(await this.filesystem.hasExpectedFile(filename))) {
      this.logger.debug(
        `Expected image not found for ${filename}, taking screenshot`,
      );

      result.filepath = await this.takeScreenshot(page, filename, options);
    } else {
      const { screenshotPath, comparisonResult, diffImagePath } =
        await this.takeScreenshotWithComparison(
          page,
          filename,
          this.filesystem.getExpectedFilePath(filename),
          {
            ...options,
            saveDiffImage: saveDiff,
            diffImageFilename: diffFilename,
          },
          diffOverride,
        );

      result.filepath = screenshotPath;
      result.comparisonResult = comparisonResult;
      result.diffImagePath = diffImagePath;
    }

    const duration = Math.round(performance.now() - start);
    this.logger.debug(`${filename} captured in ${duration}ms`);

    // Reported after the capture, so a task that threw on the way here does not
    // claim a file it never wrote. A failing sink is the observer's problem and
    // must not fail the capture.
    try {
      this.captureSink?.(page, filename, result);
    } catch {
      // ignored
    }

    return result;
  }

  async capture(
    page: Page,
    filename: string,
    options: ScreenshotOptions,
    extras: ScreenshotCaptureExtras = {},
  ): Promise<ScreenshotCaptureResult> {
    if (!this.browser) {
      throw new Error("Browser not initialized");
    }

    const { variants = [], ...baseOptions } = options;
    const baseResult: ScreenshotCaptureDetails = { filename };
    const variantResults: ScreenshotVariantCaptureDetails[] = [];

    const baseSaveDiff = extras.saveDiffImage ?? false;
    const baseDiffFilename = extras.diffImageFilename ?? filename;
    const baseDiffOverride = extras.diff;

    if (baseOptions.skip) {
      return {
        base: { ...baseResult, skipped: true },
        variants: variants.map((variant) => ({
          id: variant.id,
          label: variant.label,
          filename: this.getVariantFilename(filename, variant),
          skipped: true,
        })),
      };
    }

    this.assertDistinctFilenames(filename, variants);

    // Capture base screenshot
    const baseCaptureResult = await this.captureSingleScreenshot(
      page,
      filename,
      baseOptions,
      {
        saveDiffImage: baseSaveDiff,
        diffImageFilename: baseDiffFilename,
        diff: baseDiffOverride,
        captureStart: extras.captureStart,
      },
    );

    baseResult.filename = baseCaptureResult.filename;
    baseResult.filepath = baseCaptureResult.filepath;
    baseResult.comparisonResult = baseCaptureResult.comparisonResult;
    baseResult.diffImagePath = baseCaptureResult.diffImagePath;
    baseResult.skipped = baseCaptureResult.skipped;

    for (const variant of variants) {
      const variantFilename = this.getVariantFilename(filename, variant);
      const variantOptions: ScreenshotSettings = {
        ...baseOptions,
        ...variant.options,
      };

      const variantResult: ScreenshotVariantCaptureDetails = {
        id: variant.id,
        label: variant.label,
        filename: variantFilename,
      };

      if (variantOptions.skip) {
        variantResult.skipped = true;
        variantResults.push(variantResult);
        continue;
      }

      const variantExtra = extras.variants?.[variant.id];
      const variantSaveDiff = variantExtra?.saveDiffImage ?? baseSaveDiff;
      const variantDiffFilename =
        variantExtra?.diffImageFilename ?? variantFilename;
      const variantDiffOverride = variantExtra?.diff ?? baseDiffOverride;

      const variantCaptureResult = await this.captureSingleScreenshot(
        page,
        variantFilename,
        variantOptions,
        {
          saveDiffImage: variantSaveDiff,
          diffImageFilename: variantDiffFilename,
          diff: variantDiffOverride,
        },
      );

      variantResult.filename = variantCaptureResult.filename;
      variantResult.filepath = variantCaptureResult.filepath;
      variantResult.comparisonResult = variantCaptureResult.comparisonResult;
      variantResult.diffImagePath = variantCaptureResult.diffImagePath;
      variantResult.skipped = variantCaptureResult.skipped;

      variantResults.push(variantResult);
    }

    return {
      base: baseResult,
      variants: variantResults,
    };
  }

  /**
   * Applies SVG and UI optimizations for screenshots
   */
  private async applyScreenshotOptimizations(page: Page) {
    await page.addStyleTag({
      content: `
        *, *::before, *::after {
          -moz-animation: none !important;
          -moz-transition: none !important;
          transition: none !important; 
          animation: none !important;
        }
        *, input, textarea { caret-color: transparent !important }
        *:focus { outline: none !important }
        *:focus-visible { outline: none !important }
        *:focus-within { outline: none !important }
        * { text-rendering: optimizeLegibility !important }
        ::-webkit-scrollbar { display: none !important }
        html { scroll-behavior: auto !important }
        svg, svg * {
          shape-rendering: crispEdges !important;
          text-rendering: geometricPrecision !important;
          vector-effect: non-scaling-stroke !important;
        }
        img { image-rendering: crisp-edges !important }
      `,
    });
  }

  /**
   * Captures screenshots for multiple variants, each with their own URL
   */
  async captureWithVariants(
    page: Page,
    baseFilename: string,
    baseUrl: string,
    baseOptions: ScreenshotSettings,
    variants: ScreenshotVariantWithUrl[],
    extras: ScreenshotCaptureExtras = {},
  ): Promise<ScreenshotCaptureResult> {
    if (!this.browser) {
      throw new Error("Browser not initialized");
    }

    if (!baseOptions.skip) {
      this.assertDistinctFilenames(baseFilename, variants);
    }

    const baseResult: ScreenshotCaptureDetails = { filename: baseFilename };
    const variantResults: ScreenshotVariantCaptureDetails[] = [];

    const baseSaveDiff = extras.saveDiffImage ?? false;
    const baseDiffFilename = extras.diffImageFilename ?? baseFilename;
    const baseDiffOverride = extras.diff;

    // Every page loads and settles at the viewport it is captured at: resized
    // only for the shot, a component that reads the width on mount would show
    // the wrong layout, and whatever the resize triggers would go unwaited.
    const baseCaptureResult = await this.withViewport(
      page,
      baseOptions.viewport,
      async () => {
        const baseStart = performance.now();
        if (!extras.skipBaseNavigation) {
          getLogger().debug(`Going to base URL: ${baseUrl}`);
          await page.goto(baseUrl, { timeout: this.connectionTimeout });
          await this.applyScreenshotOptimizations(page);
          await extras.waitForStability?.(page);
        }

        return this.captureSingleScreenshot(page, baseFilename, baseOptions, {
          saveDiffImage: baseSaveDiff,
          diffImageFilename: baseDiffFilename,
          diff: baseDiffOverride,
          captureStart: extras.captureStart ?? baseStart,
        });
      },
    );

    baseResult.filename = baseCaptureResult.filename;
    baseResult.filepath = baseCaptureResult.filepath;
    baseResult.comparisonResult = baseCaptureResult.comparisonResult;
    baseResult.diffImagePath = baseCaptureResult.diffImagePath;
    baseResult.skipped = baseCaptureResult.skipped;

    // Capture variant screenshots
    for (const variant of variants) {
      const variantFilename = this.getVariantFilename(baseFilename, variant);
      const variantOptions: ScreenshotSettings = {
        ...baseOptions,
        ...variant.options,
      };

      const variantResult: ScreenshotVariantCaptureDetails = {
        id: variant.id,
        label: variant.label,
        filename: variantFilename,
      };

      if (variantOptions.skip) {
        variantResult.skipped = true;
        variantResults.push(variantResult);
        continue;
      }

      const variantExtra = extras.variants?.[variant.id];
      const waitForStability =
        variantExtra?.waitForStability ?? extras.waitForStability;
      const variantSaveDiff = variantExtra?.saveDiffImage ?? baseSaveDiff;
      const variantDiffFilename =
        variantExtra?.diffImageFilename ?? variantFilename;
      const variantDiffOverride = variantExtra?.diff ?? baseDiffOverride;

      const variantCaptureResult = await this.withViewport(
        page,
        variantOptions.viewport,
        async () => {
          // Navigate to variant URL and apply optimizations
          const variantStart = performance.now();
          getLogger().debug(`Going to variant URL: ${variant.url}`);
          await page.goto(variant.url, { timeout: this.connectionTimeout });
          await this.applyScreenshotOptimizations(page);
          await waitForStability?.(page);

          return this.captureSingleScreenshot(
            page,
            variantFilename,
            variantOptions,
            {
              saveDiffImage: variantSaveDiff,
              diffImageFilename: variantDiffFilename,
              diff: variantDiffOverride,
              captureStart: variantStart,
            },
          );
        },
      );

      variantResult.filename = variantCaptureResult.filename;
      variantResult.filepath = variantCaptureResult.filepath;
      variantResult.comparisonResult = variantCaptureResult.comparisonResult;
      variantResult.diffImagePath = variantCaptureResult.diffImagePath;
      variantResult.skipped = variantCaptureResult.skipped;

      variantResults.push(variantResult);
    }

    return {
      base: baseResult,
      variants: variantResults,
    };
  }

  /**
   * How long to wait before attempt `i`: the configured `delay`, plus an
   * exponential backoff from the second attempt on.
   */
  getIncBackoffDelay(i: number, delay: number): number {
    return (i > 0 ? 500 * 2 ** (i - 1) : 0) + (delay || 0);
  }

  /**
   * Get a page from the pool by index
   */
  getPageFromPool(index: number): Page {
    if (index < 0) {
      throw new Error(`Page index ${index} must be non-negative`);
    }

    if (index >= this.pages.length) {
      throw new Error(
        `Page index ${index} exceeds pool size ${this.pages.length}`,
      );
    }

    if (!this.pages[index]) {
      throw new Error(`Page index ${index} is undefined`);
    }

    return this.pages[index];
  }
}

export default ScreenshotTool;
