import fs from "node:fs";
import path from "node:path";
import type { CaptureEngine } from "@cappa/core/internal";
import {
  ASSET_PREFIX,
  type Capabilities,
  PROTOCOL_VERSION,
} from "@cappa/protocol";
import compress from "@fastify/compress";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { requireToken } from "./auth";
import { setCacheHeaders, thumbnailsPlugin } from "./images";
import { runsPlugin } from "./runs";
import { screenshotsPlugin } from "./screenshots";
import { isLoopbackHost, resolveFromHere } from "./util";
import { watchPlugin } from "./watch";

declare module "fastify" {
  interface FastifyInstance {
    /**
     * The capture engine, injected rather than constructed.
     *
     * The server never loads `cappa.config.ts`: plugins are live closures, so
     * only the process that evaluated the config can hold them. Taking the
     * engine by injection is what keeps a remote engine a drop-in replacement.
     */
    engine: CaptureEngine;
    outputDir: string;
    readOnly: boolean;
  }
}

export interface StartServerOptions {
  engine: CaptureEngine;
  outputDir: string;
  isProd?: boolean;
  uiRoot?: string;
  logger?: boolean;
  /** Theme for the review UI: 'light' or 'dark' */
  theme?: "light" | "dark";
  /**
   * Refuse capture, approval and every other mutation.
   *
   * For serving a CI artifact, where the browser-driving routes have no
   * business being reachable.
   */
  readOnly?: boolean;
  /**
   * Shared secret required on every `/api/*` request and screenshot image.
   *
   * Omit for a loopback bind. Anything reachable from the network must set one:
   * this server drives a real browser and writes to disk.
   */
  token?: string;
  /**
   * Serve the review UI.
   *
   * Defaults to whatever `isProd` resolves to, which is what `cappa review`
   * wants. A host that only exists for a remote `cappa capture` has no reader,
   * so it turns this off and answers `/api/*` alone — the UI's static files and
   * its SPA fallback are simply never registered, and `/` 404s like any other
   * unknown route.
   */
  ui?: boolean;
}

export async function createServer(opts: StartServerOptions) {
  const app = Fastify({ logger: opts.logger ?? true });

  const readOnly = opts.readOnly ?? false;

  app.decorate("engine", opts.engine);
  app.decorate("outputDir", opts.outputDir);
  app.decorate("readOnly", readOnly);

  await app.register(compress);

  if (opts.token) {
    requireToken(app, opts.token);
  }

  const capabilities: Capabilities = {
    capture: !readOnly,
    approve: !readOnly,
    events: true,
    // Only an engine that can see the files can watch them. A remote engine
    // behind this server cannot, and the UI has to be able to tell.
    watch: !readOnly && typeof opts.engine.startWatch === "function",
  };

  app.get("/api/health", async () => ({
    ok: true,
    protocolVersion: PROTOCOL_VERSION,
    capabilities,
  }));

  app.get("/api/config", async () => ({
    theme: opts.theme ?? "light",
    readOnly,
  }));

  await app.register(runsPlugin, { prefix: "/api" });

  await app.register(watchPlugin, { prefix: "/api" });

  await app.register(screenshotsPlugin, { prefix: "/api/screenshots" });

  await app.register(thumbnailsPlugin);

  if (fs.existsSync(opts.outputDir)) {
    app.register(fastifyStatic, {
      root: path.resolve(opts.outputDir),
      prefix: ASSET_PREFIX,
      decorateReply: false,
      // Cappa's own bookkeeping, not images: the manifest, the agent's report.
      dotfiles: "ignore",
      setHeaders: (reply, _path, stat) => setCacheHeaders(reply, stat),
    });
  }

  const isProd = opts.isProd ?? process.env.NODE_ENV === "production";

  if (opts.ui ?? isProd) {
    // Prod: serve baked UI
    const uiRoot =
      opts.uiRoot ?? process.env.UI_ROOT ?? resolveFromHere("../public");

    app.register(fastifyStatic, {
      root: path.resolve(uiRoot),
      prefix: "/",
    });

    // SPA fallback (non-API → index.html)
    app.setNotFoundHandler((req, reply) => {
      if (req.raw.url?.startsWith("/api/")) {
        reply.code(404).send({ error: "not found" });
        return;
      }
      reply.sendFile("index.html");
    });
  }

  return app;
}

export { isLoopbackHost };
