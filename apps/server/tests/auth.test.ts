import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TOKEN_HEADER } from "@cappa/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer } from "../src/server";
import { createFakeEngine, type FakeEngine } from "./fakeEngine";

// Real files: what matters is whether an image actually comes back.
vi.unmock("node:fs");
vi.unmock("node:fs/promises");
vi.unmock("fs");
vi.unmock("fs/promises");

const TOKEN = "s3cret";
const IMAGE = "/assets/screenshots/actual/a.png";
const withToken = { [TOKEN_HEADER]: TOKEN };

let dir: string;
let engine: FakeEngine;

const build = (token: string | undefined = TOKEN) =>
  createServer({
    engine,
    outputDir: path.join(dir, "screenshots"),
    uiRoot: path.join(dir, "ui"),
    ui: true,
    logger: false,
    token,
  });

/** What a browser would send back after `setCookie`: the pair alone. */
const cookiePair = (setCookie: unknown) => String(setCookie).split(";")[0];

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cappa-auth-"));
  engine = createFakeEngine();
  for (const [file, content] of [
    ["screenshots/actual/a.png", "image"],
    ["ui/index.html", "<html>ui</html>"],
    ["ui/assets/index.js", "ui()"],
  ] as const) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  }
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("screenshot images behind a token", () => {
  it("are refused without it", async () => {
    const app = await build();

    for (const method of ["GET", "HEAD"] as const) {
      expect((await app.inject({ method, url: IMAGE })).statusCode).toBe(401);
    }
  });

  it("are served with it, in the header or the query", async () => {
    const app = await build();

    for (const request of [
      { url: IMAGE, headers: withToken },
      { url: `${IMAGE}?token=${TOKEN}` },
    ]) {
      const response = await app.inject(request);
      expect(response.statusCode).toBe(200);
      expect(response.body).toBe("image");
    }
  });

  it("are served to an <img> once the page has made an API request", async () => {
    const app = await build();

    const api = await app.inject({ url: "/api/config", headers: withToken });
    const setCookie = String(api.headers["set-cookie"]);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Path=/assets/screenshots");
    expect(setCookie).not.toContain(TOKEN);

    const cookie = `other=1; ${cookiePair(setCookie)}`;
    expect(
      (await app.inject({ url: IMAGE, headers: { cookie } })).statusCode,
    ).toBe(200);
  });

  it("does not let that cookie into the API", async () => {
    const app = await build();
    const api = await app.inject({ url: "/api/config", headers: withToken });
    const cookie = cookiePair(api.headers["set-cookie"]);

    const response = await app.inject({
      url: "/api/config",
      headers: { cookie },
    });

    expect(response.statusCode).toBe(401);
  });

  it("rejects the cookie of a server with another token", async () => {
    const other = await build("another");
    const app = await build();
    const api = await other.inject({
      url: "/api/config",
      headers: { [TOKEN_HEADER]: "another" },
    });

    const response = await app.inject({
      url: IMAGE,
      headers: { cookie: cookiePair(api.headers["set-cookie"]) },
    });

    expect(response.statusCode).toBe(401);
  });

  it("gives no cookie away with a refusal", async () => {
    const app = await build();
    const response = await app.inject({ url: "/api/config" });
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("are open, without a cookie, when there is no token", async () => {
    const app = await createServer({
      engine,
      outputDir: path.join(dir, "screenshots"),
      logger: false,
    });

    expect((await app.inject({ url: IMAGE })).statusCode).toBe(200);
    const api = await app.inject({ url: "/api/config" });
    expect(api.headers["set-cookie"]).toBeUndefined();
  });
});

describe("the token check", () => {
  // The router decodes a path before matching it, so the check has to look at
  // the route that matched and not at the URL as it was sent.
  it.each([
    ["GET", "/%61pi/health"],
    ["GET", "/ap%69/screenshots"],
    ["POST", "/%61pi/runs"],
    ["POST", "/%61pi/screenshots/approve-batch"],
  ] as const)("covers an encoded path: %s %s", async (method, url) => {
    const app = await build();

    const response = await app.inject({
      method,
      url,
      ...(method === "POST" ? { payload: { names: ["a"] } } : {}),
    });

    expect(response.statusCode).toBe(401);
  });

  it("covers API paths that do not exist", async () => {
    const app = await build();
    expect((await app.inject({ url: "/api/nope" })).statusCode).toBe(401);
  });

  it("leaves the UI itself open, so it can say a token is missing", async () => {
    const app = await build();

    for (const url of ["/", "/assets/index.js", "/category/changed"]) {
      expect((await app.inject({ url })).statusCode).toBe(200);
    }
  });
});
