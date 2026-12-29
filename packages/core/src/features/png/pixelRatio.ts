import {
  chunksBeforeImage,
  type HeadChunk,
  hasIhdr,
  isTextChunk,
  readHead,
  readHeadText,
  rewriteHead,
} from "./headChunks";
import { crc32, createTextChunk } from "./util";

/**
 * A screenshot's pixel ratio — image pixels per CSS pixel — stored in the PNG
 * itself.
 *
 * Kept in the file rather than beside it because `approve` is a plain copy:
 * the baseline carries the ratio it was captured at through approve, git and
 * CI artifacts with no bookkeeping.
 *
 * Two chunks, both before the image data:
 * - a `tEXt` chunk keyed `cappa:pixelRatio` — the source of truth. Only cappa
 *   writes it, so an image another tool stamped with a DPI is never misread.
 * - a standard `pHYs` chunk, which image viewers read as DPI, so a 2×
 *   screenshot opens at its CSS size in tools that honour it.
 *
 * Only written for ratios other than 1. A PNG without the key is 1×, which is
 * what every screenshot taken with `scale: "css"` is.
 */
export const PIXEL_RATIO_KEY = "cappa:pixelRatio";

/** Pixels per metre at 96 DPI, the CSS reference pixel density. */
const PPM_AT_1X = 96 / 0.0254;

const roundRatio = (ratio: number) => Math.round(ratio * 100) / 100;

const createPhysChunk = (ratio: number): Buffer => {
  const ppm = Math.round(PPM_AT_1X * ratio);
  const chunk = Buffer.alloc(4 + 4 + 9 + 4);
  chunk.writeUInt32BE(9, 0);
  chunk.write("pHYs", 4, "ascii");
  chunk.writeUInt32BE(ppm, 8);
  chunk.writeUInt32BE(ppm, 12);
  chunk.writeUInt8(1, 16); // unit: metre
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 17)), 17);
  return chunk;
};

const isRatioText = (chunk: HeadChunk) => isTextChunk(chunk, PIXEL_RATIO_KEY);

const parseRatio = (text: string): number | undefined => {
  const value = Number(text);
  return Number.isFinite(value) && value > 0 ? roundRatio(value) : undefined;
};

/**
 * Return `buffer` stamped with `ratio`, replacing any ratio it carried.
 *
 * Ratio 1 removes cappa's chunks instead (see above); a `pHYs` some other tool
 * wrote is left alone unless cappa is writing its own. Anything that is not a
 * PNG comes back untouched. No pixel data is re-encoded.
 */
export function withPixelRatio(buffer: Buffer, ratio: number): Buffer {
  if (!hasIhdr(buffer)) return buffer;

  const stamp = ratio > 0 && roundRatio(ratio) !== 1;
  const chunks = [...chunksBeforeImage(buffer)];
  const ours = chunks.some(isRatioText);
  if (!stamp && !ours) return buffer;

  const drop = chunks.filter(
    (chunk) => isRatioText(chunk) || (chunk.type === "pHYs" && (stamp || ours)),
  );

  return rewriteHead(
    buffer,
    stamp
      ? [
          createTextChunk(PIXEL_RATIO_KEY, String(roundRatio(ratio))),
          createPhysChunk(ratio),
        ]
      : [],
    drop,
  );
}

/**
 * The pixel ratio a screenshot was captured at: 1 when the PNG carries no
 * ratio, and also when the file cannot be read — a missing ratio must never
 * break listing or comparing screenshots.
 */
export async function readPixelRatio(source: string | Buffer): Promise<number> {
  try {
    const buffer = typeof source === "string" ? await readHead(source) : source;
    const text = buffer && readHeadText(buffer, PIXEL_RATIO_KEY);
    return (text && parseRatio(text)) || 1;
  } catch {
    return 1;
  }
}

/** The ratios of a baseline and the screenshot compared against it. */
export type PixelRatioPair = { expected: number; actual: number };

const formatRatio = (ratio: number) => `${ratio}×`;

/**
 * Why a screenshot cannot match its baseline when the two were captured at
 * different pixel ratios — `screenshot.scale` or `deviceScaleFactor` changed.
 */
export function describePixelRatioMismatch(
  expected: number,
  actual: number,
): string {
  return (
    `Baseline was captured at ${formatRatio(expected)} pixel ratio, this screenshot at ${formatRatio(actual)}, ` +
    "so their sizes cannot match. If the change of screenshot.scale or deviceScaleFactor is intended, " +
    "approve the new screenshots; otherwise restore the previous setting."
  );
}
