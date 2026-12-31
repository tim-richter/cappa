import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { TOKEN_HEADER } from "@cappa/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer } from "../src/server";
import { createFakeEngine } from "./fakeEngine";

vi.unmock("node:fs");
vi.unmock("node:fs/promises");
vi.unmock("fs");
vi.unmock("fs/promises");

const PREFIX = "/assets/screenshots";
const IMMUTABLE = "private, max-age=31536000, immutable";

let dir: string;
let outputDir: string;

const write = (file: string, content: Buffer | string) => {
  const target = path.join(outputDir, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
};

/** A black greyscale PNG. */
const png = (width: number, height: number): Buffer => {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(Buffer.alloc((width + 1) * height))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
};

const build = (token?: string) =>
  createServer({
    engine: createFakeEngine({
      screenshots: [
        {
          id: "1",
          name: "a",
          category: "new",
          actualPath: "actual/a.png",
        },
      ],
    }),
    outputDir,
    logger: false,
    ui: false,
    token,
  });

type App = Awaited<ReturnType<typeof build>>;

const actualPath = async (app: App, url = "/api/screenshots/1") => {
  const body = (await app.inject({ url })).json();
  return String((Array.isArray(body) ? body[0] : body).actualPath);
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cappa-images-"));
  outputDir = path.join(dir, "screenshots");
  write("actual/a.png", png(1200, 3000));
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("image versions", () => {
  it("gives a new image at the same path a new URL", async () => {
    const app = await build();
    const before = await actualPath(app);
    expect(before).toMatch(/^\/assets\/screenshots\/actual\/a\.png\?v=.+/);
    expect(await actualPath(app, "/api/screenshots")).toBe(before);

    write("actual/a.png", png(1200, 2000));

    expect(await actualPath(app)).not.toBe(before);
  });

  it("lets the browser keep an image only under its own version", async () => {
    const app = await build();
    const url = await actualPath(app);
    const cacheControl = async (target: string) =>
      (await app.inject({ url: target })).headers["cache-control"];

    expect(await cacheControl(url)).toBe(IMMUTABLE);
    expect(await cacheControl(`${PREFIX}/actual/a.png`)).toBe(
      "private, no-cache",
    );

    write("actual/a.png", png(1200, 2000));
    expect(await cacheControl(url)).toBe("private, no-cache");
  });
});

describe("thumbnails", () => {
  const THUMBNAIL = `${PREFIX}/thumbnails/actual/a.png`;

  it("are small and cached like the image", async () => {
    const app = await build();
    const url = (await actualPath(app)).replace(PREFIX, `${PREFIX}/thumbnails`);

    const response = await app.inject({ url });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("image/webp");
    expect(response.headers["cache-control"]).toBe(IMMUTABLE);
    expect(response.rawPayload.toString("latin1", 8, 12)).toBe("WEBP");
  });

  it.each([
    "actual/missing.png",
    "actual",
    ".cappa-manifest.json",
    ".cappa-agent/tile.png",
    "actual/%2e%2e/.cappa-agent/tile.png",
    "actual/%2e%2e/%2e%2e/secret.png",
    "%2e%2e/secret.png",
    "actual%2f..%2f..%2fsecret.png",
    "actual/a.png%00",
  ])("answer 404 for %s", async (file) => {
    const image = png(4, 4);
    write(".cappa-manifest.json", "{}");
    write(".cappa-agent/tile.png", image);
    write("../secret.png", image);
    const app = await build();

    const response = await app.inject({ url: `${PREFIX}/thumbnails/${file}` });

    expect(response.statusCode).toBe(404);
  });

  it("fall back to the image when it cannot be read", async () => {
    write("actual/a b.png", "not a png");
    const app = await build();

    const response = await app.inject({
      url: `${PREFIX}/thumbnails/actual/a%20b.png`,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(`${PREFIX}/actual/a%20b.png`);
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("need the token, and open with the image cookie", async () => {
    const app = await build("s3cret");
    expect((await app.inject({ url: THUMBNAIL })).statusCode).toBe(401);

    const { headers } = await app.inject({
      url: "/api/health",
      headers: { [TOKEN_HEADER]: "s3cret" },
    });
    const cookie = String(headers["set-cookie"]).split(";")[0];

    const response = await app.inject({ url: THUMBNAIL, headers: { cookie } });
    expect(response.statusCode).toBe(200);
  });
});

describe("dotfiles in the output folder", () => {
  it.each([
    ".cappa-manifest.json",
    "%2ecappa-manifest.json",
    ".cappa-agent/report.json",
  ])("are not served: %s", async (file) => {
    write(".cappa-manifest.json", "{}");
    write(".cappa-agent/report.json", "{}");
    const app = await build();

    const response = await app.inject({ url: `${PREFIX}/${file}` });

    expect(response.statusCode).toBe(404);
  });
});
