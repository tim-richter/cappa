import { createHmac, timingSafeEqual } from "node:crypto";
import { ASSET_PREFIX, TOKEN_HEADER } from "@cappa/protocol";
import type { FastifyInstance, FastifyRequest } from "fastify";

const digest = (key: string, value: string): string =>
  createHmac("sha256", key).update(value).digest("hex");

const isAssetUrl = (url: string): boolean => url.startsWith(`${ASSET_PREFIX}/`);

/**
 * Whether a request is for the review UI's own static files, or for nothing at
 * all. Those stay open: the UI has to load to say that a token is missing.
 *
 * Decided by the route that matched, not by the URL as sent: the router decodes
 * a path before matching it, so the two can disagree. Every other route needs
 * the token, which covers one added later without anyone thinking of it.
 */
const isPublic = ({ routeOptions, url }: FastifyRequest): boolean =>
  (routeOptions.url === undefined || routeOptions.url === "/*") &&
  !url.startsWith("/api/") &&
  !isAssetUrl(url);

/**
 * Require `token` on the API and on the screenshot images.
 *
 * An `<img>` cannot send a header, so an authorized API response also sets a
 * cookie that opens the images, and nothing else. It is derived from the token
 * instead of holding it: cookies are shared between all ports of a host, so
 * other servers there get to see it. For the same reason its name depends on
 * the token, or two cappa servers would keep replacing each other's.
 */
export const requireToken = (app: FastifyInstance, token: string): void => {
  const cookieDigest = digest(token, "cappa-assets");
  const cookie = `cappa-assets-${cookieDigest.slice(0, 8)}=${cookieDigest.slice(8)}`;

  // Compared as digests, which have equal lengths whatever was sent.
  const expected = Buffer.from(digest("cappa-token", token));
  const isToken = (value: unknown): boolean =>
    typeof value === "string" &&
    timingSafeEqual(Buffer.from(digest("cappa-token", value)), expected);

  app.addHook("onRequest", async (request, reply) => {
    if (isPublic(request)) {
      return;
    }

    const authorized = isToken(
      request.headers[TOKEN_HEADER] ??
        (request.query as { token?: unknown } | undefined)?.token,
    );

    if (authorized) {
      reply.header(
        "set-cookie",
        `${cookie}; Path=${ASSET_PREFIX}; HttpOnly; SameSite=Strict`,
      );
      return;
    }

    const cookies = request.headers.cookie?.split(/;\s*/) ?? [];
    if (
      request.routeOptions.url?.startsWith(ASSET_PREFIX) &&
      cookies.includes(cookie)
    ) {
      return;
    }

    return reply.code(401).send({ error: "Unauthorized" });
  });
};
