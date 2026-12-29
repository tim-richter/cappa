import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { compareImages } from "../../compare/pixel";
import {
  describeEnvironmentMismatch,
  osFromPlatform,
  osFromUserAgent,
  readEnvironment,
  withEnvironment,
  withoutEnvironment,
} from "./environment";
import { readPixelRatio, withPixelRatio } from "./pixelRatio";

const LINUX = "linux chromium/159.0.1";
const MAC = "macos chromium/150.0.1";

let png: Buffer;
beforeAll(async () => {
  png = await sharp({
    create: { width: 3, height: 2, channels: 4, background: "#0af" },
  })
    .png()
    .toBuffer();
});

describe("environment stamp", () => {
  it("round-trips through a buffer and a file, next to the pixel ratio", async () => {
    const stamped = withEnvironment(withPixelRatio(png, 2), LINUX);
    const file = path.join(
      await fs.mkdtemp(path.join(os.tmpdir(), "cappa-env-")),
      "a.png",
    );
    await fs.writeFile(file, stamped);

    expect(await readEnvironment(stamped)).toBe(LINUX);
    expect(await readEnvironment(file)).toBe(LINUX);
    expect(await readPixelRatio(file)).toBe(2);
    expect(await sharp(stamped).metadata()).toMatchObject({
      width: 3,
      height: 2,
    });
  });

  it("replaces an earlier stamp and can be removed without a trace", async () => {
    const twice = withEnvironment(withEnvironment(png, MAC), LINUX);
    expect(await readEnvironment(twice)).toBe(LINUX);
    expect(withoutEnvironment(twice).equals(png)).toBe(true);
    expect(withoutEnvironment(png)).toBe(png);
  });

  it("ignores what is not a PNG or not an environment", async () => {
    const text = Buffer.from("nope");
    expect(withEnvironment(text, LINUX)).toBe(text);
    expect(withEnvironment(png, "a\0b")).toBe(png);
    expect(await readEnvironment(png)).toBeUndefined();
    expect(await readEnvironment("/does/not/exist.png")).toBeUndefined();
  });

  it("does not defeat the identical-file check", async () => {
    for (const expected of [png, withEnvironment(png, MAC)]) {
      const result = await compareImages(
        expected,
        withEnvironment(png, LINUX),
        true,
      );
      expect(result).toMatchObject({ passed: true, totalPixels: 6 });
    }
  });
});

describe("naming environments", () => {
  it("reads the OS from Node and from a user agent", () => {
    expect(osFromPlatform("darwin")).toBe("macos");
    expect(osFromPlatform("freebsd")).toBeUndefined();
    expect(
      osFromUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"),
    ).toBe("macos");
    expect(osFromUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64)")).toBe(
      "windows",
    );
    expect(osFromUserAgent("Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
    expect(osFromUserAgent("")).toBeUndefined();
  });

  it("explains a mismatch, and only a mismatch", () => {
    expect(describeEnvironmentMismatch(MAC, LINUX)).toMatch(
      /^Baseline was rendered on macOS, Chromium 150\.0\.1, this screenshot on Linux, Chromium 159\.0\.1\./,
    );
    expect(describeEnvironmentMismatch(LINUX, LINUX)).toBeUndefined();
    expect(describeEnvironmentMismatch(undefined, LINUX)).toBeUndefined();
  });
});
