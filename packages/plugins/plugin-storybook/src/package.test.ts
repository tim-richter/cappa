import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);

describe("package.json", () => {
  // Storybook 11 resolves an addon given as a directory (getAbsolutePath())
  // only through its `preset`, `manager` or `preview` exports; without one
  // it skips the addon and the cappa decorator never runs.
  it("exports the addon's preview annotations as ./preview", () => {
    expect(pkg.exports["./preview"]).toEqual({
      import: {
        types: "./dist/preview.d.mts",
        default: "./dist/preview.mjs",
      },
      require: {
        types: "./dist/preview.d.cts",
        default: "./dist/preview.cjs",
      },
    });
  });

  it("keeps the preset's previewAnnotations pointing at the same entry", () => {
    const source = readFileSync(
      new URL("./index.esm.ts", import.meta.url),
      "utf8",
    );
    expect(source).toContain('new URL("./preview.mjs", import.meta.url)');
  });

  it("accepts Storybook 9, 10 and 11", () => {
    expect(pkg.peerDependencies.storybook).toBe("^9 || ^10 || ^11");
  });
});
