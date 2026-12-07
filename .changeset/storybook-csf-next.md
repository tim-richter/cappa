---
"@cappa/plugin-storybook": minor
---

Support CSF Next. `@cappa/plugin-storybook/preview` now default-exports a `cappa()` addon for `definePreview({ addons: [cappa()] })`, which also types `parameters.cappa` on metas and stories. Storybook ignores the preview annotations an addon contributes from `main.ts` once the preview uses `definePreview`, so until now cappa's decorator never ran in CSF Next projects and every story's `cappa` parameters were ignored.
