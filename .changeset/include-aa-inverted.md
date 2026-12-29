---
"@cappa/core": minor
---

Fix `diff.includeAA`, which did the opposite of what it documents. With the default `includeAA: false`, anti-aliased pixels are now detected and ignored, so sub-pixel differences in fonts and rounded shapes no longer fail a screenshot. With `includeAA: true` they are now counted, so comparisons get stricter than before. Pixel counts can change either way; if you tuned `maxDiffPixels` or `maxDiffPercentage` around the old counts, check whether they are still needed.
