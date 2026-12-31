import { glob } from "node:fs/promises";
import path from "node:path";
import { freshAgentReview, readAgentReviewIndex } from "../agent/reviewIndex";
import { getDeletedScreenshots } from "../runner/tasks";
import type { Screenshot } from "../types";
import { readDeletedBaselines } from "./deletedBaselines";
import { groupScreenshots } from "./groupScreenshots";
import { readCaptureManifest, toManifestKey } from "./manifest";

const listPngs = async (dir: string): Promise<string[]> =>
  Array.fromAsync(await glob(path.resolve(dir, "**/*.png")));

/**
 * Read the `actual/`, `expected/` and `diff/` directories of `outputDir` and
 * group them into the screenshot representations used by the CLI commands
 * (including the diff metadata sidecar with the optional interpretation).
 *
 * The capture manifest is folded in here so every consumer — the CLI, the
 * server, the review UI — sees the same `taskId`, and so a screenshot captured
 * before manifests existed simply has none rather than a wrong one. The last
 * `cappa agent check` verdict is folded in the same way, as `review`, while it
 * still describes the images on disk.
 *
 * A baseline without a capture is only listed, as `deleted`, when the last run
 * established that its screenshot is gone — see `listUncapturedBaselines` for
 * the rest.
 */
export const collectScreenshots = async (
  outputDir: string,
): Promise<Screenshot[]> => {
  const [
    actualScreenshots,
    expectedScreenshots,
    diffScreenshots,
    manifest,
    reviewIndex,
    deletedBaselines,
  ] = await Promise.all([
    listPngs(path.resolve(outputDir, "actual")),
    listPngs(path.resolve(outputDir, "expected")),
    listPngs(path.resolve(outputDir, "diff")),
    readCaptureManifest(outputDir),
    readAgentReviewIndex(outputDir),
    readDeletedBaselines(outputDir),
  ]);

  const grouped = await groupScreenshots(
    actualScreenshots,
    expectedScreenshots,
    diffScreenshots,
    outputDir,
  );
  const screenshots = grouped.filter(
    (screenshot) =>
      screenshot.category !== "deleted" ||
      deletedBaselines.has(toManifestKey(screenshot.name)),
  );

  return Promise.all(
    screenshots.map(async (screenshot) => {
      const origin = manifest.screenshots[screenshot.name];
      const withOrigin: Screenshot = origin
        ? { ...screenshot, taskId: origin.taskId, plugin: origin.plugin }
        : screenshot;

      if (withOrigin.category !== "changed" || !reviewIndex) {
        return withOrigin;
      }

      const review = await freshAgentReview(reviewIndex, outputDir, withOrigin);
      return review ? { ...withOrigin, review } : withOrigin;
    }),
  );
};

/**
 * Names of baselines that were not captured, without the last run having
 * established that they are gone: a fresh checkout, a filtered run, a task
 * that errored. Nothing can be said about them until they are captured.
 */
export const listUncapturedBaselines = async (
  outputDir: string,
): Promise<string[]> => {
  const [withoutCapture, deletedBaselines] = await Promise.all([
    getDeletedScreenshots(outputDir),
    readDeletedBaselines(outputDir),
  ]);
  return withoutCapture
    .map(toManifestKey)
    .filter((name) => !deletedBaselines.has(name));
};
