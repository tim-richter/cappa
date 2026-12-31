import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ScreenshotOptionsStorybook } from "../types";
import { cappaPluginStorybook, type StorybookStory } from "./plugin";
import { buildStorybookIframeUrl } from "./storybook-url";
import { waitForStoryConditions, waitForVisualIdle } from "./util";

// Mock the logger — one instance, so tests can assert on what was logged
const logger = vi.hoisted(() => ({
  debug: vi.fn(),
  start: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@cappa/logger", () => ({
  getLogger: () => logger,
}));

vi.mock("./util", () => ({
  buildFilename: vi.fn(() => "button--primary.png"),
  freezeUI: vi.fn(async () => {}),
  waitForVisualIdle: vi.fn(async () => {}),
  waitForStoryConditions: vi.fn(async () => {}),
}));

vi.mock("./storybook-url", () => ({
  buildStorybookIframeUrl: vi.fn(
    () => "http://localhost:6006/iframe.html?id=story",
  ),
}));

// Mock fetch
global.fetch = vi.fn();

describe("cappaPluginStorybook - includeStories / excludeStories predicates", () => {
  const mockStories: StorybookStory[] = [
    {
      id: "button--primary",
      name: "Primary",
      title: "Button",
      kind: "Button",
      story: "Primary",
      type: "story",
    },
    {
      id: "button--secondary",
      name: "Secondary",
      title: "Button",
      kind: "Button",
      story: "Secondary",
      type: "story",
    },
    {
      id: "input--default",
      name: "Default",
      title: "Input",
      kind: "Input",
      story: "Default",
      type: "story",
    },
    {
      id: "input--with-label",
      name: "With Label",
      title: "Input",
      kind: "Input",
      story: "With Label",
      type: "story",
    },
    {
      id: "card--basic",
      name: "Basic",
      title: "Card",
      kind: "Card",
      story: "Basic",
      type: "story",
    },
    {
      id: "card--advanced",
      name: "Advanced",
      title: "Card",
      kind: "Card",
      story: "Advanced",
      type: "story",
    },
  ];

  const mockStorybookResponse = {
    entries: mockStories.reduce(
      (acc, story) => {
        acc[story.id] = story;
        return acc;
      },
      {} as Record<string, StorybookStory>,
    ),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    (global.fetch as any).mockReset();
    (global.fetch as any).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(mockStorybookResponse),
    });
  });

  describe("includeStories predicate", () => {
    it("should include stories when predicate returns true for exact id", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        includeStories: (s) => s.id === "button--primary",
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(1);
      expect(result[0]?.data?.story.id).toBe("button--primary");
    });

    it("should include stories when predicate matches by id prefix", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        includeStories: (s) => s.id.startsWith("button--"),
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(2);
      expect(result.map((r) => r.data?.story.id)).toEqual([
        "button--primary",
        "button--secondary",
      ]);
    });

    it("should include stories when predicate matches by title", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        includeStories: (s) => s.title === "Button",
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(2);
      expect(result.map((r) => r.data?.story.id)).toEqual([
        "button--primary",
        "button--secondary",
      ]);
    });

    it("should include stories when predicate matches by name", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        includeStories: (s) => s.name === "Primary",
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(1);
      expect(result[0]?.data?.story.id).toBe("button--primary");
    });

    it("should include stories when predicate matches by filePath", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        includeStories: (s) => s.filePath.startsWith("Button/"),
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(2);
      expect(result.map((r) => r.data?.story.id)).toEqual([
        "button--primary",
        "button--secondary",
      ]);
    });

    it("should include stories when predicate matches multiple", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        includeStories: (s) =>
          s.id.startsWith("button--") || s.id.startsWith("input--"),
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(4);
      expect(result.map((r) => r.data?.story.id)).toEqual([
        "button--primary",
        "button--secondary",
        "input--default",
        "input--with-label",
      ]);
    });

    it("should include stories when predicate uses multiple fields", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        includeStories: (s) => s.name === "Primary" || s.name === "Default",
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(2);
      expect(result.map((r) => r.data?.story.id)).toEqual([
        "button--primary",
        "input--default",
      ]);
    });
  });

  describe("excludeStories predicate", () => {
    it("should exclude stories when predicate returns true for exact id", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        excludeStories: (s) => s.id === "button--primary",
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(5);
      expect(result.map((r) => r.data?.story.id)).not.toContain(
        "button--primary",
      );
    });

    it("should exclude stories when predicate matches by id prefix", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        excludeStories: (s) => s.id.startsWith("button--"),
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(4);
      expect(result.map((r) => r.data?.story.id)).not.toContain(
        "button--primary",
      );
      expect(result.map((r) => r.data?.story.id)).not.toContain(
        "button--secondary",
      );
    });

    it("should exclude stories when predicate matches by title", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        excludeStories: (s) => s.title === "Button",
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(4);
      expect(result.map((r) => r.data?.story.id)).not.toContain(
        "button--primary",
      );
      expect(result.map((r) => r.data?.story.id)).not.toContain(
        "button--secondary",
      );
    });

    it("should exclude stories when predicate matches by name", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        excludeStories: (s) => s.name === "Primary",
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(5);
      expect(result.map((r) => r.data?.story.id)).not.toContain(
        "button--primary",
      );
    });

    it("should exclude stories when predicate matches by filePath", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        excludeStories: (s) => s.filePath.startsWith("Button/"),
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(4);
      expect(result.map((r) => r.data?.story.id)).not.toContain(
        "button--primary",
      );
      expect(result.map((r) => r.data?.story.id)).not.toContain(
        "button--secondary",
      );
    });

    it("should exclude stories when predicate matches multiple", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        excludeStories: (s) =>
          s.id.startsWith("button--") || s.id.startsWith("input--"),
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(2);
      expect(result.map((r) => r.data?.story.id)).toEqual([
        "card--basic",
        "card--advanced",
      ]);
    });
  });

  describe("combined includeStories and excludeStories", () => {
    it("should apply include first, then exclude", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        includeStories: () => true,
        excludeStories: (s) => s.id.startsWith("button--"),
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(4);
      expect(result.map((r) => r.data?.story.id)).not.toContain(
        "button--primary",
      );
      expect(result.map((r) => r.data?.story.id)).not.toContain(
        "button--secondary",
      );
    });

    it("should work with overlapping include and exclude", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        includeStories: (s) => s.name === "Primary" || s.name === "Default",
        excludeStories: (s) => s.id.startsWith("button--"),
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(1);
      expect(result[0]?.data?.story.id).toBe("input--default");
    });
  });

  describe("edge cases", () => {
    it("should include all stories when neither option is provided", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(6);
    });

    it("should return no stories when include predicate matches none", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        includeStories: (s) => s.id === "nonexistent--story",
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(0);
    });

    it("should respect case-sensitive matching in predicate", async () => {
      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        includeStories: (s) => s.title === "button",
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(0);
    });

    it("should include story with special characters when predicate matches", async () => {
      const specialStory: StorybookStory = {
        id: "special--with-dots.and-brackets[test]",
        name: "With Dots.And Brackets[Test]",
        title: "Special",
        kind: "Special",
        story: "With Dots.And Brackets[Test]",
        type: "story",
      };

      const specialResponse = {
        entries: {
          ...mockStorybookResponse.entries,
          [specialStory.id]: specialStory,
        },
      };

      (global.fetch as any).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(specialResponse),
      });

      const plugin = cappaPluginStorybook({
        url: "http://localhost:6006",
        includeStories: (s) => s.id.startsWith("special--"),
      });

      const result = await plugin.discover({ connectionTimeout: 20000 } as any);
      expect(result).toHaveLength(1);
      expect(result[0]?.data?.story.id).toBe(
        "special--with-dots.and-brackets[test]",
      );
    });
  });
});

