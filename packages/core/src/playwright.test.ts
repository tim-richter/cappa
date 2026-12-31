import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  DEFAULT_CONTAINER_IMAGE,
  playwright,
  RENDER_HARDENING_ARGS,
  resolveBrowserConfig,
  resolveContainerOptions,
  resolveLaunchOptions,
  toBrowserRuns,
} from "./playwright";

describe("playwright()", () => {
  it("wraps its options in a provider", () => {
    const options = { actionTimeout: 5_000 };

    expect(playwright(options)).toEqual({ name: "playwright", options });
  });

  it("defaults to no options", () => {
    expect(playwright()).toEqual({ name: "playwright", options: {} });
  });
});

describe("resolveBrowserConfig", () => {
  it("fills every default for a missing block", () => {
    expect(resolveBrowserConfig(undefined)).toEqual({
      provider: { name: "playwright", options: {} },
      headless: true,
      instances: [{ browser: "chromium" }],
    });
  });

  it("keeps what was configured", () => {
    const provider = playwright({
      connectOptions: { wsEndpoint: "ws://localhost:3000/" },
    });

    expect(
      resolveBrowserConfig({
        provider,
        headless: false,
        instances: [{ browser: "webkit" }],
      }),
    ).toEqual({
      provider,
      headless: false,
      instances: [{ browser: "webkit" }],
    });
  });

  it("is idempotent", () => {
    const once = resolveBrowserConfig({ headless: false });

    expect(resolveBrowserConfig(once)).toEqual(once);
  });

  it("keeps several browsers in order, each with its own provider if set", () => {
    const own = playwright({ actionTimeout: 1 });
    const config = resolveBrowserConfig({
      instances: [
        { browser: "chromium" },
        { browser: "firefox", provider: own },
      ],
    });

    expect(config.instances).toEqual([
      { browser: "chromium" },
      { browser: "firefox", provider: own },
    ]);
    expect(resolveBrowserConfig(config)).toEqual(config);
  });

  it("rejects the same browser twice", () => {
    expect(() =>
      resolveBrowserConfig({
        instances: [{ browser: "firefox" }, { browser: "firefox" }],
      }),
    ).toThrow(/lists "firefox" more than once/);
  });

  it("checks the options against the browser they are used for", () => {
    const cdp = playwright({
      cdpOptions: { endpointURL: "http://localhost:9222" },
    });
    expect(() =>
      resolveBrowserConfig({
        provider: cdp,
        instances: [{ browser: "chromium" }, { browser: "firefox" }],
      }),
    ).toThrow(/cdpOptions requires Chromium/);
    expect(() =>
      resolveBrowserConfig({
        instances: [
          { browser: "chromium", provider: cdp },
          { browser: "firefox" },
        ],
      }),
    ).not.toThrow();
  });

  it.each([[[]], ["chromium"]])("rejects %j as instances", (instances) => {
    expect(() =>
      resolveBrowserConfig({ instances: instances as never }),
    ).toThrow(/an array with at least one entry/);
  });

  it("rejects an unknown browser", () => {
    expect(() =>
      resolveBrowserConfig({ instances: [{ browser: "edge" as never }] }),
    ).toThrow(/unsupported browser "edge"/);
  });

  it("rejects an unknown provider", () => {
    expect(() =>
      resolveBrowserConfig({
        provider: { name: "webdriverio", options: {} } as never,
      }),
    ).toThrow(/unknown provider "webdriverio"/);
  });

  it.each([
    {
      provider: playwright({
        cdpOptions: { endpointURL: "file:///tmp/debug" },
      }),
    },
    {
      provider: playwright({
        cdpOptions: { endpointURL: "ws://localhost:9222/debug" },
        connectOptions: { wsEndpoint: "ws://localhost:3000/" },
      }),
    },
    {
      provider: playwright({
        cdpOptions: { endpointURL: "ws://localhost:9222/debug" },
        container: true,
      }),
    },
    {
      provider: playwright({
        cdpOptions: { endpointURL: "ws://localhost:9222/debug" },
      }),
      instances: [{ browser: "firefox" }] as [{ browser: "firefox" }],
    },
  ])("rejects unsupported CDP configurations", (config) => {
    expect(() => resolveBrowserConfig(config)).toThrow(/cdpOptions/);
  });
});

