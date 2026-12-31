---
"@cappa/core": patch
---

`diff.fastBufferCheck` (on by default) now does what it documents: a screenshot that is byte-for-byte the same as its baseline passes without a pixel comparison. The option was previously accepted but ignored.
