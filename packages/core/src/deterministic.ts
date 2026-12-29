import type { BrowserContext } from "playwright-core";

/** `UserConfig.deterministic` as an object. */
export type DeterministicOptions = {
  /**
   * What `Date.now()` and `new Date()` return. Timers and
   * `performance.now()` keep running.
   * @default "2024-01-15T12:00:00.000Z"
   */
  time?: string | number | Date;
  /**
   * Seed for `Math.random()` and `crypto.randomUUID()`. Both restart from it
   * on every page load.
   * @default 1
   */
  seed?: number;
};

/** See `UserConfig.deterministic`. */
export type DeterministicSetting = boolean | DeterministicOptions;

export type ResolvedDeterministic = { time: number; seed: number };

export const DEFAULT_DETERMINISTIC_TIME = "2024-01-15T12:00:00.000Z";
export const DEFAULT_DETERMINISTIC_SEED = 1;

/** Validate `deterministic` and fill in its defaults, or `null` when off. */
export function resolveDeterministic(
  setting: DeterministicSetting | undefined,
): ResolvedDeterministic | null {
  if (setting === undefined || setting === false) return null;
  if (setting !== true && (typeof setting !== "object" || !setting)) {
    throw new Error(
      "Invalid config: deterministic must be a boolean or an object.",
    );
  }
  const options = setting === true ? {} : setting;

  const time = new Date(options.time ?? DEFAULT_DETERMINISTIC_TIME).getTime();
  if (Number.isNaN(time)) {
    throw new Error(
      `Invalid config: deterministic.time is not a valid date (got ${JSON.stringify(options.time)}).`,
    );
  }

  const seed = options.seed ?? DEFAULT_DETERMINISTIC_SEED;
  if (typeof seed !== "number" || !Number.isSafeInteger(seed)) {
    throw new Error("Invalid config: deterministic.seed must be an integer.");
  }

  return { time, seed };
}

/**
 * Runs in the page, before any of its scripts: replace `Math.random()` and
 * `crypto.randomUUID()` with a seeded generator (mulberry32).
 *
 * `crypto.getRandomValues()` is left alone — it backs real cryptography.
 */
export function seedRandomness(seed: number): void {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Math.random = next;

  // Absent outside secure contexts; a page must not see it appear.
  if (typeof globalThis.crypto?.randomUUID === "function") {
    const randomUUID = () =>
      "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
        (
          Number(c) ^
          (Math.floor(next() * 256) & (15 >> (Number(c) / 4)))
        ).toString(16),
      ) as ReturnType<Crypto["randomUUID"]>;
    Object.defineProperty(globalThis.crypto, "randomUUID", {
      value: randomUUID,
      configurable: true,
      writable: true,
    });
  }
}

/** Freeze the clock and seed randomness for every page of `context`. */
export async function applyDeterministic(
  context: BrowserContext,
  { time, seed }: ResolvedDeterministic,
): Promise<void> {
  // `setFixedTime` rather than `install`: only `Date` stands still, so the
  // waits for a settled page, which time themselves in the page, still work.
  await context.clock.setFixedTime(time);
  await context.addInitScript(seedRandomness, seed);
}
