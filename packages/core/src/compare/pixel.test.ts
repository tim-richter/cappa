import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { diff as blazediffDiff } from "@blazediff/core-native";
import { initLogger } from "@cappa/logger";
import sharp from "sharp";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PNG as CappaPNG } from "../features/png/png";
import {
  type CompareResult,
  compareImages,
  imagesMatch,
  saveDiffImage,
} from "./pixel";

// The real comparison, wrapped so tests can tell whether it ran.
vi.mock("@blazediff/core-native", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@blazediff/core-native")>();
  return { ...original, diff: vi.fn(original.diff) };
});

// Test utilities
async function createSolidColorPNG(
  width: number,
  height: number,
  color: [number, number, number, number] = [255, 0, 0, 255],
): Promise<Buffer> {
  const png = CappaPNG.create(width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (width * y + x) << 2;
      png.data[idx] = color[0]; // red
      png.data[idx + 1] = color[1]; // green
      png.data[idx + 2] = color[2]; // blue
      png.data[idx + 3] = color[3]; // alpha
    }
  }

  return png.toBuffer();
}

/** White, with one black rectangle at `[x, y, width, height]`. */
async function createRectPNG(
  width: number,
  height: number,
  [rx, ry, rw, rh]: [number, number, number, number],
): Promise<Buffer> {
  const png = CappaPNG.create(width, height);
  png.data.fill(255);

  for (let y = ry; y < ry + rh; y++) {
    for (let x = rx; x < rx + rw; x++) {
      const idx = (width * y + x) << 2;
      png.data[idx] = 0;
      png.data[idx + 1] = 0;
      png.data[idx + 2] = 0;
    }
  }

  return png.toBuffer();
}

/** A blue circle on white with an anti-aliased edge, centred at `cx`. */
async function createCirclePNG(cx: number): Promise<Buffer> {
  return sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#fff"/><circle cx="${cx}" cy="60" r="40" fill="#2563eb"/></svg>`,
    ),
  )
    .png()
    .toBuffer();
}

async function createGradientPNG(
  width: number,
  height: number,
): Promise<Buffer> {
  const png = CappaPNG.create(width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (width * y + x) << 2;
      png.data[idx] = Math.floor((x / width) * 255); // red gradient
      png.data[idx + 1] = Math.floor((y / height) * 255); // green gradient
      png.data[idx + 2] = 128; // blue constant
      png.data[idx + 3] = 255; // alpha
    }
  }

  return png.toBuffer();
}

async function createCheckerboardPNG(
  width: number,
  height: number,
  squareSize: number = 10,
): Promise<Buffer> {
  const png = CappaPNG.create(width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (width * y + x) << 2;
      const squareX = Math.floor(x / squareSize);
      const squareY = Math.floor(y / squareSize);
      const isWhite = (squareX + squareY) % 2 === 0;

      const color = isWhite ? 255 : 0;
      png.data[idx] = color; // red
      png.data[idx + 1] = color; // green
      png.data[idx + 2] = color; // blue
      png.data[idx + 3] = 255; // alpha
    }
  }

  return png.toBuffer();
}

