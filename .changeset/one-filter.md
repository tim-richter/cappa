---
"@cappa/core": minor
"@cappa/protocol": minor
"@cappa/client": minor
"@cappa/cli": minor
---

**Breaking:** `--filter` works the same in `cappa capture` and `cappa approve`. A pattern that is exactly an id or name selects only that one; otherwise it is a glob if it has glob characters, and part of the id or name if not. Case is ignored. `capture` takes several patterns, and `approve` also matches task ids, so `cappa approve` with the filter of a capture approves what it captured. `approve` no longer matches the path of the image file.

Both commands exit 1 when nothing matches, so a typo in a filter does not pass as a green run.
