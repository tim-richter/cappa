import { getConfig } from "@cappa/config";
import { collectScreenshots } from "@cappa/core/internal";
import { getLogger } from "@cappa/logger";
import chalk from "chalk";

import { describeChanges } from "../utils/describeChanges";
import { warnAboutUncaptured } from "../utils/uncaptured";

type StatusOptions = {
  maxRegions?: number;
};

export const status = async (options: StatusOptions = {}) => {
  const logger = getLogger();

  const config = await getConfig();

  const groupedScreenshots = await collectScreenshots(config.outputDir);

  logger.debug(
    "All screenshot information:",
    JSON.stringify(groupedScreenshots, null, 2),
  );

  logger.box({
    title: "Screenshot Status",
    message: `${chalk.yellow("New screenshots:")} ${groupedScreenshots.filter((r) => r.category === "new").length}\n${chalk.red("Deleted screenshots:")} ${groupedScreenshots.filter((r) => r.category === "deleted").length}\n${chalk.green("Changed screenshots:")} ${groupedScreenshots.filter((r) => r.category === "changed").length}\n${chalk.blue("Passed screenshots:")} ${groupedScreenshots.filter((r) => r.category === "passed").length}`,
  });

  const changeLines = describeChanges(groupedScreenshots, {
    maxRegions: options.maxRegions,
  });
  if (changeLines.length > 0) {
    logger.box({
      title: "Changed Screenshots",
      message: changeLines.join("\n"),
    });
  }

  const uncaptured = await warnAboutUncaptured(config.outputDir);

  // An uncaptured baseline is unverified, and a gate must not read that as fine.
  if (
    uncaptured > 0 ||
    groupedScreenshots.some((s) =>
      ["new", "changed", "deleted"].includes(s.category),
    )
  ) {
    process.exitCode = 1;
  }
};
