---
"@cappa/core": minor
---

Launch Chromium with `--disable-lcd-text`, `--font-render-hinting=none` and `--disable-skia-runtime-opts`, so text no longer renders differently depending on the machine's font settings. Baselines approved on a machine with subpixel text may need approving again. Turn it off with `playwright({ hardenRendering: false })`.
