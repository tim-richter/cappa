---
"@cappa/config": major
"@cappa/cli": major
---

**Breaking:** unknown options in `cappa.config.ts` are an error, with a suggestion for typos: `unknown option "diff.treshold", did you mean "threshold"?` They used to be ignored, which left the default in place unnoticed. `retries` and `concurrency` have to be whole numbers of at least 0 and 1.
