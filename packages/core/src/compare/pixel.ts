import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  diff as blazediff,
  type NativeDiffOptions,
  type NativeInput,
} from "@blazediff/core-native";
import { type InterpretResult, interpret } from "@blazediff/interpret-native";
import { getLogger } from "@cappa/logger";
import { type CommonCanvas, padToCommonCanvas } from "../features/png/canvas";
import { withoutEnvironment } from "../features/png/environment";
import { PNG } from "../features/png/png";
import {
  injectTextMetadata,
  isValidPngSignature,
  readIhdrDimensions,
} from "../features/png/util";
import type { DiffConfig } from "../types";

export interface CompareResult {
  numDiffPixels: number;
  totalPixels: number;
  percentDifference: number;
  diffBuffer?: Buffer; // PNG buffer of the diff image
  passed: boolean; // Whether the comparison passed based on threshold
  error?: string; // Error message if the comparison failed
  /**
   * Whether the images have different sizes.
   *
   * When they do, both are compared on a canvas padded to the larger width
   * and height (anchored top-left, each padded with its own background), so
   * the pixel counts, the diff image and the interpretation still describe
   * what changed. Such a comparison never passes, even with no differing
   * pixels — the size change is itself the finding.
   */
  differentSizes: boolean;
  /** Both images' own dimensions — set when `differentSizes` is. */
  dimensions?: {
    expected: { width: number; height: number };
    actual: { width: number; height: number };
  };
  interpretation?: InterpretResult; // Structured diff analysis (when `interpret` is enabled)
}

function assertPngSignature(buffer: Buffer): void {
  if (!isValidPngSignature(buffer)) {
    throw new Error("Invalid PNG buffer: missing PNG signature");
  }
}

async function readImage(source: string | Buffer): Promise<Buffer> {
  if (typeof source === "string") return fsp.readFile(source);

  assertPngSignature(source);
  return source;
}

function matchResult(totalPixels: number): CompareResult {
  return {
    numDiffPixels: 0,
    totalPixels,
    percentDifference: 0,
    diffBuffer: undefined,
    passed: true,
    differentSizes: false,
  };
}

/**
 * blazediff's `antialiasing` option for a Cappa diff config.
 *
 * The two are opposites: `antialiasing: true` detects anti-aliased pixels and
 * leaves them out of the count, `includeAA: true` counts them.
 */
export const toNativeAntialiasing = (
  config: Pick<DiffConfig, "includeAA"> | undefined,
): boolean => !(config?.includeAA ?? false);

/**
 * blazediff writes uncompressed PNGs by default, which makes the diff of a
 * full-page screenshot tens of megabytes. Level 1 is about 100x smaller in
 * practice and no slower overall, since there is far less to write and read.
 */
const DIFF_COMPRESSION = 1;

type DiffRun = {
  numDiffPixels: number;
  percentDifference: number;
  /** The diff image — only when asked for and the images differ. */
  diffBuffer?: Buffer;
};

/** Run blazediff on two images of the same size. */
async function runDiff(
  expected: NativeInput,
  actual: NativeInput,
  withDiff: boolean,
  options: DiffConfig,
): Promise<DiffRun> {
  // The diff goes through a file rather than memory: blazediff draws and
  // encodes a file only when the images differ, so a passing screenshot costs
  // no more than a count.
  const outputDir = withDiff
    ? await fsp.mkdtemp(path.join(os.tmpdir(), "cappa-pxl-"))
    : undefined;

  try {
    const nativeOptions: NativeDiffOptions = {
      threshold: options.threshold,
      antialiasing: toNativeAntialiasing(options),
    };
    const outputPath = outputDir && path.join(outputDir, "diff.png");
    if (outputPath) {
      nativeOptions.output = {
        path: outputPath,
        compression: DIFF_COMPRESSION,
      };
    }

    const result = await blazediff(expected, actual, nativeOptions);
    if (result.kind === "io-error") throw new Error(result.message);
    if (result.kind === "dimension-mismatch") {
      throw new Error("Images have different sizes");
    }

    return {
      numDiffPixels: result.count,
      percentDifference: result.percentage,
      diffBuffer:
        outputPath && !result.identical
          ? injectTextMetadata(
              await fsp.readFile(outputPath),
              diffMetadataFor(options),
            )
          : undefined,
    };
  } finally {
    if (outputDir) {
      await fsp.rm(outputDir, { recursive: true, force: true }).catch(() => {
        // ignore cleanup errors
      });
    }
  }
}

