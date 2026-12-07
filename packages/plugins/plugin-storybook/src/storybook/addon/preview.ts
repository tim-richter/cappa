import { definePreviewAddon } from "storybook/internal/csf";
import type { ScreenshotOptionsStorybook } from "../../types";
import { withCappaDecorator } from "./decorator";

/**
 * Types the addon adds to a CSF Next project: `parameters.cappa` on every
 * meta and story becomes type-checked once the addon is in `definePreview`.
 */
export interface CappaAddonTypes {
  parameters: {
    cappa?: ScreenshotOptionsStorybook;
  };
}

// The named exports are the classic preview annotations: Storybook loads them
// through the preset's `previewAnnotations`, or as a namespace import.
export const decorators = [withCappaDecorator];

export const parameters = {};

export const afterEach = () => {
  // Set the flag to indicate that the play function has completed
  (window as any).playAfterEach = true;
};

/**
 * The addon for a CSF Next preview. With `definePreview`, Storybook ignores
 * the preview annotations addons contribute through `main.ts`, so cappa has to
 * be listed here as well:
 *
 * ```ts
 * import { definePreview } from "@storybook/react-vite";
 * import cappa from "@cappa/plugin-storybook/preview";
 *
 * export default definePreview({ addons: [cappa()] });
 * ```
 */
export default () =>
  definePreviewAddon<CappaAddonTypes>({ decorators, parameters, afterEach });
