import { composeConfigs } from "storybook/preview-api";
import { describe, expect, it } from "vitest";
import { withCappaDecorator } from "./decorator";
import cappa, * as preview from "./preview";

describe("preview annotations", () => {
  it("returns the decorator and afterEach hook as a CSF Next addon", () => {
    const addon = cappa();
    expect(addon.decorators).toEqual([withCappaDecorator]);
    expect(addon.afterEach).toBe(preview.afterEach);
  });

  // Storybook's own sync of main.ts addons into a CSF Next preview writes a
  // namespace import of `<addon>/preview`; its default export must not hide
  // the named annotations from composeConfigs.
  it("composes as a namespace import", () => {
    const composed = composeConfigs([preview as any]);
    expect(composed.decorators).toEqual([withCappaDecorator]);
    expect(composed.afterEach).toEqual([preview.afterEach]);
  });

  it("composes as a CSF Next addon", () => {
    const composed = composeConfigs([cappa() as any]);
    expect(composed.decorators).toEqual([withCappaDecorator]);
    expect(composed.afterEach).toEqual([preview.afterEach]);
  });
});