/**
 * Compare two PNG images and return the difference
 * @param image1 - Baseline (expected) image (file path or Buffer)
 * @param image2 - Current (actual) image (file path or Buffer). Order matters
 *   for `interpret`: content only in `image2` is reported as an addition.
 * @param withDiff - Whether to create a diff image
 * @param options - Comparison options
 * @returns Comparison result
 */
export async function compareImages(
  image1: string | Buffer,
  image2: string | Buffer,
  withDiff: boolean = false,
  options: DiffConfig = {},
): Promise<CompareResult> {
  const [expected, actual] = await Promise.all([
    readImage(image1),
    readImage(image2),
  ]);

  if (
    (options.fastBufferCheck ?? true) &&
    withoutEnvironment(expected).equals(withoutEnvironment(actual))
  ) {
    assertPngSignature(expected);
    const { width, height } = await readIhdrDimensions(expected);
    return matchResult(width * height);
  }

  let differentSizes = false;
  try {
    const [expectedSize, actualSize] = await Promise.all([
      readIhdrDimensions(expected),
      readIhdrDimensions(actual),
    ]);
    differentSizes =
      expectedSize.width !== actualSize.width ||
      expectedSize.height !== actualSize.height;

    if (differentSizes) {
      return await compareOnCommonCanvas(expected, actual, withDiff, options);
    }

    const totalPixels = expectedSize.width * expectedSize.height;
    const run = await runDiff(expected, actual, withDiff, options);
    if (run.numDiffPixels === 0) return matchResult(totalPixels);

    return {
      ...run,
      totalPixels,
      passed: isPassed(run.percentDifference, run.numDiffPixels, options),
      differentSizes: false,
      interpretation:
        options.interpret && withDiff
          ? await interpretBestEffort(expected, actual, options)
          : undefined,
    };
  } catch (error) {
    const message = (error as Error).message || "Unknown error";
    getLogger().error(message);

    return {
      numDiffPixels: 0,
      totalPixels: 0,
      percentDifference: 0,
      passed: false,
      differentSizes,
      error: message,
    };
  }
}

function diffMetadataFor(options: DiffConfig): Record<string, string> {
  const diffMetadata: Record<string, string> = {
    "cappa.diff.algorithm": "pixel",
  };
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined) {
      diffMetadata[`cappa.diff.${key}`] = String(value);
    }
  }
  return diffMetadata;
}

/**
 * The diff for a size change whose padded images match: only background was
 * added or removed. blazediff writes nothing for a match, so this draws one in
 * the same spirit — the image faded out, with the area only one of the two
 * images covers tinted — rather than leave the reviewer a placeholder.
 */
function renderSizeOnlyDiff(
  paddedActual: PNG,
  dimensions: CommonCanvas["dimensions"],
): PNG {
  const image = PNG.create(paddedActual.width, paddedActual.height);
  const sharedWidth = Math.min(
    dimensions.expected.width,
    dimensions.actual.width,
  );
  const sharedHeight = Math.min(
    dimensions.expected.height,
    dimensions.actual.height,
  );

  const source = paddedActual.data;
  const data = image.data;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const i = (y * image.width + x) * 4;
      const gray =
        0.299 * (source[i] ?? 0) +
        0.587 * (source[i + 1] ?? 0) +
        0.114 * (source[i + 2] ?? 0);
      const faded = 255 + ((gray - 255) * 0.1 * (source[i + 3] ?? 0)) / 255;
      const outside = x >= sharedWidth || y >= sharedHeight;
      data[i] = outside ? 255 : faded;
      data[i + 1] = outside ? faded * 0.75 : faded;
      data[i + 2] = outside ? faded * 0.75 : faded;
      data[i + 3] = 255;
    }
  }

  return image;
}

