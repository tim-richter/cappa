import { existsSync, statSync } from "node:fs";
import path from "node:path";
import type {
  BrowserContextOptions,
  ConnectOptions,
  LaunchOptions,
} from "playwright-core";

/**
 * Options for the `playwright()` browser provider.
 *
 * Same names and semantics as `@vitest/browser-playwright`, so a
 * `connectOptions` block can be copied between a Vitest browser-mode config
 * and `cappa.config.ts`.
 */
export type PlaywrightProviderOptions = {
  /** Passed to `browserType.launch()`. `headless` is ignored — use `browser.headless`. */
  launchOptions?: Omit<LaunchOptions, "headless">;
  /**
   * Launch Chromium with `RENDER_HARDENING_ARGS`, which make text and
   * gradients render the same whatever the machine's font settings and CPU. A
   * switch also set in `launchOptions.args` keeps your value. No effect on
   * Firefox and WebKit, or with `cdpOptions`, where cappa does not launch the
   * browser.
   * @default true
   */
  hardenRendering?: boolean;
  /**
   * Passed to `browserType.connect()`. Only used when `wsEndpoint` is set;
   * otherwise cappa launches locally. `launchOptions` and `headless` are
   * forwarded via the `x-playwright-launch-options` header. Since Playwright
   * 1.60, `playwright run-server` only honours `launchOptions.args` from it
   * when started with `--unsafe`.
   */
  connectOptions?: ConnectOptions & { wsEndpoint?: string };
  /** Connect to an existing Chromium over CDP instead of launching a browser. */
  cdpOptions?: { endpointURL: string; timeout?: number };
  /**
   * Passed to `browser.newContext()`, merged over cappa's defaults
   * (`reducedMotion: "reduce"`, `deviceScaleFactor: 2`). `viewport` is
   * omitted — use `screenshot.viewport`. A custom `userAgent` keeps cappa's
   * `CappaStorybook` suffix, which `isCappa()` depends on.
   */
  contextOptions?: Omit<BrowserContextOptions, "viewport">;
  /** `context.setDefaultTimeout()` for plugin actions. Default: none. */
  actionTimeout?: number;
  /**
   * Run the browser in the official Playwright container image matching the
   * installed `playwright-core` version, started (or reused) by cappa through
   * a container CLI. `true` uses every default. Ignored while
   * `connectOptions.wsEndpoint` is set, so an env var can still point
   * elsewhere. Defaults `connectOptions.exposeNetwork` to `"<loopback>"`.
   */
  container?: boolean | ContainerOptions;
};

/** `PlaywrightProviderOptions.container` as an object. */
export type ContainerOptions = {
  /**
   * Container CLI: anything with docker's `run`/`inspect`/`port`/`pull`/
   * `logs`/`rm` subcommands — `docker`, `podman`, `nerdctl`.
   * @default process.env.CAPPA_CONTAINER_CLI ?? "docker"
   */
  cli?: string;
  /**
   * Image to run; `{version}` is replaced with the `playwright-core` version.
   * A custom image (extra fonts, say) should be built `FROM` the official one
   * for the same version — or let cappa build it with `build`. Not allowed
   * together with `build`.
   * @default "mcr.microsoft.com/playwright:v{version}-noble"
   */
  image?: string;
  /**
   * Build the image from a Dockerfile instead of pulling one. A string is the
   * Dockerfile path. Paths resolve against the cwd; `context` defaults to the
   * Dockerfile's directory.
   *
   * Cappa passes the installed `playwright-core` version as the
   * `PLAYWRIGHT_VERSION` build arg (so it is reserved in `args`), tags the
   * result `cappa-browser:v<version>-<hash>` and rebuilds only when the
   * version, the Dockerfile's contents, `context`, `target` or `args` change.
   * `cappa browser build` forces a rebuild, for edits cappa cannot see (files
   * the Dockerfile `COPY`s).
   *
   * The image must provide `node` on `PATH`, a `pwuser` user, and browsers for
   * `PLAYWRIGHT_VERSION` that `pwuser` can find (e.g. via
   * `PLAYWRIGHT_BROWSERS_PATH`). Not allowed together with `image`.
   */
  build?: string | ContainerBuildOptions;
  /** Extra arguments for `<cli> run`, placed before the image. */
  runArgs?: string[];
  /**
   * Leave the container running after cappa exits, so the next run connects
   * instantly. `cappa browser down` removes it.
   * @default true
   */
  keepAlive?: boolean;
  /**
   * How long to wait for the server to come up, in ms. Counted from once the
   * image exists, so a first pull or build does not use it up.
   * @default 300_000
   */
  readyTimeout?: number;
};