describe("compare", () => {
  const testDir = path.join(__dirname, "__test-images__");

  beforeAll(async () => {
    // Create test directory
    if (!fs.existsSync(testDir)) {
      fs.mkdirSync(testDir, { recursive: true });
    }

    // Create test image files
    const [redImage, blueImage, gradientImage, checkerImage, smallImage] =
      await Promise.all([
        createSolidColorPNG(100, 100, [255, 0, 0, 255]),
        createSolidColorPNG(100, 100, [0, 0, 255, 255]),
        createGradientPNG(100, 100),
        createCheckerboardPNG(100, 100),
        createSolidColorPNG(50, 50, [255, 0, 0, 255]),
      ]);

    fs.writeFileSync(path.join(testDir, "red.png"), redImage);
    fs.writeFileSync(path.join(testDir, "blue.png"), blueImage);
    fs.writeFileSync(path.join(testDir, "gradient.png"), gradientImage);
    fs.writeFileSync(path.join(testDir, "checker.png"), checkerImage);
    fs.writeFileSync(path.join(testDir, "small.png"), smallImage);
  });

  afterAll(() => {
    // Clean up test directory
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  describe("compareImages", () => {
    it("should return 0% difference for identical images", async () => {
      const image = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);

      const result = await compareImages(image, image);

      expect(result.numDiffPixels).toBe(0);
      expect(result.totalPixels).toBe(2500);
      expect(result.percentDifference).toBe(0);
      expect(result.passed).toBe(true);
      expect(result.diffBuffer).toEqual(undefined);
    });

    it("should return 100% difference for completely different images", async () => {
      const redImage = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);
      const blueImage = await createSolidColorPNG(50, 50, [0, 0, 255, 255]);

      const result = await compareImages(redImage, blueImage);

      expect(result.numDiffPixels).toBe(2500);
      expect(result.totalPixels).toBe(2500);
      expect(result.percentDifference).toBe(100);
      expect(result.passed).toBe(false);
    });

    it("should work with file paths", async () => {
      const redPath = path.join(testDir, "red.png");
      const bluePath = path.join(testDir, "blue.png");

      const result = await compareImages(redPath, bluePath);

      expect(result.numDiffPixels).toBe(10000);
      expect(result.totalPixels).toBe(10000);
      expect(result.percentDifference).toBe(100);
      expect(result.passed).toBe(false);
    });

    it("should work with mixed file path and buffer", async () => {
      const redPath = path.join(testDir, "red.png");
      const blueBuffer = await createSolidColorPNG(100, 100, [0, 0, 255, 255]);

      const result = await compareImages(redPath, blueBuffer);

      expect(result.percentDifference).toBe(100);
      expect(result.passed).toBe(false);
    });

    it("should respect maxDiffPercentage parameter", async () => {
      const redImage = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);
      const blueImage = await createSolidColorPNG(50, 50, [0, 0, 255, 255]);

      const result1 = await compareImages(redImage, blueImage, false, {
        maxDiffPercentage: 50,
      });
      const result2 = await compareImages(redImage, blueImage, false, {
        maxDiffPercentage: 100,
      });

      expect(result1.passed).toBe(false); // 100% > 50%
      expect(result2.passed).toBe(true); // 100% < 100%
    });

    it("should apply threshold option correctly", async () => {
      // Create two slightly different images
      const image1 = await createSolidColorPNG(50, 50, [100, 100, 100, 255]);
      const image2 = await createSolidColorPNG(50, 50, [105, 105, 105, 255]); // Slightly lighter

      const strictResult = await compareImages(image1, image2, false, {
        threshold: 0.01,
      });
      const lenientResult = await compareImages(image1, image2, false, {
        threshold: 0.5,
      });

      expect(strictResult.numDiffPixels).toBeGreaterThan(
        lenientResult.numDiffPixels,
      );
    });

    it("compares mismatched dimensions on a shared, padded canvas", async () => {
      // White, with a black square the smaller image has no room for.
      const large = await createRectPNG(100, 100, [60, 60, 20, 20]);
      const small = await createSolidColorPNG(50, 50, [255, 255, 255, 255]);

      const result = await compareImages(large, small, true);

      expect(result.differentSizes).toBe(true);
      expect(result.dimensions).toEqual({
        expected: { width: 100, height: 100 },
        actual: { width: 50, height: 50 },
      });
      // The smaller image is padded with its own white background, so only
      // the square — real content — differs, not the whole uncovered area.
      expect(result.totalPixels).toBe(100 * 100);
      expect(result.numDiffPixels).toBe(20 * 20);
      expect(result.percentDifference).toBeCloseTo(4, 5);
      expect(result.passed).toBe(false);

      expect(result.diffBuffer).toBeDefined();
      const diff = await CappaPNG.load(result.diffBuffer as Buffer);
      expect([diff.width, diff.height]).toEqual([100, 100]);
      expect(diff.metadata["cappa.diff.algorithm"]).toBe("pixel");
    });

    it("pads both axes independently when one image is wider and the other taller", async () => {
      const wide = await createRectPNG(40, 10, [30, 0, 10, 10]);
      const tall = await createRectPNG(10, 40, [0, 30, 10, 10]);

      const result = await compareImages(wide, tall);

      expect(result.differentSizes).toBe(true);
      expect(result.totalPixels).toBe(40 * 40);
      expect(result.numDiffPixels).toBe(2 * 10 * 10);
    });

    it("never passes a size change, even when only background was added", async () => {
      const taller = await createSolidColorPNG(20, 21, [255, 0, 0, 255]);
      const shorter = await createSolidColorPNG(20, 20, [255, 0, 0, 255]);

      const result = await compareImages(taller, shorter, true, {
        maxDiffPercentage: 50,
        maxDiffPixels: 1000,
      });

      expect(result.differentSizes).toBe(true);
      expect(result.numDiffPixels).toBe(0);
      expect(result.passed).toBe(false);

      // blazediff draws nothing for a match; the size change still gets a
      // diff, with the area only one image covers tinted.
      const diff = await CappaPNG.load(result.diffBuffer as Buffer);
      expect([diff.width, diff.height]).toEqual([20, 21]);
      const pixel = (x: number, y: number) => [
        ...diff.data.subarray((y * 20 + x) * 4, (y * 20 + x) * 4 + 3),
      ];
      expect(pixel(5, 20)[0]).toBeGreaterThan(pixel(5, 20)[1] as number);
      expect(pixel(5, 5)[0]).toBe(pixel(5, 5)[1]);
    });

    it("interprets content in grown area as an addition", async () => {
      const expected = await createSolidColorPNG(60, 30, [255, 255, 255, 255]);
      const actual = await createRectPNG(60, 60, [10, 40, 40, 10]);

      const result = await compareImages(expected, actual, true, {
        interpret: true,
      });

      expect(result.differentSizes).toBe(true);
      const regions = result.interpretation?.regions ?? [];
      expect(regions.length).toBeGreaterThan(0);
      expect(regions[0]?.changeType.toLowerCase()).toContain("addition");
      expect(regions[0]?.position).toContain("bottom");
    });

    it("should handle custom compare options", async () => {
      const image1 = await createCheckerboardPNG(50, 50, 5);
      const image2 = await createCheckerboardPNG(50, 50, 6); // Slightly different pattern

      const options = {
        threshold: 0.2,
        includeAA: true,
      };

      const result = await compareImages(image1, image2, false, options);

      expect(result).toBeDefined();
      expect(result.diffBuffer).toEqual(undefined);
    });

    it("ignores anti-aliased pixels unless includeAA is set", async () => {
      // The same circle, nudged by a fraction of a pixel: only its
      // anti-aliased edge differs.
      const before = await createCirclePNG(60);
      const after = await createCirclePNG(60.3);

      const byDefault = await compareImages(before, after, true, {
        interpret: true,
      });
      const excluded = await compareImages(before, after, true, {
        includeAA: false,
      });
      const included = await compareImages(before, after, true, {
        includeAA: true,
        interpret: true,
      });

      expect(byDefault.numDiffPixels).toBe(0);
      expect(byDefault.passed).toBe(true);
      expect(excluded.numDiffPixels).toBe(0);
      expect(included.numDiffPixels).toBeGreaterThan(0);
      expect(included.passed).toBe(false);
      // The interpretation counts the same pixels as the diff.
      expect(included.interpretation?.diffCount).toBe(included.numDiffPixels);
    });

    it("still reports a real change when anti-aliased pixels are ignored", async () => {
      const before = await createRectPNG(60, 60, [10, 10, 40, 1]);
      const after = await createRectPNG(60, 60, [10, 30, 40, 1]);

      const result = await compareImages(before, after, true, {
        interpret: true,
      });

      expect(result.passed).toBe(false);
      expect(result.numDiffPixels).toBeGreaterThan(0);
      expect(result.interpretation?.diffCount).toBe(result.numDiffPixels);
    });

    it("compresses the diff image", async () => {
      const width = 400;
      const height = 400;
      const before = await createRectPNG(width, height, [10, 10, 40, 40]);
      const after = await createRectPNG(width, height, [10, 10, 80, 80]);

      const { diffBuffer } = await compareImages(before, after, true);

      // Even one byte per pixel, a palette PNG's uncompressed size, is far more.
      expect(diffBuffer?.length).toBeLessThan((width * height) / 20);
    });

    it("should handle identical file paths", async () => {
      const redPath = path.join(testDir, "red.png");

      const result = await compareImages(redPath, redPath);

      expect(result.numDiffPixels).toBe(0);
      expect(result.percentDifference).toBe(0);
      expect(result.passed).toBe(true);
    });
  });

  describe("imagesMatch", () => {
    it("should return true for identical images", async () => {
      const image = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);

      const matches = await imagesMatch(image, image);

      expect(matches).toBe(true);
    });

    it("should return false for completely different images", async () => {
      const redImage = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);
      const blueImage = await createSolidColorPNG(50, 50, [0, 0, 255, 255]);

      const matches = await imagesMatch(redImage, blueImage);

      expect(matches).toBe(false);
    });

    it("should respect maxDifferencePercent", async () => {
      const redImage = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);
      const blueImage = await createSolidColorPNG(50, 50, [0, 0, 255, 255]);

      const strictMatch = await imagesMatch(redImage, blueImage, {
        maxDiffPercentage: 50,
      });
      const lenientMatch = await imagesMatch(redImage, blueImage, {
        maxDiffPercentage: 150,
      });

      expect(strictMatch).toBe(false);
      expect(lenientMatch).toBe(true);
    });

    it("should work with file paths", async () => {
      const redPath = path.join(testDir, "red.png");
      const checkerPath = path.join(testDir, "checker.png");

      const matches = await imagesMatch(redPath, checkerPath);

      expect(matches).toBe(false);
    });

    it("should pass through compare options", async () => {
      const image1 = await createSolidColorPNG(50, 50, [100, 100, 100, 255]);
      const image2 = await createSolidColorPNG(50, 50, [105, 105, 105, 255]);

      const strictMatch = await imagesMatch(image1, image2, {
        maxDiffPercentage: 50,
        threshold: 0.01,
      });
      const lenientMatch = await imagesMatch(image1, image2, {
        maxDiffPercentage: 50,
        threshold: 0.5,
      });

      // With lenient threshold, more pixels should be considered "same"
      expect(lenientMatch).toBe(true);
      expect(strictMatch).toBe(false);
    });
  });

  describe("saveDiffImage", () => {
    it("should embed diff algorithm and options as PNG metadata", async () => {
      const redImage = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);
      const blueImage = await createSolidColorPNG(50, 50, [0, 0, 255, 255]);

      const result = await compareImages(redImage, blueImage, true, {
        threshold: 0.2,
        includeAA: true,
      });

      expect(result.diffBuffer).toBeDefined();

      const diffBuffer = result.diffBuffer;

      if (!diffBuffer) {
        throw new Error("Expected a diff buffer");
      }

      const diffPng = await CappaPNG.load(diffBuffer);

      expect(diffPng.metadata).toMatchObject({
        "cappa.diff.algorithm": "pixel",
        "cappa.diff.threshold": "0.2",
        "cappa.diff.includeAA": "true",
      });
    });

    it("should save diff image to file", async () => {
      const redImage = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);
      const blueImage = await createSolidColorPNG(50, 50, [0, 0, 255, 255]);

      const result = await compareImages(redImage, blueImage, true);
      const outputPath = path.join(testDir, "diff-output.png");

      saveDiffImage(result, outputPath);

      expect(fs.existsSync(outputPath)).toBe(true);

      // Verify the saved file is a valid PNG
      const savedBuffer = fs.readFileSync(outputPath);
      await expect(CappaPNG.load(savedBuffer)).resolves.toBeDefined();

      // Clean up
      fs.unlinkSync(outputPath);
    });

    it("should throw error when no diff buffer available", () => {
      const result: CompareResult = {
        numDiffPixels: 0,
        totalPixels: 100,
        percentDifference: 0,
        passed: true,
        differentSizes: false,
        // diffBuffer is undefined
      };

      expect(() => saveDiffImage(result, "test.png")).toThrow(
        "No diff buffer available in comparison result",
      );
    });
  });

  describe("error handling", () => {
    it("should handle non-existent file paths", async () => {
      const nonExistentPath = path.join(testDir, "does-not-exist.png");
      const validImage = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);

      await expect(
        compareImages(nonExistentPath, validImage),
      ).rejects.toThrow();
    });

    it("should handle invalid image buffers", async () => {
      const invalidBuffer = Buffer.from("not a png");
      const validImage = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);

      await expect(compareImages(invalidBuffer, validImage)).rejects.toThrow();
    });
  });

  describe("edge cases", () => {
    it("should handle 1x1 pixel images", async () => {
      const image1 = await createSolidColorPNG(1, 1, [255, 0, 0, 255]);
      const image2 = await createSolidColorPNG(1, 1, [0, 0, 255, 255]);

      const result = await compareImages(image1, image2);

      expect(result.totalPixels).toBe(1);
      expect(result.numDiffPixels).toBe(1);
      expect(result.percentDifference).toBe(100);
    });

    it("should handle very large difference percentages", async () => {
      const redImage = await createSolidColorPNG(10, 10, [255, 0, 0, 255]);
      const blueImage = await createSolidColorPNG(10, 10, [0, 0, 255, 255]);

      const result = await compareImages(redImage, blueImage, false);

      expect(result.passed).toBe(false);
      expect(result.percentDifference).toBe(100);
    });

    it("should handle zero difference threshold", async () => {
      const image = await createSolidColorPNG(10, 10, [255, 0, 0, 255]);

      const result = await compareImages(image, image, false, {
        maxDiffPercentage: 0,
      });

      expect(result.passed).toBe(true);
      expect(result.percentDifference).toBe(0);
    });
  });

  describe("diff file generation", () => {
    it("should produce diffBuffer with two buffers", async () => {
      const red = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);
      const blue = await createSolidColorPNG(50, 50, [0, 0, 255, 255]);
      const result = await compareImages(red, blue, true);
      expect(result.passed).toBe(false);
      expect(result.diffBuffer).toBeDefined();
    });

    it("should produce diffBuffer with two file paths", async () => {
      const redPath = path.join(testDir, "red.png");
      const bluePath = path.join(testDir, "blue.png");
      const result = await compareImages(redPath, bluePath, true);
      expect(result.passed).toBe(false);
      expect(result.diffBuffer).toBeDefined();
    });

    it("should produce diffBuffer with buffer + file path (capture scenario)", async () => {
      const screenshotBuffer = await createSolidColorPNG(
        100,
        100,
        [255, 0, 0, 255],
      );
      const referencePath = path.join(testDir, "blue.png");
      const result = await compareImages(screenshotBuffer, referencePath, true);
      expect(result.passed).toBe(false);
      expect(result.diffBuffer).toBeDefined();
    });

    it("should produce diffBuffer with buffer + file path and interpret enabled", async () => {
      const screenshotBuffer = await createSolidColorPNG(
        100,
        100,
        [255, 0, 0, 255],
      );
      const referencePath = path.join(testDir, "blue.png");
      const result = await compareImages(
        screenshotBuffer,
        referencePath,
        true,
        { interpret: true },
      );
      expect(result.passed).toBe(false);
      expect(result.diffBuffer).toBeDefined();
    });
  });

  describe("interpretation direction", () => {
    async function createBoxedPNG(): Promise<Buffer> {
      const png = CappaPNG.create(200, 200);
      png.data.fill(255);
      for (let y = 50; y < 120; y++) {
        for (let x = 50; x < 150; x++) {
          const idx = (200 * y + x) << 2;
          png.data[idx] = 20;
          png.data[idx + 1] = 40;
          png.data[idx + 2] = 200;
        }
      }
      return png.toBuffer();
    }

    it("reports content only in the second (actual) image as an addition", async () => {
      const blank = await createSolidColorPNG(200, 200, [255, 255, 255, 255]);
      const boxed = await createBoxedPNG();

      const added = await compareImages(blank, boxed, true, {
        interpret: true,
      });
      expect(added.interpretation?.regions.map((r) => r.changeType)).toEqual([
        "addition",
      ]);

      const removed = await compareImages(boxed, blank, true, {
        interpret: true,
      });
      expect(removed.interpretation?.regions.map((r) => r.changeType)).toEqual([
        "deletion",
      ]);
    });
  });

  describe("fastBufferCheck", () => {
    let png: Buffer;
    let baselinePath: string;
    let copyPath: string;

    beforeAll(async () => {
      png = await createGradientPNG(40, 30);
      baselinePath = path.join(testDir, "fast-baseline.png");
      copyPath = path.join(testDir, "fast-copy.png");
      await fsp.writeFile(baselinePath, png);
      await fsp.writeFile(copyPath, png);
    });

    beforeEach(() => {
      vi.mocked(blazediffDiff).mockClear();
    });

    it.each([
      ["two buffers", () => [png, Buffer.from(png)] as const],
      ["two paths", () => [baselinePath, copyPath] as const],
      ["a path and a buffer", () => [baselinePath, png] as const],
    ])(
      "passes byte-identical %s without comparing pixels",
      async (_, images) => {
        const [expected, actual] = images();

        const result = await compareImages(expected, actual, true, {
          fastBufferCheck: true,
        });

        expect(blazediffDiff).not.toHaveBeenCalled();
        expect(result).toEqual({
          numDiffPixels: 0,
          totalPixels: 40 * 30,
          percentDifference: 0,
          diffBuffer: undefined,
          passed: true,
          differentSizes: false,
        });
      },
    );

    it("is on by default", async () => {
      expect(await imagesMatch(baselinePath, copyPath)).toBe(true);
      expect(blazediffDiff).not.toHaveBeenCalled();
    });

    it("compares pixels when turned off", async () => {
      const result = await compareImages(png, png, false, {
        fastBufferCheck: false,
      });

      expect(blazediffDiff).toHaveBeenCalledOnce();
      expect(result.passed).toBe(true);
    });

    it("compares pixels when same-length files differ in content", async () => {
      const changed = Buffer.from(png);
      changed.writeUInt8(
        changed.readUInt8(changed.length - 1) ^ 1,
        changed.length - 1,
      );

      await compareImages(png, changed);

      expect(blazediffDiff).toHaveBeenCalledOnce();
    });

    it("still rejects identical buffers that are not PNGs", async () => {
      const invalid = Buffer.from("not a png");

      await expect(compareImages(invalid, invalid)).rejects.toThrow(
        "Invalid PNG buffer: missing PNG signature",
      );
    });
  });

  describe("performance optimizations", () => {
    it("leaves no temp files behind and never writes the inputs out", async () => {
      const writeSpy = vi.spyOn(fsp, "writeFile");
      const mkdtempSpy = vi.spyOn(fsp, "mkdtemp");
      const small = await createRectPNG(60, 40, [10, 10, 40, 10]);
      const large = await createRectPNG(60, 60, [10, 40, 40, 10]);

      // Count only: no temp directory at all, even on a size change.
      await compareImages(small, large);
      expect(mkdtempSpy).not.toHaveBeenCalled();

      await compareImages(small, large, true);
      expect(mkdtempSpy).toHaveBeenCalledOnce();
      const dir = await mkdtempSpy.mock.results[0]?.value;
      expect(fs.existsSync(dir)).toBe(false);
      expect(writeSpy).not.toHaveBeenCalled();

      writeSpy.mockRestore();
      mkdtempSpy.mockRestore();
    });

    it("reports an unreadable image instead of throwing", async () => {
      initLogger(0);
      const valid = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);
      // A valid signature and header, but no image data.
      const truncated = (
        await createSolidColorPNG(50, 50, [0, 0, 255, 255])
      ).subarray(0, 40);

      const result = await compareImages(truncated, valid, true);

      expect(result.passed).toBe(false);
      expect(result.error).toBeTruthy();
    });

    it("should not call PNG.load for dimension extraction", async () => {
      const loadSpy = vi.spyOn(CappaPNG, "load");
      const redPath = path.join(testDir, "red.png");
      const bluePath = path.join(testDir, "blue.png");

      await compareImages(redPath, bluePath);

      expect(loadSpy).not.toHaveBeenCalled();
      loadSpy.mockRestore();
    });

    it("should reject invalid PNG buffers with a clear error", async () => {
      const invalidBuffer = Buffer.from("not a png file");
      const validImage = await createSolidColorPNG(50, 50, [255, 0, 0, 255]);

      await expect(compareImages(invalidBuffer, validImage)).rejects.toThrow(
        "Invalid PNG buffer",
      );
    });
  });
});
