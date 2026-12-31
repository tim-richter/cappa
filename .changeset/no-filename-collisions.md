---
"@cappa/core": minor
"@cappa/plugin-storybook": minor
"@cappa/plugin-pages": minor
---

Stop screenshots from silently overwriting each other when their names come out the same.

- Storybook: stories whose names clash ("With Icon" and "WithIcon") or have no ASCII letters or digits in the name or a part of the title ("日本語") are now named by their story id, e.g. `forms/input/forms-input--with-icon.png`. Their baselines have to be approved again; all other names stay the same.
- Pages: `capture` stops with an error when two pages would share a file, for example because their URLs only differ in the query string. Give each its own `name`. Names in other scripts now work.
- Variants and custom plugins: a task fails when two of its variants, or two tasks, would be saved as the same file. Names that only differ in case count as the same.