describe("resolveContainerOptions", () => {
  it("is off when unset or false", () => {
    expect(resolveContainerOptions(undefined)).toBeNull();
    expect(resolveContainerOptions(false)).toBeNull();
  });

  it("fills every default for true", () => {
    expect(resolveContainerOptions(true, {})).toEqual({
      cli: "docker",
      image: DEFAULT_CONTAINER_IMAGE,
      build: null,
      runArgs: [],
      keepAlive: true,
      readyTimeout: 300_000,
    });
  });

  it("takes the CLI from CAPPA_CONTAINER_CLI, below the config", () => {
    expect(
      resolveContainerOptions(true, { CAPPA_CONTAINER_CLI: "podman" })?.cli,
    ).toBe("podman");
    expect(
      resolveContainerOptions(
        { cli: "nerdctl" },
        { CAPPA_CONTAINER_CLI: "podman" },
      )?.cli,
    ).toBe("nerdctl");
  });

  it("keeps what was configured", () => {
    expect(
      resolveContainerOptions(
        {
          image: "corp/pw:{version}",
          runArgs: ["--userns=keep-id"],
          keepAlive: false,
          readyTimeout: 1_000,
        },
        {},
      ),
    ).toEqual({
      cli: "docker",
      image: "corp/pw:{version}",
      build: null,
      runArgs: ["--userns=keep-id"],
      keepAlive: false,
      readyTimeout: 1_000,
    });
  });

  it.each([
    ["a string", "docker", /boolean or an object/],
    ["an empty cli", { cli: " " }, /cli must be/],
    ["an empty image", { image: "" }, /image must be/],
    ["non-string runArgs", { runArgs: [1] }, /runArgs must be/],
    ["a non-boolean keepAlive", { keepAlive: "yes" }, /keepAlive must be/],
    ["a zero readyTimeout", { readyTimeout: 0 }, /readyTimeout must be/],
  ])("rejects %s", (_label, value, message) => {
    expect(() => resolveContainerOptions(value as never, {})).toThrow(message);
  });

  it("is validated by resolveBrowserConfig", () => {
    expect(() =>
      resolveBrowserConfig({
        provider: playwright({ container: { runArgs: "--x" as never } }),
      }),
    ).toThrow(/runArgs must be/);
  });
});

