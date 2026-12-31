import fs from "node:fs";
import gmsd, { type GmsdOptions } from "@blazediff/gmsd";
import { getLogger } from "@cappa/logger";
import { padToCommonCanvas } from "../features/png/canvas";
import { PNG } from "../features/png/png";
import type { DiffConfigGMSD } from "../types";

/** The highest score that passes, unless `maxScore` says otherwise. */
export const DEFAULT_GMSD_MAX_SCORE = 0.05;

export type CompareOptions = Pick<GmsdOptions, "downsample" | "c">;

export interface CompareResult {
  gmsd: number;
  diffBuffer?: Buffer; // PNG buffer of the diff image
  passed: boolean; // Whether the comparison passed based on `maxScore`
  error?: string; // Error message if the comparison failed
  /**
   * Whether the images have different sizes. Both are then scored on a canvas
   * padded to the larger width and height (anchored top-left, each with its
   * own edge colour), and the comparison never passes.
   */
  differentSizes?: boolean;
}

/**
 * Compare two PNG images and return the difference
 * @param image1 - Baseline (expected) image (file path or Buffer)
 * @param image2 - Current (actual) image (file path or Buffer)
 * @param withDiff - Whether to create a diff image
 * @param options - Comparison options
 * @returns Comparison result
 */
export async function compareImagesGMSD(
  image1: string | Buffer,
  image2: string | Buffer,
  withDiff: boolean = false,
  options: DiffConfigGMSD = {},
): Promise<CompareResult> {
  // Load both PNGs in parallel with sharp for better performance
  const [loaded1, loaded2] = await Promise.all([
    loadPNG(image1),
    loadPNG(image2),
  ]);

  // A size change is still scored, on a shared canvas, so it gets a diff image
  // showing where the images diverge rather than a bare `Infinity`.
  const differentSizes =
    loaded1.width !== loaded2.width || loaded1.height !== loaded2.height;
  const { expected, actual, width, height } = differentSizes
    ? padToCommonCanvas(loaded1, loaded2)
    : {
        expected: loaded1,
        actual: loaded2,
        width: loaded1.width,
        height: loaded1.height,
      };

  const diff = withDiff ? PNG.create(width, height) : undefined;

  try {
    const result = gmsd(expected, actual, {
      downsample: options.downsample ?? 0,
      c: options.c ?? 170,
      output: diff,
    });
    if (result.kind !== "compared") {
      throw new Error("Images have different sizes");
    }
    const { score } = result;

    // Convert diff image to buffer
    const diffBuffer = diff
      ? await annotateDiffImage(diff, options).toBuffer()
      : undefined;

    if (differentSizes) {
      return { gmsd: score, diffBuffer, passed: false, differentSizes: true };
    }

    return {
      gmsd: score,
      diffBuffer,
      passed: score <= (options.maxScore ?? DEFAULT_GMSD_MAX_SCORE),
    };
  } catch (error) {
    getLogger().error((error as Error).message || "Unknown error");

    return {
      gmsd: Infinity,
      passed: false,
      error: (error as Error).message || "Unknown error",
    };
  }
}

/**
 * Load a PNG image from file path or Buffer
 */
async function loadPNG(source: string | Buffer): Promise<PNG> {
  return PNG.load(source);
}

function annotateDiffImage(image: PNG, options: DiffConfigGMSD) {
  image.setMetadata("cappa.diff.algorithm", "gmsd");

  for (const [key, value] of Object.entries(options)) {
    if (value === undefined) {
      continue;
    }

    image.setMetadata(`cappa.diff.${key}`, String(value));
  }

  return image;
}

/**
 * Save a comparison result diff image to file
 * @param result - Comparison result containing diffBuffer
 * @param outputPath - Path to save the diff image
 */
export function saveDiffImage(result: CompareResult, outputPath: string): void {
  if (!result.diffBuffer) {
    throw new Error("No diff buffer available in comparison result");
  }

  fs.writeFileSync(outputPath, result.diffBuffer);
}

/**
 * Quick comparison function that returns only pass/fail
 * @param image1 - Baseline (expected) image (file path or Buffer)
 * @param image2 - Current (actual) image (file path or Buffer)
 * @param options - Comparison options
 * @returns Whether the images match
 */
export async function imagesMatchGMSD(
  image1: string | Buffer,
  image2: string | Buffer,
  options: DiffConfigGMSD = {},
): Promise<boolean> {
  const result = await compareImagesGMSD(image1, image2, false, options);

  return result.passed;
}