/** `ContainerOptions.build` as an object. */
export type ContainerBuildOptions = {
  /** Path to the Dockerfile. */
  dockerfile: string;
  /** Build context. @default the Dockerfile's directory */
  context?: string;
  /** Stage to build, for a multi-stage Dockerfile. */
  target?: string;
  /** Extra build args. `PLAYWRIGHT_VERSION` is reserved — cappa sets it. */
  args?: Record<string, string>;
};

/** `ContainerBuildOptions` with absolute paths and defaults filled in. */
export type ResolvedContainerBuild = {
  dockerfile: string;
  context: string;
  target: string | null;
  args: Record<string, string>;
};

/** `ContainerOptions` with every default filled in. */
export type ResolvedContainerOptions = Required<
  Omit<ContainerOptions, "build">
> & {
  /** `null` unless the image is built from a Dockerfile. */
  build: ResolvedContainerBuild | null;
};

/**
 * Chromium switches that take the machine out of the render. Playwright
 * already sets `--force-color-profile=srgb` and `--hide-scrollbars`; these are
 * the ones it leaves to the host:
 *
 * - `--disable-lcd-text`: greyscale text edges instead of subpixel colour
 *   fringes, which depend on the host's font settings.
 * - `--font-render-hinting=none`: no snapping of glyphs to the pixel grid.
 * - `--disable-skia-runtime-opts`: one rasteriser code path, not one picked by
 *   CPU features.
 */
export const RENDER_HARDENING_ARGS: readonly string[] = [
  "--disable-lcd-text",
  "--font-render-hinting=none",
  "--disable-skia-runtime-opts",
];

const switchName = (arg: string) => arg.split("=", 1)[0];

/** What to launch the browser with: `launchOptions` plus the hardening args. */
export function resolveLaunchOptions(
  config: ResolvedBrowserConfig,
): LaunchOptions {
  const { launchOptions, hardenRendering = true } = config.provider.options;
  const launch = { ...launchOptions, headless: config.headless };
  if (!hardenRendering || config.instances[0].browser !== "chromium") {
    return launch;
  }

  const own = launchOptions?.args ?? [];
  const configured = new Set(own.map(switchName));
  return {
    ...launch,
    args: [
      ...RENDER_HARDENING_ARGS.filter(
        (arg) => !configured.has(switchName(arg)),
      ),
      ...own,
    ],
  };
}

/** Build arg cappa sets to the installed `playwright-core` version. */
export const PLAYWRIGHT_VERSION_BUILD_ARG = "PLAYWRIGHT_VERSION";

export const DEFAULT_CONTAINER_IMAGE =
  "mcr.microsoft.com/playwright:v{version}-noble";

/**
 * Validate `container` and fill in its defaults, or `null` when it is off.
 * `build` paths resolve against `cwd`.
 */
