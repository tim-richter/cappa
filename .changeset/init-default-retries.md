---
"@cappa/config": patch
"@cappa/cli": patch
---

`cappa init` no longer writes `retries: 2` into the new config. Since `retries` counts the attempts after the first, that was one more than the default.
