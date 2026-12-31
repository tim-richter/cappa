import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { renderThumbnail } from "./thumbnail";

const image = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 4, background: "red" } })
    .png()
    .toBuffer();

describe("renderThumbnail", () => {
  it.each([
    ["a viewport", [1920, 1080], [640, 480]],
    ["a full page", [1920, 9000], [640, 480]],
    ["a wide strip", [3000, 60], [80, 60]],
    ["a small component", [80, 32], [43, 32]],
    ["a single pixel", [1, 1], [1, 1]],
  ])("cuts %s to 4:3 without enlarging it", async (_name, from, to) => {
    const [width = 0, height = 0] = from;

    const thumbnail = await renderThumbnail(await image(width, height));

    const { format, ...size } = await sharp(thumbnail).metadata();
    expect(format).toBe("webp");
    expect([size.width, size.height]).toEqual(to);
  });

  it("shows the centre", async () => {
    const png = await sharp(await image(400, 3000))
      .composite([
        {
          input: await sharp({
            create: {
              width: 400,
              height: 300,
              channels: 4,
              background: "blue",
            },
          })
            .png()
            .toBuffer(),
          top: 1350,
          left: 0,
        },
      ])
      .png()
      .toBuffer();

    const { dominant } = await sharp(await renderThumbnail(png)).stats();

    expect(dominant.b).toBeGreaterThan(200);
    expect(dominant.r).toBeLessThan(50);
  });

  it("rejects what is not an image", async () => {
    await expect(renderThumbnail(Buffer.from("nope"))).rejects.toThrow();
  });
});
