import { getConfig } from "@cappa/config";
import type { Screenshot } from "@cappa/core";
import { collectScreenshots, ScreenshotFileSystem } from "@cappa/core";
import { getLogger } from "@cappa/logger";
import { warnAboutUncaptured } from "../utils/uncaptured";

export const approve = async (options: { filter?: string[] }) => {
  const logger = getLogger();

  const config = await getConfig();

  logger.start("Approving screenshots...");

  const fileSystem = new ScreenshotFileSystem(config.outputDir);

  // Lists a baseline as `deleted` only when a run established that it is gone,
  // which is what makes approving it — removing the baseline — safe.
  let screenshotsToApprove = await collectScreenshots(config.outputDir);
  await warnAboutUncaptured(config.outputDir);

  if (screenshotsToApprove.length === 0) {
    logger.warn("Nothing to approve. Run `cappa capture` first.");
    return;
  }

  const filters =
    options.filter?.map((filter: string) => filter.toLowerCase()) ?? [];

  if (filters.length > 0) {
    logger.debug(
      `Filtering actual screenshots by filter: ${filters.join(", ")}`,
    );

    screenshotsToApprove = filterScreenshots(screenshotsToApprove, filters);

    if (screenshotsToApprove.length === 0) {
      logger.warn("No screenshots matched the provided filter(s)");
      return;
    }
  }

  await fileSystem.approveScreenshots(screenshotsToApprove, config.diff);

  if (filters.length > 0) {
    logger.success(
      `${screenshotsToApprove.length} screenshot(s) approved (filtered)`,
    );
  } else {
    logger.success("All screenshots approved");
  }
};

export const filterScreenshots = (
  screenshots: Screenshot[],
  filters: string[],
) => {
  return screenshots.filter((screenshot) => {
    return filters.some((filter: string) => {
      const nameMatches = screenshot.name.toLowerCase().includes(filter);
      const pathMatches =
        "actualPath" in screenshot &&
        screenshot.actualPath?.toLowerCase().includes(filter);
      return nameMatches || pathMatches;
    });
  });
};
