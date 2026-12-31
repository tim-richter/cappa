import { describe, expect, it } from "vitest";
import { assignFilenames } from "./filenames";
import type { StorybookStory } from "./plugin";

const story = (id: string, title: string, name: string): StorybookStory => ({
  id,
  title,
  name,
  kind: title,
  story: name,
  type: "story",
});

const assign = (...stories: StorybookStory[]) =>
  Object.fromEntries(assignFilenames(stories));

describe("assignFilenames", () => {
  it("keeps the plain name of a story nothing clashes with", () => {
    expect(
      assign(
        story("forms-input--with-icon", "Forms/Input", "With Icon"),
        story("forms-input--größe", "Forms/Input", "Größe"),
      ),
    ).toEqual({
      "forms-input--with-icon": "forms/input/withicon.png",
      "forms-input--größe": "forms/input/gre.png",
    });
  });

  it("names every story of a clash by its id, and leaves the others alone", () => {
    expect(
      assign(
        story("forms-input--with-icon", "Forms/Input", "With Icon"),
        story("forms-input--icon", "Forms/Input", "WithIcon"),
        story("forms-input--default", "Forms/Input", "Default"),
      ),
    ).toEqual({
      "forms-input--with-icon": "forms/input/forms-input--with-icon.png",
      "forms-input--icon": "forms/input/forms-input--icon.png",
      "forms-input--default": "forms/input/default.png",
    });
  });

  it("tells apart titles that only differ in punctuation", () => {
    const names = assign(
      story("forms-input--default", "Forms/Input", "Default"),
      story("forms-in-put--default", "Forms/In-Put", "Default"),
    );
    expect(new Set(Object.values(names)).size).toBe(2);
  });

  it("falls back to the id when a name has no ASCII letters or digits", () => {
    expect(
      assign(
        story("forms-input--日本語", "Forms/Input", "日本語"),
        story("forms-input--plus", "Forms/Input", "+"),
        story("ボタン--primary", "ボタン", "Primary"),
        story("forms-ボタン--primary", "Forms/ボタン", "Primary"),
      ),
    ).toEqual({
      "forms-input--日本語": "forms/input/forms-input--日本語.png",
      "forms-input--plus": "forms/input/forms-input--plus.png",
      "ボタン--primary": "ボタン--primary.png",
      "forms-ボタン--primary": "forms/forms-ボタン--primary.png",
    });
  });

  it("keeps a hand-written id from leaving its folder", () => {
    const [name] = Object.values(assign(story("../a/b--x", "Forms", "+")));
    expect(name).toBe("forms/-a-b--x.png");
  });
});
