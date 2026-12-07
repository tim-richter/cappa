---
"@cappa/plugin-storybook": minor
---

Support Storybook 11. The `storybook` peer range is now `^9 || ^10 || ^11`, and the package exports a `./preview` entry (the addon's decorator). Storybook 11 no longer resolves an addon given as a package directory through its `main` field, so `getAbsolutePath("@cappa/plugin-storybook")` in `.storybook/main.ts` silently skipped the addon — and with it every story's `cappa` parameters — until now.