describe("renamed options", () => {
  it.each([
    ["storybookUrl", "url"],
    ["waitForSelector", "wait.waitForSelector"],
    ["waitForTimeout", "wait.waitForTimeout"],
  ])("names what replaces %s at once", (before, now) => {
    expect(() => cappaPluginStorybook({ [before]: "x" } as never)).toThrow(
      `\`${before}\` option is now called \`${now}\``,
    );
  });
});

describe("console logging configuration", () => {
  const story: StorybookStory = {
    id: "button--primary",
    name: "Primary",
    title: "Button",
    kind: "Button",
    story: "Primary",
    type: "story",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const createPage = () => {
    const exposedFunctions: Record<
      string,
      (id: string, payload: unknown) => unknown
    > = {};

    return {
      on: vi.fn(),
      evaluate: vi.fn(async (fn: any) => {
        if (typeof fn === "function") {
          const source = fn.toString();
          if (source.includes("__cappa_parameters")) {
            return true;
          }
          if (source.includes("__cappa_has_play_function")) {
            return false;
          }
        }

        return undefined;
      }),
      exposeFunction: vi.fn(
        async (name: string, fn: (id: string, payload: unknown) => unknown) => {
          exposedFunctions[name] = fn;
        },
      ),
      goto: vi.fn(async () => {
        await exposedFunctions.__cappa_parameters?.(story.id, {
          viewport: { width: 800, height: 600 },
          delay: 300,
          diff: { threshold: 0.2 },
          variants: [
            {
              id: "mobile",
              options: {
                viewport: { width: 375, height: 667 },
                delay: 150,
                diff: { threshold: 0.3 },
              },
            },
          ],
        });
      }),
      setViewportSize: vi.fn(async () => {}),
      viewportSize: vi.fn(() => ({ width: 1024, height: 768 })),
      waitForTimeout: vi.fn(async () => {}),
      locator: vi.fn(() => ({ locator: true })),
      waitForFunction: vi.fn(async () => {}),
    };
  };

  const createScreenshotTool = () => ({
    viewport: { width: 1024, height: 768 },
    logConsoleEvents: true,
    connectionTimeout: 20000,
    getVariantFilename: vi.fn(
      (filename: string, variant: { id: string }) =>
        `${filename}-${variant.id}.png`,
    ),
    captureWithVariants: vi.fn(async () => ({
      base: {
        filename: "button--primary.png",
        filepath: "button--primary.png",
        skipped: false,
        comparisonResult: { passed: true },
      },
      variants: [],
    })),
  });

  const createTask = () => ({
    id: story.id,
    url: "http://localhost:6006/iframe.html?id=button--primary",
    data: { story },
  });

  it("never uses a story-supplied variant filename verbatim", async () => {
    // `parameters.cappa.variants[].filename` is story-author input shipped from
    // the browser, so it has to go through `getVariantFilename` (which
    // sanitizes it) rather than straight into the capture call.
    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
    });

    const page = createPage();
    const screenshotTool = createScreenshotTool();
    const context = (await plugin.initPage?.(
      page as any,
      screenshotTool as any,
    )) ?? { latchMap: new Map() };

    page.goto = vi.fn(async () => {
      const exposed = (page.exposeFunction as any).mock.calls.find(
        ([name]: [string]) => name === "__cappa_parameters",
      );
      await exposed?.[1](story.id, {
        variants: [{ id: "mobile", filename: "../../../evil.png" }],
      });
    });

    await plugin.execute(
      createTask(),
      page as any,
      screenshotTool as any,
      context,
    );

    const [, , , , variantsWithUrls] = (
      screenshotTool.captureWithVariants as any
    ).mock.calls[0];

    expect(screenshotTool.getVariantFilename).toHaveBeenCalledWith(
      "button--primary.png",
      expect.objectContaining({ filename: "../../../evil.png" }),
    );
    expect(variantsWithUrls[0].filename).toBe("button--primary.png-mobile.png");
  });

  const executeWith = async (
    options: Partial<Parameters<typeof cappaPluginStorybook>[0]>,
    parameters: ScreenshotOptionsStorybook,
    page = createPage(),
  ) => {
    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
      ...options,
    });
    const screenshotTool = createScreenshotTool();
    const context = (await plugin.initPage?.(
      page as any,
      screenshotTool as any,
    )) ?? { latchMap: new Map() };
    page.goto = vi.fn(async () => {
      const exposed = (page.exposeFunction as any).mock.calls.find(
        ([name]: [string]) => name === "__cappa_parameters",
      );
      await exposed?.[1](story.id, parameters);
    });
    await plugin.execute(
      createTask(),
      page as any,
      screenshotTool as any,
      context,
    );
    const call = (screenshotTool.captureWithVariants as any).mock.calls[0];
    const extras = call[5] as {
      variants: Record<
        string,
        { waitForStability: (page: unknown) => Promise<void> }
      >;
    };
    return { page, extras, baseOptions: call[3] };
  };

  it("uses a story's viewport, then defaultViewport, then the config's", async () => {
    const story = { width: 300, height: 200 };
    const plugin = { width: 800, height: 600 };
    const cases = [
      [{ defaultViewport: plugin }, { viewport: story }, story],
      [{ defaultViewport: plugin }, {}, plugin],
      [{}, {}, { width: 1024, height: 768 }],
    ] as const;

    for (const [options, parameters, expected] of cases) {
      const { page, baseOptions } = await executeWith(options, parameters);
      expect(page.setViewportSize).toHaveBeenCalledWith(expected);
      expect(baseOptions.viewport).toEqual(expected);
    }
  });

  it("loads a story at the default viewport, not the previous story's", async () => {
    const page = createPage();
    const order: string[] = [];
    page.setViewportSize = vi.fn(async (size?: { width: number }) => {
      order.push(`viewport ${size?.width}`);
    });
    const { page: used } = await executeWith({}, {}, page);

    expect(order).toEqual(["viewport 1024"]);
    expect(
      page.setViewportSize.mock.invocationCallOrder[0] as number,
    ).toBeLessThan(used.goto.mock.invocationCallOrder[0] as number);
    expect(used.goto).toHaveBeenCalledTimes(1);
  });

  it("loads a story with its own viewport again at that viewport", async () => {
    const { page } = await executeWith(
      {},
      { viewport: { width: 375, height: 667 } },
    );

    expect(page.goto).toHaveBeenCalledTimes(2);
    expect(page.setViewportSize).toHaveBeenLastCalledWith({
      width: 375,
      height: 667,
    });
    expect(
      page.setViewportSize.mock.invocationCallOrder[1] as number,
    ).toBeLessThan(page.goto.mock.invocationCallOrder[1] as number);
  });

  it("saves a story under the filename discovery gave it", async () => {
    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
      includeStories: ({ name }) => name === "With Icon",
    });
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        entries: {
          a: { ...story, id: "button--with-icon", name: "With Icon" },
          b: { ...story, id: "button--icon", name: "WithIcon" },
        },
      }),
    } as any);

    const tasks = await plugin.discover({ connectionTimeout: 20000 } as any);

    // The clash counts although the other story is not selected, so the name
    // does not depend on the selection.
    expect(tasks.map(({ data }) => data?.filename)).toEqual([
      "button/button--with-icon.png",
    ]);
  });

  it("waits for the play function of a variant, not only the base shot", async () => {
    const page = createPage();
    page.evaluate = vi.fn(async (fn: any) =>
      fn.toString().includes("__cappa_has_play_function === true")
        ? true
        : undefined,
    ) as never;

    const { extras } = await executeWith(
      {},
      { variants: [{ id: "mobile" }] },
      page,
    );
    const playWaits = () =>
      (page.waitForFunction as any).mock.calls.filter(([fn]: [unknown]) =>
        String(fn).includes("playAfterEach"),
      ).length;
    expect(playWaits()).toBe(1);

    vi.mocked(waitForVisualIdle).mockClear();
    await extras.variants.mobile?.waitForStability(page);

    expect(waitForVisualIdle).toHaveBeenCalledOnce();
    expect(playWaits()).toBe(2);
  });

  it("layers wait options: plugin, then story, then variant", async () => {
    const { page, extras } = await executeWith(
      { wait: { waitForTimeout: 5, waitForNetworkIdle: true } },
      {
        wait: { waitForSelector: "[data-loaded]" },
        variants: [
          { id: "mobile", options: { wait: { waitForNetworkIdle: false } } },
        ],
      },
    );
    expect(waitForStoryConditions).toHaveBeenLastCalledWith(page, {
      waitForTimeout: 5,
      waitForNetworkIdle: true,
      waitForSelector: "[data-loaded]",
    });
    expect(page.waitForTimeout).toHaveBeenCalledWith(5);

    await extras.variants.mobile?.waitForStability(page);
    expect(waitForStoryConditions).toHaveBeenLastCalledWith(page, {
      waitForTimeout: 5,
      waitForNetworkIdle: false,
      waitForSelector: "[data-loaded]",
    });
  });

  it("captures a story the addon never reports for, warning once per run", async () => {
    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
    });

    const page = createPage() as any;
    // No decorator: nothing calls __cappa_parameters, and Storybook shows
    // the story anyway.
    page.goto = vi.fn(async () => {});
    page.waitForFunction = vi.fn(async () => ({
      jsonValue: async () => "main",
    }));

    const screenshotTool = createScreenshotTool();
    const context = (await plugin.initPage?.(page, screenshotTool as any)) ?? {
      latchMap: new Map(),
    };

    await plugin.execute(createTask(), page, screenshotTool as any, context);
    await plugin.execute(createTask(), page, screenshotTool as any, context);

    expect(screenshotTool.captureWithVariants).toHaveBeenCalledTimes(2);
    const [, , , baseOptions, variantsWithUrls] = (
      screenshotTool.captureWithVariants as any
    ).mock.calls[0];
    expect(variantsWithUrls).toEqual([]);
    expect(baseOptions.mask).toBeUndefined();

    const addonWarnings = logger.warn.mock.calls.filter(([message]) =>
      String(message).includes("rendered without the cappa addon"),
    );
    expect(addonWarnings).toHaveLength(1);
    expect(addonWarnings[0]?.[0]).toContain(
      "definePreview({ addons: [cappa()] })",
    );
    expect(context.latchMap.size).toBe(0);
  });

  it("logs console events by default", async () => {
    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
    });

    const page = createPage();
    const screenshotTool = createScreenshotTool();
    const context = (await plugin.initPage?.(
      page as any,
      screenshotTool as any,
    )) ?? { latchMap: new Map() };

    await plugin.execute(
      createTask(),
      page as any,
      screenshotTool as any,
      context,
    );

    expect(screenshotTool.captureWithVariants).toHaveBeenCalledTimes(1);
    const [, , , baseOptions, variantsWithUrls, captureExtras] = (
      screenshotTool.captureWithVariants as any
    ).mock.calls[0];

    expect(baseOptions.delay).toBe(300);
    expect(variantsWithUrls[0].options.delay).toBe(150);
    expect(captureExtras.diff).toEqual({ threshold: 0.2 });
    expect(captureExtras.variants?.mobile?.diff).toEqual({ threshold: 0.3 });

    expect(
      (page.on as any).mock.calls.some(
        ([event]: [string]) => event === "console",
      ),
    ).toBe(true);
  });

  it("skips console logging when disabled", async () => {
    const page = createPage();
    const screenshotTool = {
      ...createScreenshotTool(),
      logConsoleEvents: false,
    };
    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
    });
    const context = (await plugin.initPage?.(
      page as any,
      screenshotTool as any,
    )) ?? { latchMap: new Map() };

    await plugin.execute(
      createTask(),
      page as any,
      screenshotTool as any,
      context,
    );

    expect(
      (page.on as any).mock.calls.some(
        ([event]: [string]) => event === "console",
      ),
    ).toBe(false);
    expect(
      (page.on as any).mock.calls.some(
        ([event]: [string]) => event === "pageerror",
      ),
    ).toBe(true);
  });

  it("passes diff algorithm types from story parameters to capture extras", async () => {
    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
    });

    const page = createPage() as any;
    page.goto = vi.fn(async () => {
      await page.exposeFunction.mock.calls[0][1](story.id, {
        diff: { type: "gmsd", maxScore: 0.2, downsample: 1 },
        variants: [
          {
            id: "mobile",
            options: {
              diff: { type: "pixel", threshold: 0.3, maxDiffPixels: 10 },
            },
          },
        ],
      });
    });

    const screenshotTool = createScreenshotTool();
    const context = (await plugin.initPage?.(page, screenshotTool as any)) ?? {
      latchMap: new Map(),
    };

    await plugin.execute(createTask(), page, screenshotTool as any, context);

    const [, , , , , captureExtras] = (
      screenshotTool.captureWithVariants as any
    ).mock.calls[0];

    expect(captureExtras.diff).toEqual({
      type: "gmsd",
      maxScore: 0.2,
      downsample: 1,
    });
    expect(captureExtras.variants?.mobile?.diff).toEqual({
      type: "pixel",
      threshold: 0.3,
      maxDiffPixels: 10,
    });
  });

  it("reloads the story so story-level args and globals reach the base shot", async () => {
    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
      storybook: { args: { size: "large" }, globals: { locale: "en" } },
    });

    const page = createPage() as any;
    page.goto = vi.fn(async () => {
      await page.exposeFunction.mock.calls[0][1](story.id, {
        args: { label: "Ready" },
        globals: { theme: "dark" },
      });
    });

    const screenshotTool = createScreenshotTool();
    const context = (await plugin.initPage?.(page, screenshotTool as any)) ?? {
      latchMap: new Map(),
    };

    await plugin.execute(createTask(), page, screenshotTool as any, context);

    // The URL discovery built cannot carry options the story had not yet
    // reported, so the story is loaded a second time.
    expect(page.goto).toHaveBeenCalledTimes(2);

    const urlCalls = vi.mocked(buildStorybookIframeUrl).mock.calls;
    expect(urlCalls).toHaveLength(1);
    expect(urlCalls[0]?.[0].args).toEqual({ size: "large", label: "Ready" });
    expect(urlCalls[0]?.[0].globals).toEqual({ locale: "en", theme: "dark" });

    // The reload happens before the freeze / idle / play sequence, so the
    // rebuilt URL is the one that gets captured.
    const [, , capturedUrl] = (screenshotTool.captureWithVariants as any).mock
      .calls[0];
    expect(capturedUrl).toBe(
      vi.mocked(buildStorybookIframeUrl).mock.results[0]?.value,
    );
  });

  it("does not reload a story that sets no args or globals", async () => {
    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
    });

    const page = createPage() as any;
    page.goto = vi.fn(async () => {
      await page.exposeFunction.mock.calls[0][1](story.id, {
        delay: 100,
        args: {},
      });
    });

    const screenshotTool = createScreenshotTool();
    const context = (await plugin.initPage?.(page, screenshotTool as any)) ?? {
      latchMap: new Map(),
    };

    await plugin.execute(createTask(), page, screenshotTool as any, context);

    expect(page.goto).toHaveBeenCalledTimes(1);

    const [, , capturedUrl] = (screenshotTool.captureWithVariants as any).mock
      .calls[0];
    expect(capturedUrl).toBe(createTask().url);
  });

  it("layers variant args and globals over the story-level ones", async () => {
    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
      storybook: { globals: { locale: "en" } },
    });

    const page = createPage() as any;
    page.goto = vi.fn(async () => {
      await page.exposeFunction.mock.calls[0][1](story.id, {
        args: { label: "Ready", size: "large" },
        globals: { theme: "light" },
        variants: [
          {
            id: "dark",
            options: { args: { size: "small" }, globals: { theme: "dark" } },
          },
        ],
      });
    });

    const screenshotTool = createScreenshotTool();
    const context = (await plugin.initPage?.(page, screenshotTool as any)) ?? {
      latchMap: new Map(),
    };

    await plugin.execute(createTask(), page, screenshotTool as any, context);

    // First call is the rebuilt base URL, second is the variant's.
    const [, variantCall] = vi.mocked(buildStorybookIframeUrl).mock.calls;

    // The variant overrides `size` and `theme` and inherits everything else
    // the story and the plugin config asked for.
    expect(variantCall?.[0].args).toEqual({ label: "Ready", size: "small" });
    expect(variantCall?.[0].globals).toEqual({ locale: "en", theme: "dark" });
  });
  it("merges variant globals over the plugin-level globals", async () => {
    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
      storybook: { globals: { theme: "light", locale: "en" } },
    });

    const page = createPage() as any;
    page.goto = vi.fn(async () => {
      await page.exposeFunction.mock.calls[0][1](story.id, {
        variants: [
          { id: "dark", options: { globals: { theme: "dark" } } },
          { id: "high-contrast", options: { globals: { theme: "contrast" } } },
        ],
      });
    });

    const screenshotTool = createScreenshotTool();
    const context = (await plugin.initPage?.(page, screenshotTool as any)) ?? {
      latchMap: new Map(),
    };

    await plugin.execute(createTask(), page, screenshotTool as any, context);

    const urlCalls = vi.mocked(buildStorybookIframeUrl).mock.calls;
    expect(urlCalls).toHaveLength(2);
    const [darkCall, contrastCall] = urlCalls;

    // Each variant overrides `theme` only; `locale` still comes from the
    // plugin config. Without the merge both variants reuse the plugin-level
    // globals and silently capture the same render twice.
    expect(darkCall?.[0].globals).toEqual({ theme: "dark", locale: "en" });
    expect(contrastCall?.[0].globals).toEqual({
      theme: "contrast",
      locale: "en",
    });
  });

  const captureWithParameters = async (
    pluginCrop: unknown,
    parameters: Record<string, unknown>,
  ) => {
    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
      ...(pluginCrop === undefined ? {} : { crop: pluginCrop as any }),
    });

    const page = createPage() as any;
    page.goto = vi.fn(async () => {
      await page.exposeFunction.mock.calls[0][1](story.id, parameters);
    });

    const screenshotTool = createScreenshotTool();
    const context = (await plugin.initPage?.(page, screenshotTool as any)) ?? {
      latchMap: new Map(),
    };

    await plugin.execute(createTask(), page, screenshotTool as any, context);

    const [, , , baseOptions, variantsWithUrls] = (
      screenshotTool.captureWithVariants as any
    ).mock.calls[0];
    return { baseOptions, variantsWithUrls };
  };

  it("leaves crop to the global setting when neither plugin nor story sets it", async () => {
    const { baseOptions } = await captureWithParameters(undefined, {});

    expect(baseOptions.crop).toBeUndefined();
  });

  it("applies the plugin-level crop to every story", async () => {
    const { baseOptions } = await captureWithParameters({ padding: 4 }, {});

    expect(baseOptions.crop).toEqual({ padding: 4 });
  });

  it("lets a story's crop override the plugin's, and a variant's the story's", async () => {
    const { baseOptions, variantsWithUrls } = await captureWithParameters(
      true,
      {
        crop: false,
        variants: [{ id: "cropped", options: { crop: { padding: 0 } } }],
      },
    );

    expect(baseOptions.crop).toBe(false);
    expect(variantsWithUrls[0].options.crop).toEqual({ padding: 0 });
  });

  it("passes a story's scale through, and a variant's over the story's", async () => {
    const { baseOptions, variantsWithUrls } = await captureWithParameters(
      undefined,
      {
        scale: "device",
        variants: [{ id: "css", options: { scale: "css" } }],
      },
    );

    expect(baseOptions.scale).toBe("device");
    expect(variantsWithUrls[0].options.scale).toBe("css");
  });
});

