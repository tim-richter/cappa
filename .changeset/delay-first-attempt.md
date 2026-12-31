---
"@cappa/core": patch
---

Wait the configured `delay` before the first comparison too. It was only applied from the first retry on, so a page that needed it always failed its first attempt, and could fail for good.
