import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MISSING_ADDON_GRACE_MS,
  storyRenderState,
  waitForStoryParameters,
} from "./story-parameters";

const pageWith = (waitForFunction: () => Promise<unknown>) =>
  ({ waitForFunction: vi.fn(waitForFunction) }) as any;

const handle = (value: unknown) => ({ jsonValue: async () => value });
const never = () => new Promise<never>(() => {});

describe("waitForStoryParameters", () => {
  it("returns what the decorator reports", async () => {
    const page = pageWith(never);
    const result = await waitForStoryParameters(
      page,
      Promise.resolve({ skip: true }),
      1000,
    );
    expect(result).toEqual({ parameters: { skip: true }, status: "reported" });
    expect(page.waitForFunction).toHaveBeenCalledWith(
      storyRenderState,
      MISSING_ADDON_GRACE_MS,
      { timeout: 1000 },
    );
  });

  it("reports a missing addon when the story shows without the decorator", async () => {
    const result = await waitForStoryParameters(
      pageWith(async () => handle("main")),
      never(),
      1000,
    );
    expect(result).toEqual({ parameters: {}, status: "missing-addon" });
  });

  it.each(["error", "nopreview"])(
    "does not blame the addon when Storybook shows %s",
    async (state) => {
      const result = await waitForStoryParameters(
        pageWith(async () => handle(state)),
        never(),
        1000,
      );
      expect(result).toEqual({ parameters: {}, status: "render-error" });
    },
  );

  it("gives up with defaults when nothing happens before the timeout", async () => {
    const result = await waitForStoryParameters(
      pageWith(async () => {
        throw new Error("Timeout 1000ms exceeded");
      }),
      never(),
      1000,
    );
    expect(result).toEqual({ parameters: {}, status: "timeout" });
  });

  it("ignores the page wait failing after the decorator answered", async () => {
    let reject!: (error: Error) => void;
    const wait = new Promise((_, r) => {
      reject = r;
    });
    const result = await waitForStoryParameters(
      pageWith(() => wait),
      Promise.resolve({ delay: 10 }),
      1000,
    );
    reject(new Error("Execution context was destroyed"));
    await Promise.resolve();
    expect(result).toEqual({ parameters: { delay: 10 }, status: "reported" });
  });
});

describe("storyRenderState", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const stubPage = (
    bodyClasses: string[],
    win: Record<string, unknown> = {},
    now = 0,
  ) => {
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", {
      body: { classList: { contains: (c: string) => bodyClasses.includes(c) } },
    });
    vi.stubGlobal("performance", { now: () => now });
    return win;
  };

  it("waits while Storybook is still preparing the story", () => {
    stubPage(["sb-show-preparing-story"]);
    expect(storyRenderState(300)).toBe(false);
  });

  it("never reports once the decorator has run", () => {
    stubPage(["sb-show-main"], { __cappa_screenshot: true });
    expect(storyRenderState(0)).toBe(false);
  });

  it("reports a shown story only after the grace period", () => {
    const win = stubPage(["sb-show-main"], {}, 1000);
    expect(storyRenderState(300)).toBe(false);
    expect(win.__cappa_shown_at).toBe(1000);
    stubPage(["sb-show-main"], win, 1300);
    expect(storyRenderState(300)).toBe("main");
  });

  it("reports errors right away", () => {
    stubPage(["sb-show-errordisplay"]);
    expect(storyRenderState(300)).toBe("error");
    stubPage(["sb-show-nopreview"]);
    expect(storyRenderState(300)).toBe("nopreview");
  });
});
