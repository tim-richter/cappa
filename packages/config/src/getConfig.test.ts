import path from "node:path";
import { defineConfig, playwright } from "@cappa/core";
import { expect, test, vi } from "vitest";
import { getConfig } from "./getConfig";
import type { ConfigResult } from "./loadConfig";

const debugMock = vi.fn();

vi.mock("@cappa/logger", () => ({
  getLogger: () => ({
    debug: debugMock,
  }),
}));

test("return Config when config is set with defineConfig", async () => {
  const config: ConfigResult["config"] = defineConfig({
    outputDir: "./screenshots",
    retries: 3,
    concurrency: 2,
    plugins: [],
  });

  const cappaUserConfig = await getConfig({
    config,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig).toEqual({
    outputDir: "./screenshots",
    retries: 3,
    concurrency: 2,
    logConsoleEvents: true,
    connectionTimeout: 20000,
    diff: {
      type: "pixel",
      threshold: 0.1,
      includeAA: false,
      fastBufferCheck: true,
      maxDiffPixels: 0,
      maxDiffPercentage: 0,
      interpret: false,
    },
    plugins: [],
    webServer: [],
    deterministic: false,
    onFail: undefined,
    screenshot: {
      fullPage: true,
      crop: false,
      scale: "css",
      viewport: { width: 1920, height: 1080 },
    },
    review: { theme: "light", port: 3000, browserIdleTimeout: 300_000 },
    browser: {
      provider: { name: "playwright", options: {} },
      headless: true,
      instances: [{ browser: "chromium" }],
    },
  });
});

test("respects screenshot.crop override", async () => {
  const config: ConfigResult["config"] = defineConfig({
    outputDir: "./screenshots",
    plugins: [],
    screenshot: { crop: true },
  });

  const cappaUserConfig = await getConfig({
    config,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig.screenshot.crop).toBe(true);
});

test("respects screenshot.scale override", async () => {
  const config: ConfigResult["config"] = defineConfig({
    outputDir: "./screenshots",
    plugins: [],
    screenshot: { scale: "device" },
  });

  const cappaUserConfig = await getConfig({
    config,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig.screenshot.scale).toBe("device");
});

test("respects screenshot.fullPage override", async () => {
  const config: ConfigResult["config"] = defineConfig({
    outputDir: "./screenshots",
    retries: 2,
    plugins: [],
    screenshot: { fullPage: false },
  });

  const cappaUserConfig = await getConfig({
    config,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig.screenshot.fullPage).toBe(false);
  expect(cappaUserConfig.screenshot.viewport).toEqual({
    width: 1920,
    height: 1080,
  });
});

test("respects screenshot.viewport override", async () => {
  const config: ConfigResult["config"] = defineConfig({
    outputDir: "./screenshots",
    retries: 2,
    plugins: [],
    screenshot: { viewport: { width: 1024, height: 768 } },
  });

  const cappaUserConfig = await getConfig({
    config,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig.screenshot.fullPage).toBe(true);
  expect(cappaUserConfig.screenshot.viewport).toEqual({
    width: 1024,
    height: 768,
  });
});

test("respects review.theme override", async () => {
  const config: ConfigResult["config"] = defineConfig({
    outputDir: "./screenshots",
    retries: 2,
    plugins: [],
    review: { theme: "dark" },
  });

  const cappaUserConfig = await getConfig({
    config,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig.review.theme).toBe("dark");
});

test("respects review.port override", async () => {
  const config: ConfigResult["config"] = defineConfig({
    outputDir: "./screenshots",
    retries: 2,
    plugins: [],
    review: { port: 5000 },
  });

  const cappaUserConfig = await getConfig({
    config,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig.review.port).toBe(5000);
});

test("respects logConsoleEvents override", async () => {
  const config: ConfigResult["config"] = defineConfig({
    outputDir: "./screenshots",
    retries: 3,
    concurrency: 2,
    logConsoleEvents: false,
    plugins: [],
  });

  const cappaUserConfig = await getConfig({
    config,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig.logConsoleEvents).toBe(false);
});

test("return Config when config is a function", async () => {
  const config = () => {
    return {
      outputDir: "./custom-screenshots",
      retries: 5,
      concurrency: 1,
      plugins: [],
    };
  };

  const cappaUserConfig = await getConfig({
    config: config as any,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig).toEqual({
    outputDir: "./custom-screenshots",
    retries: 5,
    concurrency: 1,
    logConsoleEvents: true,
    connectionTimeout: 20000,
    diff: {
      type: "pixel",
      threshold: 0.1,
      includeAA: false,
      fastBufferCheck: true,
      maxDiffPixels: 0,
      maxDiffPercentage: 0,
      interpret: false,
    },
    plugins: [],
    webServer: [],
    deterministic: false,
    onFail: undefined,
    screenshot: {
      fullPage: true,
      crop: false,
      scale: "css",
      viewport: { width: 1920, height: 1080 },
    },
    review: { theme: "light", port: 3000, browserIdleTimeout: 300_000 },
    browser: {
      provider: { name: "playwright", options: {} },
      headless: true,
      instances: [{ browser: "chromium" }],
    },
  });
});

test("return Config when config is a promise", async () => {
  const config = Promise.resolve({
    outputDir: "./async-screenshots",
    retries: 2,
    concurrency: 4,
    plugins: [],
  });

  const cappaUserConfig = await getConfig({
    config: config as any,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig).toEqual({
    outputDir: "./async-screenshots",
    retries: 2,
    concurrency: 4,
    connectionTimeout: 20000,
    logConsoleEvents: true,
    diff: {
      type: "pixel",
      threshold: 0.1,
      includeAA: false,
      fastBufferCheck: true,
      maxDiffPixels: 0,
      maxDiffPercentage: 0,
      interpret: false,
    },
    plugins: [],
    webServer: [],
    deterministic: false,
    onFail: undefined,
    screenshot: {
      fullPage: true,
      crop: false,
      scale: "css",
      viewport: { width: 1920, height: 1080 },
    },
    review: { theme: "light", port: 3000, browserIdleTimeout: 300_000 },
    browser: {
      provider: { name: "playwright", options: {} },
      headless: true,
      instances: [{ browser: "chromium" }],
    },
  });
});

test("passes environment variables to config functions", async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalUploadKey = process.env.UPLOAD_KEY;

  process.env.NODE_ENV = "test";
  process.env.UPLOAD_KEY = "secret";

  const config = (env: any) => {
    expect(env.env.UPLOAD_KEY).toBe("secret");
    expect(env.mode).toBe("test");
    expect(env.command).toBeUndefined();

    return {
      outputDir: "./env-screenshots",
      retries: 1,
      concurrency: 1,
      plugins: [],
    };
  };

  const cappaUserConfig = await getConfig({
    config: config as any,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig).toEqual({
    outputDir: "./env-screenshots",
    retries: 1,
    concurrency: 1,
    logConsoleEvents: true,
    connectionTimeout: 20000,
    diff: {
      type: "pixel",
      threshold: 0.1,
      includeAA: false,
      fastBufferCheck: true,
      maxDiffPixels: 0,
      maxDiffPercentage: 0,
      interpret: false,
    },
    plugins: [],
    webServer: [],
    deterministic: false,
    onFail: undefined,
    screenshot: {
      fullPage: true,
      crop: false,
      scale: "css",
      viewport: { width: 1920, height: 1080 },
    },
    review: { theme: "light", port: 3000, browserIdleTimeout: 300_000 },
    browser: {
      provider: { name: "playwright", options: {} },
      headless: true,
      instances: [{ browser: "chromium" }],
    },
  });

  if (originalNodeEnv === undefined) {
    delete process.env.NODE_ENV;
  } else {
    process.env.NODE_ENV = originalNodeEnv;
  }

  if (originalUploadKey === undefined) {
    delete process.env.UPLOAD_KEY;
  } else {
    process.env.UPLOAD_KEY = originalUploadKey;
  }
});

test("keeps explicit pixel diff values from config", async () => {
  const config: ConfigResult["config"] = defineConfig({
    plugins: [],
    diff: {
      type: "pixel",
      threshold: 0,
      includeAA: true,
      fastBufferCheck: false,
      maxDiffPixels: 5,
      maxDiffPercentage: 1,
    },
  });

  const cappaUserConfig = await getConfig({
    config,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig.diff).toEqual({
    type: "pixel",
    threshold: 0,
    includeAA: true,
    fastBufferCheck: false,
    maxDiffPixels: 5,
    maxDiffPercentage: 1,
    interpret: false,
  });
});

test("enables interpret when set in the pixel diff config", async () => {
  const config: ConfigResult["config"] = defineConfig({
    plugins: [],
    diff: {
      type: "pixel",
      interpret: true,
    },
  });

  const cappaUserConfig = await getConfig({
    config,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig.diff).toEqual({
    type: "pixel",
    threshold: 0.1,
    includeAA: false,
    fastBufferCheck: true,
    maxDiffPixels: 0,
    maxDiffPercentage: 0,
    interpret: true,
  });
});

test("supports gmsd diff config values", async () => {
  const config: ConfigResult["config"] = defineConfig({
    plugins: [],
    diff: {
      type: "gmsd",
      maxScore: 0.2,
      downsample: 1,
      c: 200,
    },
  });

  const cappaUserConfig = await getConfig({
    config,
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig.diff).toEqual({
    type: "gmsd",
    maxScore: 0.2,
    downsample: 1,
    c: 200,
  });
});

test("resolves webServer against the config file's directory", async () => {
  const config: ConfigResult["config"] = defineConfig({
    plugins: [],
    webServer: [
      {
        command: "pnpm -F @acme/web storybook --ci",
        url: "http://localhost:6006",
      },
      {
        command: "pnpm storybook --ci",
        url: "http://localhost:6007",
        cwd: "../../apps/web",
      },
    ],
  });

  const cappaUserConfig = await getConfig({
    config,
    filepath: "/repo/packages/visual-tests/cappa.config.ts",
  });

  expect(cappaUserConfig.webServer.map((entry) => entry.cwd)).toEqual([
    path.resolve("/repo/packages/visual-tests"),
    path.resolve("/repo/apps/web"),
  ]);
  expect(cappaUserConfig.webServer[0]).toMatchObject({
    command: "pnpm -F @acme/web storybook --ci",
    url: "http://localhost:6006",
    timeout: 60_000,
    env: {},
  });
});

test("rejects a webServer without a url", async () => {
  const config = { plugins: [], webServer: { command: "pnpm storybook" } };

  await expect(
    getConfig({ config: config as any, filepath: "./cappa.config.ts" }),
  ).rejects.toThrow(/webServer\.url/);
});

test("resolves the browser block with its defaults", async () => {
  const cappaUserConfig = await getConfig({
    config: defineConfig({
      browser: {
        provider: playwright({
          connectOptions: { wsEndpoint: "ws://localhost:3000/" },
        }),
        headless: false,
      },
    }),
    filepath: "./cappa.config.ts",
  });

  expect(cappaUserConfig.browser).toEqual({
    provider: {
      name: "playwright",
      options: { connectOptions: { wsEndpoint: "ws://localhost:3000/" } },
    },
    headless: false,
    instances: [{ browser: "chromium" }],
  });
});

test("does not include CDP credentials in debug configuration output", async () => {
  const endpointURL = "wss://browser.example/private-path";
  const resolved = await getConfig({
    config: defineConfig({
      browser: { provider: playwright({ cdpOptions: { endpointURL } }) },
    }),
    filepath: "./cappa.config.ts",
  });

  expect(resolved.browser.provider.options.cdpOptions?.endpointURL).toBe(
    endpointURL,
  );
  const logged = JSON.parse(debugMock.mock.lastCall?.[1]);
  expect(logged.browser.provider.options.cdpOptions).toBe("[redacted]");
  expect(JSON.stringify(logged)).not.toContain(endpointURL);
});

test("keeps the credentials of a browser's own provider out of the log", async () => {
  const endpointURL = "wss://browser.example/devtools?token=secret";

  const config = await getConfig({
    config: defineConfig({
      browser: {
        instances: [
          {
            browser: "chromium",
            provider: {
              name: "playwright",
              options: { cdpOptions: { endpointURL } },
            },
          },
          { browser: "firefox" },
        ],
      },
    }),
    filepath: "./cappa.config.ts",
  });

  expect(config.browser.instances).toHaveLength(2);
  expect(debugMock.mock.lastCall?.[1]).toContain("firefox");
  expect(debugMock.mock.lastCall?.[1]).not.toContain("secret");
});

test("gives gmsd a default limit", async () => {
  const { diff } = await getConfig({
    config: defineConfig({ diff: { type: "gmsd" } }),
    filepath: "./cappa.config.ts",
  });

  expect(diff).toMatchObject({ type: "gmsd", maxScore: 0.05 });
});
