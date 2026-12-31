---
"@cappa/core": patch
---

A story, page or variant with `diff: { type: "pixel" }` is compared by pixels when the config says `"gmsd"`. The type used to be ignored. Switching the type either way starts from the defaults of that type instead of taking over the config's numbers for the other one.
