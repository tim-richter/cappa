import type ScreenshotTool from "../screenshot";

/**
 * One `ScreenshotTool` per entry of `browser.instances`, started and stopped
 * as one. The first is the one plugins discover with.
 */
export class BrowserSet {
  readonly tools: readonly [ScreenshotTool, ...ScreenshotTool[]];

  constructor(tools: readonly [ScreenshotTool, ...ScreenshotTool[]]) {
    this.tools = tools;
  }

  /** Whether any of the browsers went away — see `ScreenshotTool`. */
  get disconnected(): boolean {
    return this.tools.some((tool) => tool.disconnected);
  }

  /**
   * One after the other: browsers sharing a container setting share the
   * container, which the first of them starts and the others reuse.
   */
  async init(): Promise<void> {
    try {
      for (const tool of this.tools) {
        await tool.init();
      }
    } catch (error) {
      if (this.tools.length > 1) {
        await this.close();
      }
      throw error;
    }
  }

  async recycleContexts(): Promise<void> {
    await Promise.all(this.tools.map((tool) => tool.recycleContexts()));
  }

  /** Last first, as the first may own the container the others run in. */
  async close(): Promise<void> {
    for (const tool of [...this.tools].reverse()) {
      await tool.close();
    }
  }
}
