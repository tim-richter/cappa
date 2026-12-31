import path from "node:path";
import { playwright, resolveBrowserConfig } from "@cappa/core/internal";
import { describe, expect, it } from "vitest";
import { configToEngineOptions } from "./configToEngineOptions";
import type { ResolvedUserConfig } from "./getConfig";

const config = (overrides: Partial<ResolvedUserConfig> = {}) =>
  ({
    outputDir: "./screenshots",
    retries: 2,
    concurrency: 1,
    logConsoleEvents: true,
    diff: { type: "pixel", threshold: 0.1 },
    plugins: [],
    screenshot: {},
    review: { theme: "light", port: 3000, browserIdleTimeout: 300_000 },
    connectionTimeout: 20_000,
    webServer: [],
    browser: {
      provider: { name: "playwright", options: {} },
      headless: true,
      instances: [{ browser: "chromium" }],
    },
    ...overrides,
  }) as ResolvedUserConfig;

describe("configToEngineOptions", () => {
  it("resolves outputDir to an absolute path", () => {
    const options = configToEngineOptions(config({ outputDir: "./shots" }));

    expect(options.outputDir).toBe(path.resolve("./shots"));
    expect(path.isAbsolute(options.outputDir)).toBe(true);
  });

  it("passes deterministic through", () => {
    const deterministic = { time: 0, seed: 3 };
    expect(
      configToEngineOptions(config({ deterministic })).deterministic,
    ).toEqual(deterministic);
  });

  it("leaves an already-absolute outputDir alone", () => {
    const options = configToEngineOptions(
      config({ outputDir: "/tmp/screenshots" }),
    );

    expect(options.outputDir).toBe("/tmp/screenshots");
  });

  it("passes the capture settings through unchanged", () => {
    const diff = { type: "gmsd", maxScore: 0.4 } as const;
    const options = configToEngineOptions(
      config({
        diff,
        retries: 5,
        concurrency: 4,
        logConsoleEvents: false,
        connectionTimeout: 1234,
      }),
    );

    expect(options).toMatchObject({
      diff,
      retries: 5,
      concurrency: 4,
      logConsoleEvents: false,
      connectionTimeout: 1234,
    });
  });

  it("applies the screenshot defaults the engine expects", () => {
    const options = configToEngineOptions(config({ screenshot: {} }));

    expect(options.fullPage).toBe(true);
    expect(options.crop).toBe(false);
    expect(options.scale).toBe("css");
    expect(options.viewport).toEqual({ width: 1920, height: 1080 });
  });

  it("prefers explicit screenshot settings over the defaults", () => {
    const options = configToEngineOptions(
      config({
        screenshot: {
          fullPage: false,
          viewport: { width: 800, height: 600 },
          crop: { padding: 2 },
          scale: "device",
        },
      }),
    );

    expect(options.fullPage).toBe(false);
    expect(options.crop).toEqual({ padding: 2 });
    expect(options.scale).toBe("device");
    expect(options.viewport).toEqual({ width: 800, height: 600 });
  });

  it("carries the config's plugins through by reference", () => {
    const plugins = [
      { name: "pages" },
    ] as unknown as ResolvedUserConfig["plugins"];
    const options = configToEngineOptions(config({ plugins }));

    // Plugins are live closures, so they must be passed, never copied.
    expect(options.plugins[0]).toBe(plugins?.[0]);
  });

  it("tolerates a config with no plugins", () => {
    const options = configToEngineOptions(config({ plugins: undefined }));

    expect(options.plugins).toEqual([]);
  });

  it("passes the resolved web servers through", () => {
    const webServer = [
      {
        command: "pnpm storybook --ci",
        url: "http://localhost:6006",
        reuseExistingServer: true,
        timeout: 60_000,
        cwd: "/repo",
        env: {},
      },
    ];
    const options = configToEngineOptions(config({ webServer }));
    expect(options.webServer).toBe(webServer);
  });

  it("does not set a browser idle timeout — that is the command's choice", () => {
    const options = configToEngineOptions(config());

    expect(options.browserIdleTimeoutMs).toBeUndefined();
  });

  it("passes the browser config through", () => {
    const browser = resolveBrowserConfig({
      provider: playwright({
        connectOptions: { wsEndpoint: "ws://localhost:3000/" },
        contextOptions: { deviceScaleFactor: 1 },
      }),
      headless: false,
      instances: [{ browser: "firefox" }],
    });
    const options = configToEngineOptions(config({ browser }));

    expect(options.browser).toEqual(browser);
  });

  it("fills browser defaults for a config that skipped getConfig", () => {
    const options = configToEngineOptions(
      config({ browser: undefined as never }),
    );

    expect(options.browser).toEqual({
      provider: { name: "playwright", options: {} },
      headless: true,
      instances: [{ browser: "chromium" }],
    });
  });
});
