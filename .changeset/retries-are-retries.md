---
"@cappa/core": minor
"@cappa/config": minor
---

**Breaking:** `retries` is now the number of attempts after the first one, and `0` works: it compares once. It used to be the total number of attempts, and `0` meant the default. The default is now `1`, which makes the same two attempts as before. Lower your own setting by one to keep its behaviour.
