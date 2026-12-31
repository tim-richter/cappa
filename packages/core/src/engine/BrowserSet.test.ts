import { describe, expect, it } from "vitest";
import type ScreenshotTool from "../screenshot";
import { BrowserSet } from "./BrowserSet";

const createSet = (failing?: string) => {
  const calls: string[] = [];
  const tool = (name: string) =>
    ({
      disconnected: false,
      init: async () => {
        calls.push(`init ${name}`);
        if (name === failing) throw new Error(`${name} is not installed`);
      },
      recycleContexts: async () => {
        calls.push(`recycle ${name}`);
      },
      close: async () => {
        calls.push(`close ${name}`);
      },
    }) as unknown as ScreenshotTool;
  const set = new BrowserSet([tool("chromium"), tool("firefox")]);
  return { set, calls };
};

describe("BrowserSet", () => {
  it("starts in order and stops in reverse", async () => {
    const { set, calls } = createSet();

    await set.init();
    await set.recycleContexts();
    await set.close();

    expect(calls).toEqual([
      "init chromium",
      "init firefox",
      "recycle chromium",
      "recycle firefox",
      "close firefox",
      "close chromium",
    ]);
  });

  it("does not leave a browser running when another fails to start", async () => {
    const { set, calls } = createSet("firefox");

    await expect(set.init()).rejects.toThrow("firefox is not installed");

    expect(calls).toContain("close chromium");
  });

  it("is disconnected as soon as one browser is", () => {
    const { set } = createSet();
    expect(set.disconnected).toBe(false);

    const [, firefox] = set.tools;
    if (firefox) firefox.disconnected = true;

    expect(set.disconnected).toBe(true);
  });
});
