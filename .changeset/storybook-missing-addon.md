---
"@cappa/plugin-storybook": patch
---

Warn when a story renders without the cappa addon instead of hanging. The plugin waited for the addon's decorator to report each story's `cappa` parameters, so a missing addon (not in `main.ts`, or not in `definePreview({ addons })` under CSF Next) stalled the capture. It now notices when Storybook shows the story (or an error) without the decorator, warns once per run with how to register the addon, and captures with the defaults.
