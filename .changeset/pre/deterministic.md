---
"@cappa/core": minor
"@cappa/config": minor
---

Add `deterministic: true | { time, seed }`: a fixed `Date` (in UTC) and seeded `Math.random()` and `crypto.randomUUID()` on every page load, so relative dates and random placeholders stop failing the diff. Off by default.
