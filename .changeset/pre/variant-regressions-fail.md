---
"@cappa/core": minor
"@cappa/protocol": minor
"@cappa/cli": patch
---

Fail a run when a variant changed or is new. `cappa capture` only looked at a story's own screenshot, so a regression in a variant exited 0, also with `--ci` and `--json`. Whether a task passed now follows from every screenshot it took, for every plugin and whatever its `execute` returns, and the failure report names the screenshots. CI runs that passed despite a changed variant will start to fail: review and approve those variants.