describe("resolveContainerOptions build", () => {
  const cwd = mkdtempSync(path.join(tmpdir(), "cappa-build-"));
  mkdirSync(path.join(cwd, "docker"));
  writeFileSync(path.join(cwd, "docker", "browser.Dockerfile"), "FROM x\n");
  afterAll(() => rmSync(cwd, { recursive: true, force: true }));

  const resolve = (build: unknown, extra: object = {}) =>
    resolveContainerOptions({ build, ...extra } as never, {}, cwd);

  it("expands the shorthand, resolving against cwd", () => {
    expect(resolve("./docker/browser.Dockerfile")?.build).toEqual({
      dockerfile: path.join(cwd, "docker", "browser.Dockerfile"),
      context: path.join(cwd, "docker"),
      target: null,
      args: {},
    });
  });

  it("keeps context, target and args", () => {
    expect(
      resolve({
        dockerfile: "docker/browser.Dockerfile",
        context: ".",
        target: "browser",
        args: { NODE_VERSION: "24" },
      })?.build,
    ).toEqual({
      dockerfile: path.join(cwd, "docker", "browser.Dockerfile"),
      context: cwd,
      target: "browser",
      args: { NODE_VERSION: "24" },
    });
  });

  it("is idempotent once paths are absolute", () => {
    const once = resolve("docker/browser.Dockerfile")?.build;
    expect(resolve(once)?.build).toEqual(once);
  });

  it("keeps the other options alongside build", () => {
    expect(
      resolve("docker/browser.Dockerfile", { runArgs: ["--x"] }),
    ).toMatchObject({ runArgs: ["--x"], keepAlive: true });
  });

  it("rejects build together with image", () => {
    expect(() =>
      resolve("docker/browser.Dockerfile", { image: "corp/pw" }),
    ).toThrow(/cannot set both image and build/);
  });

  it.each([
    ["a number", 1, /build must be a Dockerfile path or an object/],
    ["null", null, /build must be a Dockerfile path or an object/],
    ["an empty shorthand", " ", /build.dockerfile must be/],
    ["an empty dockerfile", { dockerfile: "" }, /build.dockerfile must be/],
    [
      "an empty context",
      { dockerfile: "docker/browser.Dockerfile", context: "" },
      /build.context must be/,
    ],
    [
      "a non-string target",
      { dockerfile: "docker/browser.Dockerfile", target: 1 },
      /build.target must be/,
    ],
    [
      "non-string args",
      { dockerfile: "docker/browser.Dockerfile", args: { A: 1 } },
      /build.args must be/,
    ],
    [
      "array args",
      { dockerfile: "docker/browser.Dockerfile", args: ["A=1"] },
      /build.args must be/,
    ],
    [
      "PLAYWRIGHT_VERSION in args",
      {
        dockerfile: "docker/browser.Dockerfile",
        args: { PLAYWRIGHT_VERSION: "1.0.0" },
      },
      /PLAYWRIGHT_VERSION is reserved/,
    ],
    [
      "a missing Dockerfile",
      "nope.Dockerfile",
      /nope\.Dockerfile does not exist/,
    ],
    ["a directory", "docker", /does not exist/],
  ])("rejects %s", (_label, value, message) => {
    expect(() => resolve(value)).toThrow(message);
  });
});

describe("resolveLaunchOptions", () => {
  const launchOptions = (
    options: Parameters<typeof playwright>[0],
    browser: "chromium" | "firefox" = "chromium",
  ) =>
    resolveLaunchOptions(
      resolveBrowserConfig({
        provider: playwright(options),
        instances: [{ browser }],
      }),
    );

  it("adds the hardening args before the configured ones", () => {
    expect(launchOptions({ launchOptions: { args: ["--mine"] } })).toEqual({
      headless: true,
      args: [...RENDER_HARDENING_ARGS, "--mine"],
    });
  });

  it("leaves a switch the config sets itself alone", () => {
    const { args } = launchOptions({
      launchOptions: { args: ["--font-render-hinting=full"] },
    });
    expect(args?.filter((a) => a.startsWith("--font-render-hinting"))).toEqual([
      "--font-render-hinting=full",
    ]);
  });

  it("adds nothing when turned off, or for another browser", () => {
    expect(launchOptions({ hardenRendering: false })).toEqual({
      headless: true,
    });
    expect(launchOptions({}, "firefox")).toEqual({ headless: true });
  });

  it("rejects a hardenRendering that is not a boolean", () => {
    expect(() => launchOptions({ hardenRendering: "yes" as never })).toThrow(
      /hardenRendering must be a boolean/,
    );
  });
});

describe("toBrowserRuns", () => {
  it("adds nothing to the names of an only browser, whichever it is", () => {
    const config = resolveBrowserConfig({
      instances: [{ browser: "firefox" }],
    });

    expect(toBrowserRuns(config)).toEqual([
      { browser: config, filenameSuffix: "" },
    ]);
  });

  it("names every browser but the first", () => {
    const own = playwright({ actionTimeout: 1 });
    const config = resolveBrowserConfig({
      headless: false,
      instances: [
        { browser: "chromium" },
        { browser: "firefox", provider: own },
        { browser: "webkit" },
      ],
    });

    const runs = toBrowserRuns(config);

    expect(runs.map(({ filenameSuffix }) => filenameSuffix)).toEqual([
      "",
      "@firefox",
      "@webkit",
    ]);
    expect(runs[1]?.browser).toEqual({
      provider: own,
      headless: false,
      instances: [{ browser: "firefox" }],
    });
  });
});
