---
"@cappa/core": minor
"@cappa/config": minor
"@cappa/cli": minor
---

Capture with several browsers in one run: `browser.instances` takes more than one entry. The first browser keeps the names of its screenshots, so existing baselines stay valid, and the others add their own name, such as `button/primary@firefox.png`. An entry can have its own `provider`, for launch options that only fit one browser.