async function interpretBestEffort(
  expected: Buffer,
  actual: Buffer,
  options: DiffConfig,
): Promise<InterpretResult | undefined> {
  try {
    return await interpret(expected, actual, undefined, {
      source: "pixel",
      threshold: options.threshold,
      antialiasing: toNativeAntialiasing(options),
    });
  } catch {
    // Interpretation is best-effort; don't fail the comparison.
    return undefined;
  }
}

/**
 * Compare two images of different sizes on a shared canvas.
 *
 * blazediff refuses a size mismatch outright (`dimension-mismatch`), which used to
 * leave a changed screenshot with no pixel count, no diff image and no
 * regions — exactly the screenshots where something grew or shrank and a
 * reviewer most needs to see where. Padding both to the larger width and
 * height keeps every pixel at its original coordinates, so the diff, the
 * interpretation's region boxes and the review UI all line up with the
 * top-left of either image.
 */
async function compareOnCommonCanvas(
  expectedImage: Buffer,
  actualImage: Buffer,
  withDiff: boolean,
  options: DiffConfig,
): Promise<CompareResult> {
  const { expected, actual, width, height, dimensions } = padToCommonCanvas(
    ...(await Promise.all([PNG.load(expectedImage), PNG.load(actualImage)])),
  );

  const run = await runDiff(expected, actual, withDiff, options);
  const matched = run.numDiffPixels === 0;

  let interpretation: InterpretResult | undefined;
  if (matched && withDiff) {
    const image = renderSizeOnlyDiff(actual, dimensions);
    image.replaceMetadata(diffMetadataFor(options));
    run.diffBuffer = await image.toBuffer();
  } else if (options.interpret && withDiff) {
    // interpret only reads encoded images.
    interpretation = await interpretBestEffort(
      ...(await Promise.all([expected.toBuffer(), actual.toBuffer()])),
      options,
    );
  }

  return {
    ...run,
    totalPixels: width * height,
    passed: false,
    differentSizes: true,
    dimensions,
    interpretation,
  };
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
 * @param image2 - Current (actual) image (file path or Buffer). Order matters
 *   for `interpret`: content only in `image2` is reported as an addition.
 * @param options - Comparison options
 * @returns Whether the images match
 */
export async function imagesMatch(
  image1: string | Buffer,
  image2: string | Buffer,
  options: DiffConfig = {},
): Promise<boolean> {
  const result = await compareImages(image1, image2, false, options);

  return result.passed;
}

/**
 * Check if the comparison passed based on the options
 * @param percentDifference - Percentage difference between the images
 * @param numDiffPixels - Number of different pixels
 * @param options - Comparison options
 * @returns Whether the comparison passed
 */
const isPassed = (
  percentDifference: number,
  numDiffPixels: number,
  options: DiffConfig,
) => {
  if (options.maxDiffPercentage && options.maxDiffPixels) {
    return (
      percentDifference <= options.maxDiffPercentage &&
      numDiffPixels <= options.maxDiffPixels
    );
  }

  if (options.maxDiffPercentage) {
    return percentDifference <= options.maxDiffPercentage;
  }

  if (options.maxDiffPixels) {
    return numDiffPixels <= options.maxDiffPixels;
  }

  // fallback to 0 pixels
  return numDiffPixels === 0;
};

/**
 * Create different size png image with all pixels red
 * @returns
 */
export async function createDiffSizePngImage(
  width: number,
  height: number,
): Promise<Buffer> {
  const png = PNG.create(width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (width * y + x) << 2;
      png.data[idx] = 255; // red
      png.data[idx + 1] = 0; // green
      png.data[idx + 2] = 0; // blue
      png.data[idx + 3] = 255; // alpha
    }
  }

  return png.toBuffer();
}
