/** What `WarmBrowser` keeps warm: a `ScreenshotTool`, or a `BrowserSet`. */
export type Warmable = {
  init(): Promise<unknown>;
  recycleContexts(): Promise<void>;
  close(): Promise<void>;
  readonly disconnected?: boolean;
};

export type WarmBrowserOptions<T extends Warmable> = {
  /** Builds what to start, un-initialised. Called once per cold start. */
  create: () => T;
  /**
   * How long the browser may sit unused before it is shut down.
   * `0` disables warm reuse entirely (close immediately after each release).
   * @default 300_000 (5 minutes)
   */
  idleTimeoutMs?: number;
  /**
   * Called whenever the browser shuts down — idle eviction and `close()`
   * alike. Whatever only makes sense while a browser is warm (the app under
   * test, started for it) goes down with it.
   */
  onShutdown?: () => Promise<void>;
};

/**
 * Keeps a Playwright browser alive between capture runs.
 *
 * Interactively, a cold Chromium start on every "Capture" click is the
 * difference between a snappy tool and a sluggish one — but a browser left
 * running forever is a memory leak, so it is evicted after an idle period.
 *
 * Contexts are recycled on every acquire after the first, because a warm
 * browser's pages carry cookies, storage and scroll position from the previous
 * run and a screenshot taken against leaked state is not the screenshot the CLI
 * would have taken.
 */
export class WarmBrowser<T extends Warmable> {
  private readonly createTool: () => T;
  private readonly idleTimeoutMs: number;
  private readonly onShutdown: (() => Promise<void>) | undefined;

  private tool: T | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private inUse = false;
  private closed = false;
  /** Outstanding `hold()` leases. While any is held, eviction is suspended. */
  private holds = 0;
  /** Serializes acquire/close so concurrent callers cannot race the browser. */
  private pending: Promise<unknown> = Promise.resolve();

  constructor(options: WarmBrowserOptions<T>) {
    this.createTool = options.create;
    this.idleTimeoutMs = options.idleTimeoutMs ?? 300_000;
    this.onShutdown = options.onShutdown;
  }

  /** True while a browser process is alive. */
  get isWarm(): boolean {
    return this.tool !== null;
  }

  /**
   * Get it ready to use, starting or reusing the browser.
   * Always pair with `release()`.
   */
  async acquire(): Promise<T> {
    return this.serialize(async () => {
      if (this.closed) {
        throw new Error("WarmBrowser has been closed");
      }

      this.cancelIdleTimer();
      this.inUse = true;

      if (this.tool?.disconnected === true) {
        // The browser went away while warm — typically a remote Playwright
        // server whose container restarted. Handing it out would fail the run
        // on its first page, so start over with a fresh one.
        const dead = this.tool;
        this.tool = null;
        try {
          await dead.close();
        } catch {
          // Already gone; nothing left to tear down.
        }
      }

      if (this.tool) {
        // Reused browser: give the run a clean set of contexts.
        await this.tool.recycleContexts();
        return this.tool;
      }

      const tool = this.createTool();
      await tool.init();
      this.tool = tool;
      return tool;
    });
  }

  /**
   * Hand the browser back. It stays warm until the idle timeout elapses.
   */
  release(): void {
    this.inUse = false;

    if (this.closed || !this.tool) {
      return;
    }

    // A lease outranks the idle policy in both directions, including
    // `idleTimeoutMs: 0` — the CLI's one-shot setting, which watch mode
    // otherwise turns into a cold Chromium start on every save.
    if (this.holds > 0) {
      this.cancelIdleTimer();
      return;
    }

    if (this.idleTimeoutMs <= 0) {
      void this.close();
      return;
    }

    this.startIdleTimer();
  }

  /**
   * Suspend idle eviction until the returned function is called.
   *
   * Held by an active watch session. Without it, `WarmBrowser` closes the
   * browser between saves during a coffee break and the next save pays full
   * start-up — which is the entire premise of watch mode, defeated by its own
   * idle handling.
   */
  hold(): () => void {
    this.holds += 1;
    this.cancelIdleTimer();

    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      this.holds -= 1;

      // Back to the normal idle policy for a browser nobody is using.
      if (this.holds === 0 && !this.inUse) {
        this.release();
      }
    };
  }

  /** True while at least one lease suspends idle eviction. */
  get isHeld(): boolean {
    return this.holds > 0;
  }

  /** Shut the browser down now. Safe to call repeatedly. */
  async close(): Promise<void> {
    this.closed = true;
    this.cancelIdleTimer();

    await this.serialize(async () => {
      const tool = this.tool;
      this.tool = null;
      this.inUse = false;

      try {
        if (tool) {
          await tool.close();
        }
      } finally {
        await this.onShutdown?.();
      }
    });
  }

  private startIdleTimer(): void {
    this.cancelIdleTimer();

    const timer = setTimeout(() => {
      this.idleTimer = null;
      if (this.inUse || this.closed || this.holds > 0 || !this.tool) {
        return;
      }

      void this.evict();
    }, this.idleTimeoutMs);

    // Never let an idle browser keep the process alive.
    if (typeof (timer as { unref?: () => void }).unref === "function") {
      (timer as { unref: () => void }).unref();
    }

    this.idleTimer = timer;
  }

  private cancelIdleTimer(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  /** Shut the browser down but stay usable — the next acquire starts cold. */
  private async evict(): Promise<void> {
    await this.serialize(async () => {
      if (this.inUse || this.closed || this.holds > 0) {
        return;
      }

      const tool = this.tool;
      this.tool = null;

      try {
        if (tool) {
          await tool.close();
        }
      } finally {
        await this.onShutdown?.();
      }
    });
  }

  private serialize<T>(work: () => Promise<T>): Promise<T> {
    const next = this.pending.then(work, work);
    // Keep the chain alive even when a caller's promise rejects.
    this.pending = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
}
