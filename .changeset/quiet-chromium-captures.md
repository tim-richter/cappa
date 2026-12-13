---
"@cappa/core": minor
"@cappa/config": patch
---

Capture screenshots in an externally managed Chromium browser with `playwright({ cdpOptions: { endpointURL } })`. Cappa closes its own contexts and leaves the browser running. Keep the CDP endpoint out of connection errors and configuration logs.
