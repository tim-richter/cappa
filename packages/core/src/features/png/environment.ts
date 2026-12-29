import {
  chunksBeforeImage,
  hasIhdr,
  isTextChunk,
  readHead,
  readHeadText,
  rewriteHead,
} from "./headChunks";
import { createTextChunk } from "./util";

/**
 * Where a screenshot was rendered — operating system and browser build —
 * stored in the PNG itself, for the same reason the pixel ratio is: `approve`
 * is a plain copy, so the baseline keeps it through git and CI artifacts.
 *
 * It never decides a comparison. It explains one: a baseline from macOS
 * fails on Linux with thousands of slightly different pixels, and nothing in
 * the image says why.
 */
export const ENVIRONMENT_KEY = "cappa:environment";

/** `linux chromium/159.0.8154.112` */
const ENVIRONMENT_PATTERN = /^[\w.-]+ [\w.-]+\/[\w.-]+$/;

const OS_LABELS: Record<string, string> = {
  linux: "Linux",
  macos: "macOS",
  windows: "Windows",
};

export type RenderOs = "linux" | "macos" | "windows";

/** Node's `process.platform` as a `RenderOs`. */
export const osFromPlatform = (platform: string): RenderOs | undefined =>
  platform === "darwin"
    ? "macos"
    : platform === "win32"
      ? "windows"
      : platform === "linux"
        ? "linux"
        : undefined;

/** The OS a browser's own user agent names. */
export const osFromUserAgent = (userAgent: string): RenderOs | undefined =>
  /Windows/.test(userAgent)
    ? "windows"
    : /Mac OS X|Macintosh/.test(userAgent)
      ? "macos"
      : /Linux|X11/.test(userAgent)
        ? "linux"
        : undefined;

export const formatEnvironment = (
  os: RenderOs,
  browser: string,
  version: string,
) => `${os} ${browser}/${version}`;

/** `buffer` stamped with `environment`, replacing any it carried. */
export function withEnvironment(buffer: Buffer, environment: string): Buffer {
  if (!hasIhdr(buffer) || !ENVIRONMENT_PATTERN.test(environment)) return buffer;
  return rewriteHead(
    buffer,
    [createTextChunk(ENVIRONMENT_KEY, environment)],
    [...chunksBeforeImage(buffer)].filter((c) =>
      isTextChunk(c, ENVIRONMENT_KEY),
    ),
  );
}

/**
 * `buffer` without its environment stamp — what to compare when asking whether
 * two files hold the same image. A new browser version, or a baseline from
 * before the stamp existed, must not turn an identical image into a full diff.
 */
export function withoutEnvironment(buffer: Buffer): Buffer {
  if (!hasIhdr(buffer)) return buffer;
  const stamps = [...chunksBeforeImage(buffer)].filter((c) =>
    isTextChunk(c, ENVIRONMENT_KEY),
  );
  return stamps.length > 0 ? rewriteHead(buffer, [], stamps) : buffer;
}

/** The environment a screenshot was rendered in, if it says. Never throws. */
export async function readEnvironment(
  source: string | Buffer,
): Promise<string | undefined> {
  try {
    const buffer = typeof source === "string" ? await readHead(source) : source;
    const value = buffer && readHeadText(buffer, ENVIRONMENT_KEY);
    return value && ENVIRONMENT_PATTERN.test(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** `linux chromium/159.0.1` → `Linux, Chromium 159.0.1` */
export function describeEnvironment(environment: string): string {
  const [os = "", browser = ""] = environment.split(" ");
  const [name = "", version = ""] = browser.split("/");
  const label = name.charAt(0).toUpperCase() + name.slice(1);
  return `${OS_LABELS[os] ?? os}, ${label} ${version}`;
}

/**
 * Why a changed screenshot may not be a real change, or `undefined` when both
 * were rendered in the same place or either does not say where it was.
 */
export function describeEnvironmentMismatch(
  expected: string | undefined,
  actual: string | undefined,
): string | undefined {
  if (!expected || !actual || expected === actual) return undefined;
  return (
    `Baseline was rendered on ${describeEnvironment(expected)}, this screenshot on ${describeEnvironment(actual)}. ` +
    "Text and shadows differ between them, so this may not be a real change. " +
    "Render both in one place, e.g. with playwright({ container: true }), or re-approve after a browser update."
  );
}
