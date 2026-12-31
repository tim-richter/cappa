import { listUncapturedBaselines } from "@cappa/core/internal";
import { getLogger } from "@cappa/logger";

const SHOWN = 3;

/**
 * Warn about baselines nothing can be said about: no capture, and no run that
 * established the screenshot is gone. Returns how many there are.
 */
export const warnAboutUncaptured = async (
  outputDir: string,
): Promise<number> => {
  const names = (await listUncapturedBaselines(outputDir)).sort();
  if (names.length === 0) {
    return 0;
  }

  const more = names.length - SHOWN;
  getLogger().warn(
    `${names.length} baseline(s) have no capture and were left alone: ${names.slice(0, SHOWN).join(", ")}${more > 0 ? ` and ${more} more` : ""}. ` +
      "They were not captured yet, or their task failed. Run `cappa capture` without a filter to compare them.",
  );
  return names.length;
};