export function resolveContainerOptions(
  container: PlaywrightProviderOptions["container"],
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): ResolvedContainerOptions | null {
  if (container === undefined || container === false) return null;
  const invalid = (detail: string) =>
    new Error(`Invalid browser config: playwright({ container }) ${detail}.`);

  if (container !== true && (typeof container !== "object" || !container)) {
    throw invalid("must be a boolean or an object");
  }
  const options = container === true ? {} : container;

  const cli = options.cli ?? env.CAPPA_CONTAINER_CLI ?? "docker";
  if (typeof cli !== "string" || cli.trim() === "") {
    throw invalid("cli must be a non-empty string");
  }
  if (options.build !== undefined && options.image !== undefined) {
    throw invalid(
      "cannot set both image and build — build the image from a Dockerfile, or run a ready-made one",
    );
  }
  const build =
    options.build === undefined
      ? null
      : resolveContainerBuild(options.build, cwd, invalid);
  const image = options.image ?? DEFAULT_CONTAINER_IMAGE;
  if (typeof image !== "string" || image.trim() === "") {
    throw invalid("image must be a non-empty string");
  }
  const runArgs = options.runArgs ?? [];
  if (!Array.isArray(runArgs) || runArgs.some((a) => typeof a !== "string")) {
    throw invalid("runArgs must be an array of strings");
  }
  const keepAlive = options.keepAlive ?? true;
  if (typeof keepAlive !== "boolean") {
    throw invalid("keepAlive must be a boolean");
  }
  const readyTimeout = options.readyTimeout ?? 300_000;
  if (
    typeof readyTimeout !== "number" ||
    !Number.isFinite(readyTimeout) ||
    readyTimeout <= 0
  ) {
    throw invalid("readyTimeout must be a positive number");
  }

  return { cli: cli.trim(), image, build, runArgs, keepAlive, readyTimeout };
}

function resolveContainerBuild(
  build: unknown,
  cwd: string,
  invalid: (detail: string) => Error,
): ResolvedContainerBuild {
  const options = (
    typeof build === "string" ? { dockerfile: build } : build
  ) as Partial<ContainerBuildOptions> | null;
  if (typeof options !== "object" || !options) {
    throw invalid("build must be a Dockerfile path or an object");
  }

  const { dockerfile, context, args = {} } = options;
  // `null` is the resolved form of "unset", so resolving stays idempotent.
  const target = options.target ?? undefined;
  if (typeof dockerfile !== "string" || dockerfile.trim() === "") {
    throw invalid("build.dockerfile must be a non-empty string");
  }
  if (
    context !== undefined &&
    (typeof context !== "string" || context.trim() === "")
  ) {
    throw invalid("build.context must be a non-empty string");
  }
  if (
    target !== undefined &&
    (typeof target !== "string" || target.trim() === "")
  ) {
    throw invalid("build.target must be a non-empty string");
  }
  if (
    typeof args !== "object" ||
    !args ||
    Array.isArray(args) ||
    Object.values(args).some((value) => typeof value !== "string")
  ) {
    throw invalid("build.args must be an object of strings");
  }
  if (Object.hasOwn(args, PLAYWRIGHT_VERSION_BUILD_ARG)) {
    throw invalid(
      `build.args.${PLAYWRIGHT_VERSION_BUILD_ARG} is reserved — cappa sets it to the installed playwright-core version`,
    );
  }

  const dockerfilePath = path.resolve(cwd, dockerfile);
  if (!existsSync(dockerfilePath) || !statSync(dockerfilePath).isFile()) {
    throw invalid(`build.dockerfile ${dockerfilePath} does not exist`);
  }

  return {
    dockerfile: dockerfilePath,
    context:
      context === undefined
        ? path.dirname(dockerfilePath)
        : path.resolve(cwd, context),
    target: target ?? null,
    args: { ...args },
  };
}

export type BrowserProvider = {
  name: "playwright";
  options: PlaywrightProviderOptions;
};

export type BrowserName = "chromium" | "firefox" | "webkit";

export type BrowserInstance = {
  browser: BrowserName;
  /**
   * Replaces `browser.provider` for this browser, for options that only fit
   * one of them, such as `launchOptions.args`.
   */
  provider?: BrowserProvider;
};

/** `UserConfig.browser`. */
export type BrowserConfig = {
  /** @default playwright() */
  provider?: BrowserProvider;
  /** @default true */
  headless?: boolean;
  /**
   * The browsers to capture with. The first one names its screenshots as if it
   * were the only one; the others add their own name, `button@firefox.png`.
   * @default [{ browser: "chromium" }]
   */
  instances?: BrowserInstance[];
};

/** `BrowserConfig` with every default filled in. */
export type ResolvedBrowserConfig = {
  provider: BrowserProvider;
  headless: boolean;
  instances: [BrowserInstance, ...BrowserInstance[]];
};

/**
 * The Playwright browser provider.
 *
 * @example
 * browser: {
 *   provider: playwright({
 *     connectOptions: { wsEndpoint: process.env.CAPPA_BROWSER_WS },
 *   }),
 * }
 */
