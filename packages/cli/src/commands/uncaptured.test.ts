import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getLogger, initLogger } from "@cappa/logger";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { config } = vi.hoisted(() => ({
  config: { outputDir: "", diff: { type: "pixel" } },
}));

vi.mock("@cappa/config", () => ({ getConfig: async () => config }));

import { agentCheck } from "./agent";
import { approve } from "./approve";
import { status } from "./status";

/** Against real files: what is at stake is baselines being unlinked. */

const write = async (file: string, content = "") => {
  const target = path.join(config.outputDir, file);
  await fsp.mkdir(path.dirname(target), { recursive: true });
  await fsp.writeFile(target, content);
};

const baselines = async () =>
  (await fsp.readdir(path.join(config.outputDir, "expected"))).sort();

let warn: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  config.outputDir = await fsp.mkdtemp(
    path.join(os.tmpdir(), "cappa-uncaptured-"),
  );
  initLogger(0);
  const logger = getLogger();
  warn = vi.fn();
  logger.warn = warn as unknown as typeof logger.warn;
  process.exitCode = undefined;
});

afterEach(async () => {
  process.exitCode = undefined;
  vi.restoreAllMocks();
  await fsp.rm(config.outputDir, { recursive: true, force: true });
});

describe("baselines without a capture", () => {
  it("approve keeps them on a fresh checkout", async () => {
    await write("expected/a.png");
    await write("expected/b.png");

    await approve({});

    expect(await baselines()).toEqual(["a.png", "b.png"]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("2 baseline(s) have no capture"),
    );
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Nothing to approve"),
    );
  });

  it("approve removes only those a run found deleted", async () => {
    await write("expected/errored.png");
    await write("expected/gone.png");
    await write("actual/cappa-deleted.json", JSON.stringify(["gone"]));

    await approve({});

    expect(await baselines()).toEqual(["errored.png"]);
  });

  it("status still exits 1", async () => {
    await write("expected/a.png");

    await status();

    expect(process.exitCode).toBe(1);
  });

  it("agent check still exits 1, with clean JSON on stdout", async () => {
    await write("expected/a.png");
    const out = vi.spyOn(process.stdout, "write").mockReturnValue(true);

    await agentCheck({ json: true });

    expect(process.exitCode).toBe(1);
    expect(out).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(out.mock.calls[0]?.[0]))).toMatchObject({
      total: 0,
      deleted: 0,
    });
    expect(warn).toHaveBeenCalledOnce();
  });
});
