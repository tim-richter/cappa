import type { Screenshot } from "@cappa/core";
import { describe, expect, it } from "vitest";
import { filterScreenshots } from "./approve";

const newScreenshot = (name: string, actualPath?: string): Screenshot => ({
  id: name,
  name,
  category: "new",
  actualPath: actualPath ?? `actual/${name}.png`,
});

describe("filterScreenshots", () => {
  it("matches name case-insensitively when filter is lowercase", () => {
    const screenshots = [newScreenshot("Button/Primary")];
    expect(filterScreenshots(screenshots, ["button"])).toEqual(screenshots);
  });

  it("matches name case-insensitively when filter is mixed case", () => {
    const screenshots = [newScreenshot("Button/Primary")];
    const filters = ["Button/Primary".toUpperCase().toLowerCase()];
    expect(filterScreenshots(screenshots, filters)).toEqual(screenshots);
  });

  it("matches actualPath case-insensitively", () => {
    const screenshots = [
      newScreenshot("Button/Primary", "actual/Button/Primary.png"),
    ];
    expect(filterScreenshots(screenshots, ["button/primary"])).toEqual(
      screenshots,
    );
  });

  it("returns only screenshots that match at least one filter", () => {
    const btn = newScreenshot("Button/Primary");
    const inp = newScreenshot("Input/Default");
    expect(filterScreenshots([btn, inp], ["button"])).toEqual([btn]);
  });

  it("returns empty array when no screenshots match", () => {
    const screenshots = [newScreenshot("Button/Primary")];
    expect(filterScreenshots(screenshots, ["modal"])).toEqual([]);
  });

  it("matches every screenshot of a task by its id", () => {
    const base = { ...newScreenshot("btn/a"), taskId: "btn--a" };
    const variant = { ...newScreenshot("btn/a--dark"), taskId: "btn--a" };
    const other = { ...newScreenshot("btn/a2"), taskId: "btn--a2" };
    const all = [base, variant, other];
    expect(filterScreenshots(all, ["btn--a"])).toEqual([base, variant]);
    expect(filterScreenshots(all, ["btn--*"])).toEqual(all);
  });

  it("matches a name with its extension", () => {
    const all = [newScreenshot("btn/a"), newScreenshot("btn/a--dark")];
    expect(filterScreenshots(all, ["btn/a.png"])).toEqual([all[0]]);
  });

  it("does not match the directory screenshots are in", () => {
    expect(filterScreenshots([newScreenshot("btn/a")], ["actual"])).toEqual([]);
  });

  it("matches deleted screenshots by name (no actualPath)", () => {
    const deleted: Screenshot = {
      id: "Button/Primary",
      name: "Button/Primary",
      category: "deleted",
      expectedPath: "expected/Button/Primary.png",
    };
    expect(filterScreenshots([deleted], ["button"])).toEqual([deleted]);
  });
});