export const playwright = (
  options: PlaywrightProviderOptions = {},
): BrowserProvider => ({ name: "playwright", options });

const BROWSER_NAMES: readonly BrowserName[] = ["chromium", "firefox", "webkit"];

/**
 * Fill in `browser` defaults and reject what cannot work.
 *
 * Idempotent, so it is safe to run on an already-resolved config.
 */
export function resolveBrowserConfig(
  config: BrowserConfig | undefined = {},
): ResolvedBrowserConfig {
  const provider = resolveProvider(config.provider ?? playwright());

  const [first, ...rest] = Array.isArray(config.instances ?? [])
    ? (config.instances ?? [{ browser: "chromium" }])
    : [];
  if (!first) {
    throw new Error(
      "Invalid browser config: browser.instances must be an array with at least one entry.",
    );
  }

  const seen = new Set<BrowserName>();
  const resolveInstance = (instance: BrowserInstance): BrowserInstance => {
    const { browser } = instance;
    if (!BROWSER_NAMES.includes(browser)) {
      throw new Error(
        `Invalid browser config: unsupported browser "${String(browser)}". Use one of ${BROWSER_NAMES.join(", ")}.`,
      );
    }
    // Their screenshots would have the same names.
    if (seen.has(browser)) {
      throw new Error(
        `Invalid browser config: browser.instances lists "${browser}" more than once.`,
      );
    }
    seen.add(browser);

    const own = instance.provider && resolveProvider(instance.provider);
    validateProviderOptions((own ?? provider).options, browser);
    return own ? { browser, provider: own } : { browser };
  };

  return {
    provider,
    headless: config.headless ?? true,
    instances: [resolveInstance(first), ...rest.map(resolveInstance)],
  };
}

/** One browser of a run: what to start, and what its screenshots are called. */
export type BrowserRun = {
  /** With this browser as the only instance, and its own provider if set. */
  browser: ResolvedBrowserConfig;
  /**
   * Goes at the end of every screenshot name. Empty for the first browser, so
   * its baselines keep their names when another one is added.
   */
  filenameSuffix: string;
};

/** Split a config into one per browser. */
export function toBrowserRuns(
  config: ResolvedBrowserConfig,
): [BrowserRun, ...BrowserRun[]] {
  const toRun = (instance: BrowserInstance, index: number): BrowserRun => ({
    browser: {
      provider: instance.provider ?? config.provider,
      headless: config.headless,
      instances: [{ browser: instance.browser }],
    },
    filenameSuffix: index === 0 ? "" : `@${instance.browser}`,
  });
  const [first, ...rest] = config.instances;
  return [
    toRun(first, 0),
    ...rest.map((instance, index) => toRun(instance, index + 1)),
  ];
}

function resolveProvider(provider: BrowserProvider): BrowserProvider {
  if (provider.name !== "playwright") {
    throw new Error(
      `Invalid browser config: unknown provider "${String(provider.name)}". Use playwright() from "@cappa/core/playwright".`,
    );
  }
  return { name: "playwright", options: provider.options ?? {} };
}

function validateProviderOptions(
  options: PlaywrightProviderOptions,
  browser: BrowserName,
): void {
  if (
    options.hardenRendering !== undefined &&
    typeof options.hardenRendering !== "boolean"
  ) {
    throw new Error(
      "Invalid browser config: hardenRendering must be a boolean.",
    );
  }
  const container = resolveContainerOptions(options.container, {});

  if (options.cdpOptions !== undefined) {
    if (browser !== "chromium" || options.connectOptions || container) {
      throw new Error(
        "Invalid browser config: cdpOptions requires Chromium and cannot be combined with connectOptions or container.",
      );
    }
    const value = options.cdpOptions?.endpointURL;
    const endpoint =
      typeof value === "string" && URL.canParse(value) ? new URL(value) : null;
    if (
      !endpoint ||
      !["http:", "https:", "ws:", "wss:"].includes(endpoint.protocol) ||
      endpoint.hash
    ) {
      throw new Error(
        "Invalid browser config: cdpOptions.endpointURL must be an HTTP(S) or WebSocket URL without a fragment.",
      );
    }
  }
}
