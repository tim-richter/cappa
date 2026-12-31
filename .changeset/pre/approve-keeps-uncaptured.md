---
"@cappa/core": minor
"@cappa/cli": minor
---

Stop `cappa approve` from deleting baselines that were merely not captured: on a fresh checkout, after a filtered run, or when a story or page failed with an error. A screenshot is now only `deleted` when a capture run established that it is gone. `approve`, `status` and `agent check` warn about the other baselines without a capture, and `status` and `agent check` still exit 1 for them. A filtered capture on a fresh checkout no longer fails because of the screenshots it left out.
