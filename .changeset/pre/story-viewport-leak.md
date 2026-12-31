---
"@cappa/plugin-storybook": minor
---

Load every story at the viewport it is captured at. A story used to load at the viewport of whichever story was captured before it and was resized afterwards, so a component that reads the width on mount could look different depending on the order. A story with its own `viewport` is now loaded a second time at that size. Baselines of such stories can change.
