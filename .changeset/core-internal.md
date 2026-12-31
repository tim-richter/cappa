---
"@cappa/core": minor
"@cappa/config": minor
"@cappa/cli": minor
"@cappa/server": minor
---

**Breaking:** `@cappa/core` only exports what a config or a custom plugin needs: `defineConfig`, `playwright`, `attachConsoleLogging` and the types. The capture engine, comparison, file system and everything else moved to `@cappa/core/internal`, which can change in any release. `ScreenshotTool` is still exported as a type.
