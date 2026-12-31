import { getConfig } from "@cappa/config";
import type { Screenshot } from "@cappa/core";
import {
  collectScreenshots,
  matchFilter,
  ScreenshotFileSystem,
} from "@cappa/core/internal";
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

  const { filter } = options;

  if (filter) {
    logger.debug(`Filtering screenshots by: ${filter.join(", ")}`);

    screenshotsToApprove = filterScreenshots(screenshotsToApprove, filter);

    if (screenshotsToApprove.length === 0) {
      logger.error(`No screenshot matches --filter ${filter.join(" ")}`);
      process.exitCode = 1;
      return;
    }
  }

  await fileSystem.approveScreenshots(screenshotsToApprove, config.diff);

  if (filter) {
    logger.success(
      `${screenshotsToApprove.length} screenshot(s) approved (filtered)`,
    );
  } else {
    logger.success("All screenshots approved");
  }
};

/**
 * By name and by task: the filter of a capture then approves what it captured,
 * variants included.
 */
export const filterScreenshots = (
  screenshots: Screenshot[],
  filter: string[],
): Screenshot[] =>
  matchFilter(
    screenshots,
    filter.map((pattern) => pattern.replace(/\.png$/i, "")),
    ({ name, taskId }) => [name, taskId],
  );
