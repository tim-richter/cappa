import { open } from "node:fs/promises";
import { isValidPngSignature } from "./util";

/**
 * The metadata chunks cappa stamps into a screenshot sit between IHDR and the
 * image data, so they can be read without loading the pixels.
 */

const SIGNATURE_LENGTH = 8;
export const IHDR_END = SIGNATURE_LENGTH + 8 + 13 + 4;
/** Ancillary chunks before IDAT are few; bound every walk regardless. */
const MAX_CHUNKS_BEFORE_IDAT = 64;

export type HeadChunk = {
  type: string;
  start: number;
  end: number;
  data: Buffer;
};

/** The chunks between IHDR and the first IDAT. */
export function* chunksBeforeImage(buffer: Buffer): Generator<HeadChunk> {
  let offset = IHDR_END;
  for (let i = 0; i < MAX_CHUNKS_BEFORE_IDAT; i++) {
    if (offset + 8 > buffer.length) return;
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const end = offset + 12 + length;
    if (type === "IDAT" || type === "IEND" || end > buffer.length) return;
    yield {
      type,
      start: offset,
      end,
      data: buffer.subarray(offset + 8, offset + 8 + length),
    };
    offset = end;
  }
}

export const hasIhdr = (buffer: Buffer) =>
  isValidPngSignature(buffer) &&
  buffer.length >= IHDR_END &&
  buffer.toString("ascii", 12, 16) === "IHDR";

/** Whether a chunk is the `tEXt` entry for `key`. */
export const isTextChunk = (
  { type, data }: Pick<HeadChunk, "type" | "data">,
  key: string,
) =>
  type === "tEXt" &&
  data.length > key.length &&
  data.toString("latin1", 0, key.length + 1) === `${key}\0`;

/** The value of the `tEXt` entry for `key`, if `buffer` carries one. */
export function readHeadText(buffer: Buffer, key: string): string | undefined {
  if (!hasIhdr(buffer)) return undefined;
  for (const chunk of chunksBeforeImage(buffer)) {
    if (isTextChunk(chunk, key)) {
      return chunk.data.toString("latin1", key.length + 1);
    }
  }
  return undefined;
}

/** `buffer` with `add` right after IHDR and the `drop` chunks left out. */
export function rewriteHead(
  buffer: Buffer,
  add: readonly Buffer[],
  drop: readonly HeadChunk[],
): Buffer {
  const parts: Buffer[] = [buffer.subarray(0, IHDR_END), ...add];
  let copyFrom = IHDR_END;
  for (const chunk of drop) {
    parts.push(buffer.subarray(copyFrom, chunk.start));
    copyFrom = chunk.end;
  }
  parts.push(buffer.subarray(copyFrom));
  return Buffer.concat(parts);
}

/** A file's bytes up to its image data, or `undefined` if it is no PNG. */
export async function readHead(path: string): Promise<Buffer | undefined> {
  const fh = await open(path, "r");
  try {
    // IHDR first, then walk chunk headers until IDAT, reading only those.
    const head = Buffer.alloc(IHDR_END);
    const { bytesRead } = await fh.read(head, 0, IHDR_END, 0);
    if (bytesRead < IHDR_END || !hasIhdr(head)) return undefined;

    const parts: Buffer[] = [head];
    const header = Buffer.alloc(8);
    let offset = IHDR_END;
    for (let i = 0; i < MAX_CHUNKS_BEFORE_IDAT; i++) {
      const read = await fh.read(header, 0, 8, offset);
      if (read.bytesRead < 8) break;
      const length = header.readUInt32BE(0);
      const type = header.toString("ascii", 4, 8);
      if (type === "IDAT" || type === "IEND") break;
      const chunk = Buffer.alloc(12 + length);
      await fh.read(chunk, 0, chunk.length, offset);
      parts.push(chunk);
      offset += chunk.length;
    }
    return Buffer.concat(parts);
  } finally {
    await fh.close();
  }
}
