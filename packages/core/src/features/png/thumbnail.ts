import sharp from "sharp";

/** Enough for a card of the review grid on a high-density display. */
const WIDTH = 640;
const ASPECT_RATIO = 4 / 3;

/**
 * A small WebP of a screenshot for an overview: its centre at 4:3, never
 * enlarged. Cutting it here and not in the browser is what makes a full-page
 * screenshot, many times taller than wide, cheap to show.
 */
export async function renderThumbnail(png: Buffer): Promise<Buffer> {
  const { width, height } = await sharp(png).metadata();
  const cutWidth = Math.min(width, Math.ceil(height * ASPECT_RATIO));
  const cutHeight = Math.min(height, Math.ceil(width / ASPECT_RATIO));

  return sharp(png)
    .extract({
      left: Math.floor((width - cutWidth) / 2),
      top: Math.floor((height - cutHeight) / 2),
      width: cutWidth,
      height: cutHeight,
    })
    .resize({ width: WIDTH, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
}
