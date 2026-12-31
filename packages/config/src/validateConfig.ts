import type {
  BrowserConfig,
  BrowserInstance,
  ContentCropOptions,
  DeterministicOptions,
  DiffConfig,
  DiffConfigGMSD,
  UserConfig,
  Viewport,
  WebServerConfig,
} from "@cappa/core";

/**
 * The options of `T`, each with those of its own value or `true` for "do not
 * look inside". Typed against the config's types, so an option added there
 * does not compile until it is listed here.
 */
type Known<T> = Record<keyof Required<T>, true | Options>;
type Options = { readonly [option: string]: true | Options };

const viewport = { width: true, height: true } satisfies Known<Viewport>;

const options: Options = {
  outputDir: true,
  // Options of the other `type` are ignored rather than wrong, so switching
  // the type does not mean rewriting the block.
  diff: {
    type: true,
    threshold: true,
    includeAA: true,
    fastBufferCheck: true,
    maxDiffPixels: true,
    maxDiffPercentage: true,
    interpret: true,
    maxScore: true,
    downsample: true,
    c: true,
  } satisfies Known<DiffConfig & DiffConfigGMSD & { type: unknown }>,
  retries: true,
  concurrency: true,
  logConsoleEvents: true,
  connectionTimeout: true,
  plugins: true,
  webServer: {
    command: true,
    url: true,
    reuseExistingServer: true,
    timeout: true,
    cwd: true,
    env: true,
  } satisfies Known<WebServerConfig>,
  onFail: true,
  screenshot: {
    fullPage: true,
    viewport,
    crop: { root: true, padding: true } satisfies Known<ContentCropOptions>,
    scale: true,
  } satisfies Known<NonNullable<UserConfig["screenshot"]>>,
  deterministic: {
    time: true,
    seed: true,
  } satisfies Known<DeterministicOptions>,
  browser: {
    provider: true,
    headless: true,
    instances: {
      browser: true,
      provider: true,
    } satisfies Known<BrowserInstance>,
  } satisfies Known<BrowserConfig>,
  review: {
    theme: true,
    port: true,
    browserIdleTimeout: true,
  } satisfies Known<NonNullable<UserConfig["review"]>>,
} satisfies Known<UserConfig>;

/** Edits between `a` and `b`; two swapped letters, the usual typo, are one. */
const distance = (a: string, b: string): number => {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  const at = (i: number, j: number) => rows[i]?.[j] ?? Number.POSITIVE_INFINITY;

  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    rows.push(row);
    for (let j = 1; j <= b.length; j++) {
      const swapped = a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      row.push(
        Math.min(
          at(i - 1, j) + 1,
          at(i, j - 1) + 1,
          at(i - 1, j - 1) + (a[i - 1] === b[j - 1] ? 0 : 1),
          i > 1 && j > 1 && swapped ? at(i - 2, j - 2) + 1 : Infinity,
        ),
      );
    }
  }
  return at(a.length, b.length);
};

/** The option `unknown` was probably meant to be, if one is close enough. */
const suggest = (unknown: string, known: string[]): string | undefined => {
  // Nearly every short name is one edit from another.
  if (unknown.length < 4) return undefined;

  const [best] = known
    .map((option) => ({
      option,
      edits: distance(unknown.toLowerCase(), option.toLowerCase()),
    }))
    .filter(({ edits }) => edits <= Math.max(1, Math.floor(unknown.length / 4)))
    .sort((a, b) => a.edits - b.edits);
  return best?.option;
};

const findUnknown = (value: unknown, known: Options, at = ""): string[] => {
  if (Array.isArray(value)) {
    return value.flatMap((entry, i) =>
      findUnknown(entry, known, `${at}[${i}]`),
    );
  }
  if (typeof value !== "object" || value === null) {
    return [];
  }

  return Object.entries(value).flatMap(([option, inner]) => {
    const name = at ? `${at}.${option}` : option;
    if (Object.hasOwn(known, option)) {
      const nested = known[option];
      return typeof nested === "object" ? findUnknown(inner, nested, name) : [];
    }
    const meant = suggest(option, Object.keys(known));
    return [
      `unknown option "${name}"${meant ? `, did you mean "${meant}"?` : ""}`,
    ];
  });
};

/**
 * Reject options cappa does not have, and counts that make no sense.
 *
 * A misspelled option used to be ignored: `treshold: 0` left the default in
 * place, and nobody noticed until a regression got through. Everything found is
 * reported at once.
 */
export const validateConfig = (config: UserConfig): void => {
  const problems = findUnknown(config, options);

  for (const [option, minimum] of [
    ["retries", 0],
    ["concurrency", 1],
  ] as const) {
    const value = config[option];
    if (
      value !== undefined &&
      (!Number.isInteger(value) || (value as number) < minimum)
    ) {
      problems.push(
        `"${option}" must be a whole number of at least ${minimum}, got ${JSON.stringify(value) ?? String(value)}`,
      );
    }
  }

  // Not ignored like the other pixel options: this one used to be the limit of
  // gmsd too, and a config that still sets it would run on the default.
  const diff: { type?: string; threshold?: number } | undefined = config.diff;
  if (diff?.type === "gmsd" && diff.threshold !== undefined) {
    problems.push(
      '"diff.threshold" only applies to type "pixel"; for "gmsd" it is now called "diff.maxScore"',
    );
  }

  if (problems.length > 0) {
    throw new Error(
      `Invalid cappa.config.ts:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`,
    );
  }
};
