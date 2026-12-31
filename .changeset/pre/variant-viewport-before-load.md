---
"@cappa/core": patch
"@cappa/plugin-storybook": patch
---

Load a variant with its own `viewport` at that size, instead of loading it at the story's size and resizing right before the screenshot. Components that read the width on mount now show the right layout, and the waits cover it. Affected variants need approving again.
