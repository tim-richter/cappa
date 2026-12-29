import { describe, expect, it, vi } from "vitest";
import type { StorybookStory } from "./plugin";
import { buildFilename, waitForStoryConditions } from "./util";

const makeStory = (
  overrides: Partial<StorybookStory> = {},
): StorybookStory => ({
  id: "1",
  name: "Primary",
  title: "Story",
  kind: "Kind",
  story: "Story",
  type: "story",
  ...overrides,
});

describe("buildFilename", () => {
  it("should build a filename for a story", () => {
    const filename = buildFilename(makeStory());
    expect(filename).toBe("story/primary.png");
  });

  it("should build a filename for a story with a folder", () => {
    const filename = buildFilename(
      makeStory({ title: "Folder/Story", name: "Primary" }),
    );
    expect(filename).toBe("folder/story/primary.png");
  });

  it("should build a filename for a story with special characters", () => {
    const filename = buildFilename(
      makeStory({
        title: "Story123!@#$%^&*()",
        name: "Primary123!@#$%^&*()",
      }),
    );
    expect(filename).toBe("story123/primary123.png");
  });

  it("should normalize case to lowercase", () => {
    const filename = buildFilename(
      makeStory({
        title: "features/keys/pages/Create/components/ValueTypeChangeDialog",
        name: "Default",
      }),
    );
    expect(filename).toBe(
      "features/keys/pages/create/components/valuetypechangedialog/default.png",
    );
  });

  it("should produce the same filename regardless of title casing", () => {
    const upper = buildFilename(
      makeStory({
        title: "features/keys/pages/Create/components/ValueTypeChangeDialog",
        name: "Default",
      }),
    );
    const lower = buildFilename(
      makeStory({
        title: "features/keys/pages/create/components/valuetypechangedialog",
        name: "Default",
      }),
    );
    expect(upper).toBe(lower);
  });

  it("should strip hyphens so kebab-case and camelCase produce the same filename", () => {
    const kebab = buildFilename(
      makeStory({
        title: "components/value-type-change-dialog",
        name: "Default",
      }),
    );
    const camel = buildFilename(
      makeStory({
        title: "components/ValueTypeChangeDialog",
        name: "Default",
      }),
    );
    expect(kebab).toBe(camel);
  });
});

describe("waitForStoryConditions", () => {
  const createPage = () => ({
    waitForLoadState: vi.fn(async () => {}),
    waitForSelector: vi.fn(async () => {}),
  });

  it("waits for nothing by default", async () => {
    const page = createPage();
    await waitForStoryConditions(page as never, {});
    expect(page.waitForLoadState).not.toHaveBeenCalled();
    expect(page.waitForSelector).not.toHaveBeenCalled();
  });

  it("captures anyway when the network never goes idle", async () => {
    const page = createPage();
    page.waitForLoadState.mockRejectedValue(new Error("Timeout"));
    await waitForStoryConditions(page as never, {
      waitForNetworkIdle: true,
      waitForSelector: ".ready",
    });
    expect(page.waitForSelector).toHaveBeenCalledWith(".ready", {
      timeout: 15_000,
    });
  });

  it("fails when the selector never appears", async () => {
    const page = createPage();
    page.waitForSelector.mockRejectedValue(new Error("Timeout"));
    await expect(
      waitForStoryConditions(page as never, { waitForSelector: ".ready" }),
    ).rejects.toThrow("Timeout");
  });
});