describe("connection timeout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should throw a timeout error when Storybook is unreachable", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(
      new DOMException("Signal timed out.", "TimeoutError"),
    );

    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
    });

    await expect(
      plugin.discover({ connectionTimeout: 20000 } as any),
    ).rejects.toThrow(
      "Connection to Storybook at http://localhost:6006 timed out after 20000ms",
    );
  });

  it("should throw a connection error when fetch fails", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("fetch failed"),
    );

    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
    });

    await expect(
      plugin.discover({ connectionTimeout: 20000 } as any),
    ).rejects.toThrow(
      "Failed to connect to Storybook at http://localhost:6006",
    );
  });

  it("should pass connectionTimeout to AbortSignal.timeout", async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ entries: {} }),
    });

    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
    });

    await plugin.discover({ connectionTimeout: 5000 } as any);

    expect(timeoutSpy).toHaveBeenCalledWith(5000);
    timeoutSpy.mockRestore();
  });
});

describe("cappaPluginStorybook - execute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function createMockPage() {
    return {
      goto: vi.fn().mockResolvedValue(undefined),
      setViewportSize: vi.fn().mockResolvedValue(undefined),
      evaluate: vi.fn().mockResolvedValue(false),
      // Storybook never finishes showing the story: the latch answers first
      waitForFunction: vi.fn(() => new Promise(() => {})),
      on: vi.fn(),
    } as any;
  }

  function makeAutoResolveLatchMap() {
    const _map = new Map<string, any>();
    return {
      set(id: string, latch: { p: Promise<any>; resolve: (v: any) => void }) {
        latch.resolve(undefined);
        _map.set(id, latch);
      },
      get: (id: string) => _map.get(id),
      delete: (id: string) => _map.delete(id),
    };
  }

  it("returns success: false for a new screenshot with no baseline (no comparisonResult)", async () => {
    const mockCaptureWithVariants = vi.fn().mockResolvedValue({
      base: {
        filename: "button--primary.png",
        filepath: "/screenshots/actual/button--primary.png",
        skipped: false,
        comparisonResult: null,
      },
      variants: [],
    });

    const screenshotTool = {
      viewport: { width: 1920, height: 1080 },
      connectionTimeout: 20000,
      captureWithVariants: mockCaptureWithVariants,
    } as any;

    const plugin = cappaPluginStorybook({
      url: "http://localhost:6006",
    });

    const result = await plugin.execute(
      {
        id: "button--primary",
        url: "http://localhost:6006/iframe.html?id=button--primary",
        data: {
          story: {
            id: "button--primary",
            name: "Primary",
            title: "Button",
            kind: "Button",
            story: "Primary",
            type: "story",
          },
        },
      },
      createMockPage(),
      screenshotTool,
      { latchMap: makeAutoResolveLatchMap() as any },
    );

    expect(result).toMatchObject({ success: false, isNew: true });
  });
});
