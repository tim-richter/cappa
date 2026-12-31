import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const bin = path.resolve(import.meta.dirname, "../bin/cappa.cjs");

/** Run the real entry point in a Node that claims to be `version`. */
const runAs = (version: string) =>
  spawnSync(
    process.execPath,
    [
      "-e",
      `Object.defineProperty(process.versions, "node", { value: ${JSON.stringify(version)} });
       process.argv = [process.argv[0], "cappa", "--version"];
       require(${JSON.stringify(bin)});`,
    ],
    { encoding: "utf8" },
  );

describe("the cappa binary", () => {
  it.each(["18.20.0", "20.19.0", "22.11.0"])(
    "says what it needs on Node %s",
    (version) => {
      const { status, stderr } = runAs(version);
      expect(status).toBe(1);
      expect(stderr.trim()).toBe(
        `cappa needs Node.js 22.12.0 or newer, but this is ${version}.`,
      );
    },
  );

  it.each(["22.12.0", "24.0.0"])(
    "gets past the check on Node %s",
    (version) => {
      expect(runAs(version).stderr).not.toContain("cappa needs Node.js");
    },
  );
});
