import type { UserConfig } from "@cappa/core";
import { describe, expect, it } from "vitest";
import { validateConfig } from "./validateConfig";

const problems = (config: unknown): string[] => {
  try {
    validateConfig(config as UserConfig);
    return [];
  } catch (error) {
    return (error as Error).message
      .split("\n")
      .slice(1)
      .map((line) => line.replace("  - ", ""));
  }
};

describe("validateConfig", () => {
  it("accepts every option there is", () => {
    const config: Required<UserConfig> = {
      outputDir: "shots",
      diff: { type: "gmsd", maxScore: 0.1, downsample: 0, c: 170 },
      retries: 0,
      concurrency: 1,
      logConsoleEvents: "warn",
      connectionTimeout: 1,
      plugins: [{ name: "x", anything: true } as never],
      webServer: [
        { command: "a", url: "b", cwd: ".", env: { ANY: "1" }, timeout: 1 },
      ],
      onFail: () => {},
      screenshot: {
        fullPage: true,
        viewport: { width: 1, height: 1 },
        crop: { root: "main", padding: 0 },
        scale: "css",
      },
      deterministic: { time: new Date(0), seed: 1 },
      browser: {
        provider: { name: "playwright", options: {} },
        headless: true,
        instances: [
          {
            browser: "chromium",
            provider: { name: "playwright", options: {} },
          },
        ],
      },
      review: { theme: "dark", port: 1, browserIdleTimeout: 0 },
    };
    expect(problems(config)).toEqual([]);
    expect(
      problems({ screenshot: { crop: true }, deterministic: false }),
    ).toEqual([]);
  });

  it("says what the threshold of gmsd is called now", () => {
    expect(problems({ diff: { type: "gmsd", threshold: 0.1 } })).toEqual([
      '"diff.threshold" only applies to type "pixel"; for "gmsd" it is now called "diff.maxScore"',
    ]);
  });

  it("reports every unknown option at once, wherever it is", () => {
    expect(
      problems({
        retires: 3,
        diff: { treshold: 0.2 },
        screenshot: { viewport: { widht: 1 }, fullpage: false },
        webServer: [{ command: "a", url: "b" }, { cmd: "a" }],
        completelyDifferent: 1,
      }),
    ).toEqual([
      'unknown option "retires", did you mean "retries"?',
      'unknown option "diff.treshold", did you mean "threshold"?',
      'unknown option "screenshot.viewport.widht", did you mean "width"?',
      'unknown option "screenshot.fullpage", did you mean "fullPage"?',
      'unknown option "webServer[1].cmd"',
      'unknown option "completelyDifferent"',
    ]);
  });

  it("is not fooled by what every object inherits", () => {
    expect(problems({ constructor: 1, toString: 2 })).toHaveLength(2);
  });

  it.each([-1, 1.5, Number.NaN, "2", null])(
    "rejects retries: %s",
    (retries) => {
      expect(problems({ retries })).toHaveLength(1);
    },
  );

  it("needs at least one page to capture with", () => {
    expect(problems({ concurrency: 0 })).toEqual([
      '"concurrency" must be a whole number of at least 1, got 0',
    ]);
  });
});
