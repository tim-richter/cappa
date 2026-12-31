import { describe, expect, it } from "vitest";
import { matchFilter } from "./filter";

const ids = [
  "button--primary",
  "button--primary-large",
  "card--default",
  "docs/Getting-Started",
  "odd--[test]",
];

const match = (filter: string | string[], items = ids) =>
  matchFilter(items, filter, (id) => [id]);

describe("matchFilter", () => {
  it("selects only the exact match when there is one", () => {
    expect(match("button--primary")).toEqual(["button--primary"]);
    expect(match("odd--[test]")).toEqual(["odd--[test]"]);
  });

  it("matches globs against the whole key", () => {
    expect(match("button*")).toEqual([
      "button--primary",
      "button--primary-large",
    ]);
    expect(match("primary*")).toEqual([]);
    expect(match("{card,docs}*")).toEqual(["card--default"]);
    expect(match("docs/*")).toEqual(["docs/Getting-Started"]);
  });

  it("matches anything else as a part of the key", () => {
    expect(match("primary")).toEqual([
      "button--primary",
      "button--primary-large",
    ]);
  });

  it("ignores case, in every way of matching", () => {
    expect(match("CARD--default")).toEqual(["card--default"]);
    expect(match("Docs/*")).toEqual(["docs/Getting-Started"]);
    expect(match("getting")).toEqual(["docs/Getting-Started"]);
  });

  it("selects what any of several patterns matches, once and in order", () => {
    expect(match(["card*", "large", "button--primary"])).toEqual([
      "button--primary",
      "button--primary-large",
      "card--default",
    ]);
  });

  it("selects nothing for an empty pattern", () => {
    expect(match("")).toEqual([]);
    expect(match(["  "])).toEqual([]);
    expect(match([])).toEqual([]);
  });

  it("matches any of an item's keys", () => {
    const shots = [
      { name: "button/primary--dark", taskId: "button--primary" },
      { name: "card/default", taskId: undefined },
    ];
    const keys = (s: (typeof shots)[number]) => [s.name, s.taskId];
    expect(matchFilter(shots, "button--primary", keys)).toEqual([shots[0]]);
    expect(matchFilter(shots, "card/default", keys)).toEqual([shots[1]]);
  });
});
