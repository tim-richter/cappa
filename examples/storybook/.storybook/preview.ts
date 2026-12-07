import { isCappa } from "@cappa/plugin-storybook/browser";
import cappa from "@cappa/plugin-storybook/preview";
import addonA11y from "@storybook/addon-a11y";
import addonDocs from "@storybook/addon-docs";
import { definePreview } from "@storybook/react-vite";

if (isCappa()) {
  // cappa is running
} else {
  // cappa is not running
}

// CSF Next: Storybook ignores the preview annotations addons contribute from
// main.ts, so every addon with preview annotations — cappa included — is
// listed here.
export default definePreview({
  addons: [addonDocs(), addonA11y(), cappa()],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },

    backgrounds: {
      options: {
        light: { name: "Light", value: "#fff" },
        dark: { name: "Dark", value: "#333" },
      },
    },

    a11y: {
      // 'todo' - show a11y violations in the test UI only
      // 'error' - fail CI on a11y violations
      // 'off' - skip a11y checks entirely
      test: "todo",
    },
  },
});
