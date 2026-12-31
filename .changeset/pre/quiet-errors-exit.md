---
"@cappa/cli": patch
---

A command that fails, for example because no `cappa.config.ts` exists, now prints the error message and exits with code 1 instead of dumping a Node stack trace. Use `--log-level 4` to see the stack.
