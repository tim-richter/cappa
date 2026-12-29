import path from "node:path";
import { PNG } from "./png";

export type Size = { width: number; height: number };

export type CommonCanvas = {
  /** The padded copy of the expected image. */
  expected: PNG;
  /** The padded copy of the actual image. */
  actual: PNG;
  /** The shared canvas: the larger width and the larger height of the two. */
  width: number;
  height: number;
  /** Both images' own dimensions, before padding. */
  dimensions: { expected: Size; actual: Size };
};

/**
 * Copies of two images, padded to a shared canvas.
 *
 * Both are anchored top-left and padded up to the larger width and the larger
 * height, so every pixel keeps its original coordinates and a region found on
 * the canvas points at the same spot in either image.
 *
 * Each image is padded with its own background — the most common colour on
 * the edges being extended — rather than with transparency. Area an image
 * never covered then reads as empty rather than as content: a list that grew
 * by one item diffs as that item (an addition), not as a whole strip that
 * changed, and a component that only gained whitespace diffs as nothing at
 * all, leaving the size change itself as the finding.
 */
export function padToCommonCanvas(expected: PNG, actual: PNG): CommonCanvas {
  const width = Math.max(expected.width, actual.width);
  const height = Math.max(expected.height, actual.height);

  return {
    expected: expected.padTo(width, height, expected.edgeColor()),
    actual: actual.padTo(width, height, actual.edgeColor()),
    width,
    height,
    dimensions: {
      expected: { width: expected.width, height: expected.height },
      actual: { width: actual.width, height: actual.height },
    },
  };
}

/**
 * {@link padToCommonCanvas} for two image files, written into `dir` for tools
 * that need the padded images on disk.
 */
export async function writeCommonCanvas(
  expected: string,
  actual: string,
  dir: string,
): Promise<{ expectedPath: string; actualPath: string }> {
  const canvas = padToCommonCanvas(
    ...(await Promise.all([PNG.load(expected), PNG.load(actual)])),
  );
  const expectedPath = path.join(dir, "expected-canvas.png");
  const actualPath = path.join(dir, "actual-canvas.png");

  await Promise.all([
    canvas.expected.save(expectedPath),
    canvas.actual.save(actualPath),
  ]);

  return { expectedPath, actualPath };
}
