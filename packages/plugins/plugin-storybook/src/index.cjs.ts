export const previewAnnotations = [require.resolve("./preview.cjs")];

export type {
  StorybookPluginOptions,
  StoryFilterContext,
} from "./cappa/plugin";
export { cappaPluginStorybook } from "./cappa/plugin";
export type {
  ScreenshotOptionsStorybook as CappaStorybookOptions,
  StoryWaitOptions,
} from "./types";
