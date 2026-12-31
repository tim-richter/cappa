import type { StorybookStory } from "./plugin";
import { buildFilename } from "./util";

/** Whether `buildFilename` keeps anything of `part`. */
const isNameable = (part: string) => /[a-z0-9]/i.test(part);

/**
 * A name only this story can have: its Storybook id, in the folder of whatever
 * part of its title can be named. Ids may hold letters of any script, and one
 * written by hand may hold anything, a `/` included.
 */
const filenameFromId = (story: StorybookStory): string => {
  const id = story.id
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, "-")
    .toLowerCase();
  const folders = story.title
    .split("/")
    .filter(isNameable)
    .map((part) => part.replace(/[^a-zA-Z0-9]/g, "").toLowerCase());
  return [...folders, `${id}.png`].join("/");
};

/**
 * The filename of every story, by story id.
 *
 * `buildFilename` drops everything but ASCII letters and digits, so "With Icon"
 * and "WithIcon" come out the same and "日本語" comes out empty. Those stories
 * are named by their id instead. All stories of a clash are, not just the
 * later ones: otherwise reordering them would swap their baselines.
 *
 * Pass every story of the Storybook, not a selection, or a story's name would
 * depend on what else was selected.
 */
export const assignFilenames = (
  stories: readonly StorybookStory[],
): Map<string, string> => {
  const plain = stories.map((story) => {
    const parts = [...story.title.split("/").filter(Boolean), story.name];
    return parts.every(isNameable) ? buildFilename(story) : undefined;
  });

  const uses = new Map<string | undefined, number>();
  for (const filename of plain) {
    uses.set(filename, (uses.get(filename) ?? 0) + 1);
  }

  return new Map(
    stories.map((story, index) => {
      const filename = plain[index];
      return [
        story.id,
        filename !== undefined && uses.get(filename) === 1
          ? filename
          : filenameFromId(story),
      ];
    }),
  );
};
