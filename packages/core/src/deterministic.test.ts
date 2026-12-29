import http from "node:http";
import type { AddressInfo } from "node:net";
import { initLogger } from "@cappa/logger";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  type DeterministicSetting,
  resolveDeterministic,
} from "./deterministic";
import { playwright } from "./playwright";
import ScreenshotTool from "./screenshot";

describe("resolveDeterministic", () => {
  it("is off unless asked for", () => {
    expect(resolveDeterministic(undefined)).toBeNull();
    expect(resolveDeterministic(false)).toBeNull();
  });

  it("fills in defaults, and resolving twice changes nothing", () => {
    const resolved = resolveDeterministic(true);
    expect(resolved).toEqual({
      time: Date.parse("2024-01-15T12:00:00.000Z"),
      seed: 1,
    });
    expect(resolveDeterministic(resolved ?? undefined)).toEqual(resolved);
  });

  it("rejects a bad date or seed", () => {
    expect(() => resolveDeterministic({ time: "yesterday-ish" })).toThrow(
      /deterministic\.time is not a valid date/,
    );
    expect(() => resolveDeterministic({ seed: 0.5 })).toThrow(
      /deterministic\.seed must be an integer/,
    );
  });
});

describe("a page under deterministic", () => {
  let server: http.Server;
  let url: string;
  let tool: ScreenshotTool | undefined;

  beforeAll(async () => {
    initLogger(0);
    // localhost: randomUUID only exists in a secure context.
    server = http.createServer((_, response) => {
      response.setHeader("content-type", "text/html");
      response.end(
        "<script>window.early=[Date.now(),Math.random(),crypto.randomUUID()]</script>",
      );
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  });
  afterEach(async () => {
    await tool?.close();
  });
  afterAll(() => {
    server.close();
  });

  const open = async (
    deterministic: DeterministicSetting | undefined,
    timezoneId?: string,
  ) => {
    tool = new ScreenshotTool({
      outputDir: "/tmp",
      deterministic,
      browser: {
        provider: playwright(
          timezoneId ? { contextOptions: { timezoneId } } : {},
        ),
      },
    });
    await tool.init();
    const page = tool.getPageFromPool(0);
    await page.goto(url);
    return page;
  };
  const early = "window.early" as const;
  const zone = "Intl.DateTimeFormat().resolvedOptions().timeZone";

  it("gives scripts the same time and randomness on every load", async () => {
    const page = await open({ time: "2020-02-02T00:00:00Z", seed: 7 });
    const first = await page.evaluate(early);
    await page.reload();
    const second = await page.evaluate(early);

    expect(second).toEqual(first);
    expect((first as unknown[])[0]).toBe(Date.parse("2020-02-02T00:00:00Z"));
    expect((first as unknown[])[2]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(await page.evaluate(zone)).toBe("UTC");
  });

  it("varies values within a page, and between seeds", async () => {
    const page = await open({ seed: 7 });
    const values = (await page.evaluate(
      "Array.from({length:1000},()=>Math.random())",
    )) as number[];
    expect(new Set(values).size).toBeGreaterThan(990);
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    const first = await page.evaluate(early);
    await tool?.close();

    const other = await open({ seed: 8 });
    expect(await other.evaluate(early)).not.toEqual(first);
  });

  it("leaves performance.now() and timers running", async () => {
    const page = await open(true);
    const elapsed = await page.evaluate(
      "new Promise(r=>{const t=performance.now();setTimeout(()=>r(performance.now()-t),50)})",
    );
    expect(elapsed).toBeGreaterThanOrEqual(45);
  });

  it("lets contextOptions pick the time zone", async () => {
    const page = await open(true, "Asia/Tokyo");
    expect(await page.evaluate(zone)).toBe("Asia/Tokyo");
  });

  it("changes nothing when off", async () => {
    const page = await open(undefined);
    const [now] = (await page.evaluate(early)) as [number];
    expect(Math.abs(now - Date.now())).toBeLessThan(60_000);
  });
});
