import { describe, expect, it } from "vitest";
import * as publicApi from "./index";
import * as internal from "./internal";

describe("public API", () => {
  // Adding to this list is a promise to keep it until the next major.
  it("is what a config and a plugin need", () => {
    expect(Object.keys(publicApi).sort()).toEqual([
      "attachConsoleLogging",
      "defineConfig",
      "playwright",
    ]);
  });

  it("is part of what cappa's own packages use", () => {
    expect(internal).toMatchObject(publicApi);
  });
});
