---
"@cappa/core": patch
---

Fix `launchOptions.args` being silently ignored with `playwright({ container })` on Playwright 1.60 and newer. The container's server now runs with `--unsafe`, behind a random path so that only cappa can use it; a new container replaces the running one (`cappa browser down` removes old ones). With `connectOptions.wsEndpoint`, cappa now warns when the server dropped launch arguments.
