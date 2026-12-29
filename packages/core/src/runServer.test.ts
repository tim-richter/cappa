import { type ChildProcess, spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { initLogger } from "@cappa/logger";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  type Exec,
  ensurePlaywrightContainer,
  installedPlaywrightVersion,
} from "./container";
import { playwright } from "./playwright";
import ScreenshotTool from "./screenshot";

/**
 * A real `playwright run-server`, minus the container around it: whether
 * launch arguments arrive is decided by the server, and it says nothing when
 * it drops them — so mocks cannot tell the difference.
 */
const packageDir = path.dirname(
  createRequire(import.meta.url).resolve("playwright-core/package.json"),
);
const version = installedPlaywrightVersion() as string;

let server: ChildProcess | undefined;
let tool: ScreenshotTool | undefined;

beforeAll(() => {
  initLogger(0);
});
afterEach(async () => {
  await tool?.close();
  server?.kill();
  tool = undefined;
  server = undefined;
});

/** Start the server and resolve with its port. */
const start = (args: string[]) =>
  new Promise<number>((resolve, reject) => {
    server = spawn(
      process.execPath,
      [path.join(packageDir, "cli.js"), "run-server", ...args],
      { stdio: "pipe" },
    );
    server.once("error", reject);
    server.stdout?.on("data", (chunk) => {
      const port = String(chunk).match(/ws:\/\/[^:]+:(\d+)/)?.[1];
      if (port) resolve(Number(port));
    });
  });

/** Connect a tool and return what it warned about. */
const connect = async (wsEndpoint: string) => {
  tool = new ScreenshotTool({
    outputDir: "/tmp",
    browser: { provider: playwright({ connectOptions: { wsEndpoint } }) },
  });
  const warn = vi.spyOn(tool.logger, "warn").mockClear();
  await tool.init();
  return warn.mock.calls.map(([message]) => String(message));
};

const LOCAL = ["--port", "0", "--host", "127.0.0.1"];

describe("launch arguments over run-server", () => {
  it("warns about the ones a server without --unsafe drops", async () => {
    const port = await start(LOCAL);

    expect(await connect(`ws://127.0.0.1:${port}/`)).toEqual([
      expect.stringMatching(
        /ignored these browser launch arguments:.*--disable-skia-runtime-opts.*run-server --unsafe/,
      ),
    ]);
  });

  it("reach the browser the way cappa starts its container", async () => {
    let port = 0;
    // Runs what `<cli> run` would run in the container, on this machine.
    const exec: Exec = async (_, args) => {
      if (args[0] === "inspect") throw new Error("No such object");
      if (args[0] === "port")
        return { stdout: `127.0.0.1:${port}`, stderr: "" };
      if (args[0] === "run") {
        const flags = args.slice(args.indexOf("0.0.0.0") + 1);
        port = await start([...LOCAL, ...flags]);
      }
      return { stdout: "", stderr: "" };
    };

    const container = await ensurePlaywrightContainer({
      version,
      packageDir,
      cli: "docker",
      image: "unused",
      runArgs: [],
      readyTimeout: 20_000,
      exec,
    });

    expect(new URL(container.wsEndpoint).pathname).toMatch(/^\/[0-9a-f]{32}$/);
    expect(await connect(container.wsEndpoint)).toEqual([]);

    // Nobody gets in without the path.
    await expect(connect(`ws://127.0.0.1:${port}/`)).rejects.toThrow();
  });
});
