# @cappa/core

What `cappa.config.ts` and custom plugins for [Cappa](https://github.com/tim-richter/cappa) import.

```ts
import { defineConfig } from "@cappa/core";
import { cappaPluginPages } from "@cappa/plugin-pages";

export default defineConfig({
  outputDir: "screenshots",
  plugins: [cappaPluginPages({ pages: [{ url: "http://localhost:3000" }] })],
});
```

- `defineConfig` types the config.
- `playwright` configures the browser (also at `@cappa/core/playwright`).
- `Plugin`, `ScreenshotTool` and the other types are for writing a plugin.
- `attachConsoleLogging` logs the browser console of a page a plugin opened itself.

`@cappa/core/internal` is for Cappa's own packages. It is not covered by semantic versioning and changes in
any release.
