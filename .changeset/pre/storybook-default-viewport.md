---
"@cappa/plugin-storybook": minor
---

Fix `defaultViewport`, which was documented but had no effect. If you have it set, stories without their own `viewport` are now captured at that size instead of `screenshot.viewport`, so their baselines need approving again; remove the option to keep them as they are.
