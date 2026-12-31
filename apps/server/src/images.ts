import type { Stats } from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { renderThumbnail } from "@cappa/core/internal";
import { ASSET_PREFIX, THUMBNAIL_PREFIX } from "@cappa/protocol";
import type { FastifyPluginAsync, FastifyReply } from "fastify";
import type { ScreenshotView } from "./util";

const toVersion = ({ mtimeMs, size }: Stats): string =>
  `${Math.trunc(mtimeMs).toString(36)}-${size.toString(36)}`;

/** Add the version of the file behind an asset URL, so a new image has a new URL. */
const withVersion = async (
  url: string | undefined,
  outputDir: string,
): Promise<string | undefined> => {
  if (!url) {
    return url;
  }
  const file = path.join(outputDir, url.slice(ASSET_PREFIX.length));
  const stat = await fsp.stat(file).catch(() => undefined);
  return stat ? `${url}?v=${toVersion(stat)}` : url;
};

/**
 * Version the images of a screenshot. A capture and an approval both write to
 * the path the image already had, so without it the open review UI would keep
 * showing the old one.
 */
export const withImageVersions = async (
  screenshot: ScreenshotView,
  outputDir: string,
): Promise<ScreenshotView> => {
  const [actualPath, expectedPath, diffPath] = await Promise.all([
    withVersion(screenshot.actualPath, outputDir),
    withVersion(screenshot.expectedPath, outputDir),
    withVersion(screenshot.diffPath, outputDir),
  ]);
  return { ...screenshot, actualPath, expectedPath, diffPath };
};

/**
 * Let the browser keep an image for good, but only under the version it still
 * has: a file rewritten since the URL was made is not the one that was asked
 * for.
 */
export const setCacheHeaders = (reply: FastifyReply, stat: Stats): void => {
  const { v } = reply.request.query as { v?: unknown };
  reply.header(
    "cache-control",
    v === toVersion(stat)
      ? "private, max-age=31536000, immutable"
      : "private, no-cache",
  );
};

/** The folders of `outputDir` that hold screenshots. */
const FOLDERS = ["actual", "expected", "diff"];

/** `GET /assets/screenshots/thumbnails/<folder>/<name>.png`, as WebP. */
export const thumbnailsPlugin: FastifyPluginAsync = async (fastify) => {
  const outputDir = path.resolve(fastify.outputDir);

  fastify.get<{ Params: { "*": string } }>(
    `${THUMBNAIL_PREFIX}/*`,
    async (request, reply) => {
      const file = path.resolve(outputDir, request.params["*"]);
      const relative = path.relative(outputDir, file).split(path.sep);

      if (!FOLDERS.includes(relative[0] ?? "") || !file.endsWith(".png")) {
        return reply.code(404).send({ error: "not found" });
      }

      let stat: Stats;
      let image: Buffer;
      try {
        stat = await fsp.stat(file);
        image = await fsp.readFile(file);
      } catch {
        return reply.code(404).send({ error: "not found" });
      }

      try {
        const thumbnail = await renderThumbnail(image);
        setCacheHeaders(reply, stat);
        return reply.type("image/webp").send(thumbnail);
      } catch (error) {
        // Damaged, or still being written. The browser may make more of it.
        request.log.warn(error, `No thumbnail of ${relative.join("/")}`);
        const original = relative.map(encodeURIComponent).join("/");
        return reply
          .header("cache-control", "no-store")
          .redirect(`${ASSET_PREFIX}/${original}`);
      }
    },
  );
};
