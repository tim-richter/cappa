import path from "node:path";

/** One or more patterns; what any of them matches is selected. */
export type Filter = string | string[];

const GLOB_CHARACTERS = /[*?[\]{}]/;

/**
 * The `items` that `filter` selects. The one matcher behind every `--filter`,
 * so a pattern means the same wherever it is typed.
 *
 * Each pattern is tried, ignoring case, as
 *
 * 1. an exact match, which selects nothing else: an id copied from a report
 *    must not drag in every task whose id happens to contain it
 * 2. a glob, when it contains glob characters
 * 3. a part of a key
 *
 * An empty pattern selects nothing. It is an unset variable far more often than
 * a wish for everything, and `approve` would act on that.
 */
export const matchFilter = <T>(
  items: readonly T[],
  filter: Filter,
  keysOf: (item: T) => readonly (string | undefined)[],
): T[] => {
  const keyed = items.map((item) => ({
    item,
    keys: keysOf(item).flatMap((key) => (key ? [key.toLowerCase()] : [])),
  }));
  const selected = new Set<T>();

  for (const raw of [filter].flat()) {
    const pattern = raw.trim().toLowerCase();
    if (!pattern) continue;

    const select = (matches: (key: string) => boolean) => {
      const found = keyed.filter(({ keys }) => keys.some(matches));
      for (const { item } of found) selected.add(item);
      return found.length > 0;
    };

    if (select((key) => key === pattern)) continue;
    select(
      GLOB_CHARACTERS.test(pattern)
        ? (key) => path.matchesGlob(key, pattern)
        : (key) => key.includes(pattern),
    );
  }

  return items.filter((item) => selected.has(item));
};
