---
"@cappa/plugin-storybook": minor
"@cappa/plugin-pages": minor
---

**Breaking:** `@cappa/core` is a peer dependency, so a plugin uses the one the project's `cappa.config.ts` imports instead of bringing its own. Projects that import `defineConfig` from it already have it installed.
