---
"@cappa/core": major
"@cappa/config": major
---

**Breaking:** the `threshold` of `diff: { type: "gmsd" }` is now called `maxScore`, as it limits the score of the whole image and not, like the `threshold` of `"pixel"`, how much a single pixel may differ. The old name fails with an error that says so.
