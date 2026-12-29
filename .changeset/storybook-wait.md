---
"@cappa/plugin-storybook": minor
"@cappa/core": minor
---

Add `wait: { waitForNetworkIdle, waitForSelector, waitForTimeout }` to the plugin options, stories and variants. The plugin's documented `waitForSelector` and `waitForTimeout` options, which had no effect, now work too, but are deprecated in favour of `wait`.
