---
"@cappa/plugin-storybook": minor
"@cappa/core": minor
---

Add `wait: { waitForNetworkIdle, waitForSelector, waitForTimeout }` to the plugin options, stories and variants. It replaces the plugin's documented `waitForSelector` and `waitForTimeout` options, which had no effect and now fail with an error that names the new ones.
