import fsp from "node:fs/promises";
import path from "node:path";
import { toManifestKey } from "./manifest";

/**
 * The baselines the last run established are gone.
 *
 * A baseline without a capture proves nothing by itself: the checkout may be
 * fresh, a filter may have left its task out, or its task may have errored.
 * Approving a deletion removes the baseline, so a run writes down which ones it
 * can vouch for and everything else stays merely uncaptured.
 *
 * Kept inside `actual/` because it only means something next to the captures
 * it was derived from: clearing them, or never checking them out, drops it too.
 * Not a dotfile, which CI artifact uploads tend to leave out.
 */
export const DELETED_FILENAME = "cappa-deleted.json";

const deletedPath = (outputDir: string): string =>
  path.resolve(outputDir, "actual", DELETED_FILENAME);

/**
 * Screenshot names (`toManifestKey`) recorded as deleted. Unreadable means
 * none: the safe answer is the one that removes no baseline.
 */
export const readDeletedBaselines = async (
  outputDir: string,
): Promise<Set<string>> => {
  try {
    const parsed: unknown = JSON.parse(
      await fsp.readFile(deletedPath(outputDir), "utf8"),
    );
    return new Set(
      Array.isArray(parsed)
        ? parsed.filter((name): name is string => typeof name === "string")
        : [],
    );
  } catch {
    return new Set();
  }
};

/** Replace the record. Returns `false` when it could not be written. */
export const writeDeletedBaselines = async (
  outputDir: string,
  filenames: readonly string[],
): Promise<boolean> => {
  const file = deletedPath(outputDir);
  try {
    if (filenames.length === 0) {
      await fsp.rm(file, { force: true });
      return true;
    }
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(
      file,
      `${JSON.stringify(filenames.map(toManifestKey).sort(), null, 2)}\n`,
    );
    return true;
  } catch {
    return false;
  }
};
