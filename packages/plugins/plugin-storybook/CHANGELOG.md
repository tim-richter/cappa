# @cappa/plugin-storybook

## 1.0.0-rc.1

### Patch Changes

- Updated dependencies [af9bde9]
- Updated dependencies [6a9b349]
  - @cappa/core@1.0.0-rc.1
  - @cappa/logger@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- b092cd5: **Breaking:** `@cappa/core` is a peer dependency, so a plugin uses the one the project's `cappa.config.ts` imports instead of bringing its own. Projects that import `defineConfig` from it already have it installed.
- b092cd5: **Breaking:** the `storybookUrl` option is now called `url`. The old name fails with an error that says so.

### Minor Changes

- 3a234bd: Stop screenshots from silently overwriting each other when their names come out the same.
  
  - Storybook: stories whose names clash ("With Icon" and "WithIcon") or have no ASCII letters or digits in the name or a part of the title ("日本語") are now named by their story id, e.g. `forms/input/forms-input--with-icon.png`. Their baselines have to be approved again; all other names stay the same.
  - Pages: `capture` stops with an error when two pages would share a file, for example because their URLs only differ in the query string. Give each its own `name`. Names in other scripts now work.
  - Variants and custom plugins: a task fails when two of its variants, or two tasks, would be saved as the same file. Names that only differ in case count as the same.
- 179c75b: Declare the Node.js version Cappa needs: 22.12 or newer. Older versions already crashed on startup; the CLI now says why.
- 3a234bd: Load every story at the viewport it is captured at. A story used to load at the viewport of whichever story was captured before it and was resized afterwards, so a component that reads the width on mount could look different depending on the order. A story with its own `viewport` is now loaded a second time at that size. Baselines of such stories can change.
- d00aeaf: Fix `defaultViewport`, which was documented but had no effect. If you have it set, stories without their own `viewport` are now captured at that size instead of `screenshot.viewport`, so their baselines need approving again; remove the option to keep them as they are.
- d00aeaf: Add `wait: { waitForNetworkIdle, waitForSelector, waitForTimeout }` to the plugin options, stories and variants. It replaces the plugin's documented `waitForSelector` and `waitForTimeout` options, which had no effect and now fail with an error that names the new ones.

### Patch Changes

- d00aeaf: Wait for a story's play function before capturing each variant. Only the story's own screenshot waited for it, so a variant could be captured halfway through; approve the affected variants again.
- d00aeaf: Load a variant with its own `viewport` at that size, instead of loading it at the story's size and resizing right before the screenshot. Components that read the width on mount now show the right layout, and the waits cover it. Affected variants need approving again.
- Updated dependencies [9f3bf0c]
- Updated dependencies [8f2d60d]
- Updated dependencies [5e1ae37]
- Updated dependencies [d00aeaf]
- Updated dependencies [b092cd5]
- Updated dependencies [d00aeaf]
- Updated dependencies [3a234bd]
- Updated dependencies [d00aeaf]
- Updated dependencies [29bbecc]
- Updated dependencies [598c53b]
- Updated dependencies [b092cd5]
- Updated dependencies [d00aeaf]
- Updated dependencies [5e1ae37]
- Updated dependencies [b2b80cc]
- Updated dependencies [3a234bd]
- Updated dependencies [b092cd5]
- Updated dependencies [d00aeaf]
- Updated dependencies [179c75b]
- Updated dependencies [b092cd5]
- Updated dependencies [598c53b]
- Updated dependencies [b092cd5]
- Updated dependencies [d00aeaf]
- Updated dependencies [9f3bf0c]
- Updated dependencies [d00aeaf]
  - @cappa/core@1.0.0-rc.0
  - @cappa/logger@1.0.0-rc.0

## 0.14.1

### Patch Changes

- Updated dependencies [3648eca]
  - @cappa/core@0.22.0

## 0.14.0

### Minor Changes

- eaa41b7: Support Storybook 11. The `storybook` peer range is now `^9 || ^10 || ^11`, and the package exports a `./preview` entry (the addon's decorator). Storybook 11 no longer resolves an addon given as a package directory through its `main` field, so `getAbsolutePath("@cappa/plugin-storybook")` in `.storybook/main.ts` silently skipped the addon — and with it every story's `cappa` parameters — until now.
- eaa41b7: Support CSF Next. `@cappa/plugin-storybook/preview` now default-exports a `cappa()` addon for `definePreview({ addons: [cappa()] })`, which also types `parameters.cappa` on metas and stories. Storybook ignores the preview annotations an addon contributes from `main.ts` once the preview uses `definePreview`, so until now cappa's decorator never ran in CSF Next projects and every story's `cappa` parameters were ignored.

### Patch Changes

- eaa41b7: Warn when a story renders without the cappa addon instead of hanging. The plugin waited for the addon's decorator to report each story's `cappa` parameters, so a missing addon (not in `main.ts`, or not in `definePreview({ addons })` under CSF Next) stalled the capture. It now notices when Storybook shows the story (or an error) without the decorator, warns once per run with how to register the addon, and captures with the defaults.

## 0.13.1

### Patch Changes

- Updated dependencies [9424e8c]
  - @cappa/core@0.21.0

## 0.13.0

### Minor Changes

- 2bf9c1d: Add `screenshot.scale` (`'css' | 'device'`, default `'css'`). Screenshots were always taken with Playwright's `scale: 'css'`, so a custom `deviceScaleFactor` changed how the page rendered but never the size of the PNG. With `scale: 'device'` the PNG is `deviceScaleFactor` times larger, for sharp captures of small components. Storybook story/variant parameters and plugin-pages per-page options can override it.

### Patch Changes

- Updated dependencies [2bf9c1d]
- Updated dependencies [2bf9c1d]
  - @cappa/core@0.20.0

## 0.12.2

### Patch Changes

- Updated dependencies [0eca3b9]
- Updated dependencies [aecf25c]
  - @cappa/core@0.19.0

## 0.12.1

### Patch Changes

- Updated dependencies [1297141]
  - @cappa/core@0.18.0

## 0.12.0

### Minor Changes

- b913c60: New `screenshot.crop` option crops screenshots to the content actually painted on the page instead of capturing the whole viewport. A small component on a 1920px viewport is mostly empty canvas, which dilutes every diff percentage: one changed word is ~0.01% of the viewport but several percent of the component. The viewport stays the layout size, so responsive styles are unaffected; it becomes the most a screenshot can cover.
  
  - `crop: true` measures `body` with 8px of padding; `{ root, padding }` changes either.
  - Content is what is painted: text, images, SVGs, form controls, and elements with a visible background, border, outline or box-shadow. Full-width wrappers with nothing of their own to draw do not stretch the crop. Portals rendered into `body` (popovers, dialogs) are included, and hidden subtrees and overflow-clipped descendants are not.
  - `@cappa/plugin-storybook` takes `crop` at plugin level, as a story parameter and per variant. `@cappa/plugin-pages` takes it in `defaults` and per page.
  - `ScreenshotSettings.crop` and `measureContentClip` are exported from `@cappa/core` for custom plugins.
  
  Turning `crop` on changes the size of every screenshot, so existing baselines show as changed once.

### Patch Changes

- Updated dependencies [b913c60]
- Updated dependencies [b913c60]
- Updated dependencies [b913c60]
  - @cappa/core@0.17.0

## 0.11.2

### Patch Changes

- 7323d2c: Keep the original error as `cause` when Storybook cannot be reached, so cappa can recognise a refused connection and explain it.
- Updated dependencies [7323d2c]
  - @cappa/core@0.16.0

## 0.11.1

### Patch Changes

- Updated dependencies [540c914]
- Updated dependencies [540c914]
  - @cappa/core@0.15.0

## 0.11.0

### Minor Changes

- 0162c16: `logConsoleEvents` now also accepts a severity (`'error' | 'warn' | 'info' | 'log' | 'debug'`). Only browser console messages at or above that severity are logged, at their matching log level, so `logConsoleEvents: 'error'` surfaces browser errors without raising `--log-level`. `true` and `false` behave as before. Adds the `attachConsoleLogging` helper to `@cappa/core` for plugins.

### Patch Changes

- Updated dependencies [0162c16]
  - @cappa/core@0.14.0

## 0.10.2

### Patch Changes

- Updated dependencies [b0c2cd5]
  - @cappa/core@0.13.2

## 0.10.1

### Patch Changes

- 21556e3: Confine screenshot writes to the screenshot directories.
  
  `variants[].filename` was passed through verbatim into `path.resolve(actual, filename)`, so an absolute path or `../` traversal could write a PNG outside `outputDir`. For `@cappa/plugin-storybook` that name comes from story parameters in the browser, meaning a story could clobber any file the process can write.
  
  `getVariantFilename` now sanitizes an explicit variant filename (separators are kept, traversal, `.`, empty segments and Windows drive prefixes are dropped, falling back to the derived name when nothing usable is left), and `ScreenshotFileSystem` rejects any filename that resolves outside of `actual/`, `expected/` or `diff/` as a hard backstop. `sanitizeScreenshotFilename` is exported for plugin authors.
- Updated dependencies [21556e3]
  - @cappa/core@0.13.1

## 0.10.0

### Minor Changes

- 81fbdd9: Support Storybook args and globals per story and per variant.
  
  `globals` is new on both `parameters.cappa` and a variant's `options`, and merges plugin config →
  story → variant. This is what makes light/dark captures work: a globals-driven theme switcher can
  render one story twice, once per theme. Previously every variant reused the plugin-level globals, so
  two themed variants silently captured the same render twice.
  
  Story-level `args` now takes effect as well. The type has always accepted `parameters.cappa.args`,
  but the story's own screenshot was captured at the URL built during discovery — before the story had
  reported anything — so those args were silently dropped and only a variant's `options.args` were
  applied. A story that sets `args` or `globals` is now reloaded once with the rebuilt URL before cappa
  waits for animations and the play function. Only stories that set them pay for the reload.
  
  If you already had `parameters.cappa.args` in a story file, it starts applying now and that story's
  baseline will change.

## 0.9.0

### Minor Changes

- 98c862e: Carry each story's `importPath` onto its capture task and implement plugin watch
  support with it.
  
  Saving a story file now re-captures only the stories that file declares — the
  story index already knows the mapping. Saving anything else resolves to `null`,
  which re-runs the plugin rather than guessing. `watchPaths` overrides the story
  globs added to the watched set.

### Patch Changes

- 4485e88: Build and type-check with TypeScript 7. The catalog-pinned `typescript` devDependency moves from
  `6.0.3` to `7.0.2`, so declaration files are now emitted by the native compiler. No source or public
  API changes.
- ce7466b: Improve Storybook integration catalog listing: add the `test` category keyword so the addon is
  filterable on the catalog, add a `storybook.icon`, replace the empty `unsupportedFrameworks` with an
  explicit `supportedFrameworks` list, and expand the package README (which the catalog renders as the
  addon page) with installation, setup and configuration docs.
- Updated dependencies [aeaaf3d]
- Updated dependencies [98c862e]
- Updated dependencies [b92b9c4]
- Updated dependencies [aeaaf3d]
- Updated dependencies [aeaaf3d]
- Updated dependencies [4485e88]
- Updated dependencies [180c4a6]
- Updated dependencies [98c862e]
- Updated dependencies [98c862e]
- Updated dependencies [aeaaf3d]
  - @cappa/core@0.13.0
  - @cappa/logger@0.0.12

## 0.8.12

### Patch Changes

- Updated dependencies [84c0de4]
  - @cappa/core@0.12.4

## 0.8.11

### Patch Changes

- 98940bf: update deps
- 52c4271: Normalize story filenames to lowercase to prevent case-sensitivity mismatches between local (macOS, case-insensitive) and CI/Docker (Linux, case-sensitive) environments
- Updated dependencies [98940bf]
  - @cappa/core@0.12.3

## 0.8.10

### Patch Changes

- Updated dependencies [ef49619]
  - @cappa/core@0.12.2

## 0.8.9

### Patch Changes

- Updated dependencies [5548381]
- Updated dependencies [9b49288]
  - @cappa/core@0.12.1

## 0.8.8

### Patch Changes

- 466eb57: fix(cli): exit 1 for new and deleted screenshots so CI catches unreviewed baselines

  New screenshots (no baseline to compare) now return `success: false` instead of `true`, so `capture` exits 1 and the failure report lists them alongside changed screenshots. After all plugins finish, `capture` also checks for deleted screenshots (baselines with no corresponding actual) and exits 1 if any are found. This aligns the exit code with the `onFail` callback, which already included both categories.

## 0.8.7

### Patch Changes

- Updated dependencies [f90c13e]
  - @cappa/core@0.12.0

## 0.8.6

### Patch Changes

- 480735f: update deps
- Updated dependencies [e4c8abc]
- Updated dependencies [480735f]
  - @cappa/core@0.11.0

## 0.8.5

### Patch Changes

- Updated dependencies [fdbc39e]
  - @cappa/core@0.10.0

## 0.8.4

### Patch Changes

- 079307b: update deps
- f13c5da: update deps

## 0.8.3

### Patch Changes

- acbb54d: fix build exports

## 0.8.2

### Patch Changes

- Updated dependencies [a14c04b]
  - @cappa/core@0.9.0

## 0.8.1

### Patch Changes

- 3c247a1: chore: upgrade deps
- Updated dependencies [3c247a1]
  - @cappa/core@0.8.1
  - @cappa/logger@0.0.11

## 0.8.0

### Minor Changes

- eef23fa: Add `connectionTimeout` config option (default: 20s) to prevent indefinite hangs when targets like Storybook are unreachable

### Patch Changes

- Updated dependencies [eef23fa]
  - @cappa/core@0.8.0

## 0.7.1

### Patch Changes

- 6a21106: update dependencies
- Updated dependencies [feff10a]
- Updated dependencies [6a21106]
  - @cappa/core@0.7.3

## 0.7.0

### Minor Changes

- a9b3453: **Breaking:** `includeStories` and `excludeStories` are now predicate functions instead of string arrays.

  - **Before:** `includeStories: ["button--*"]`, `excludeStories: ["*--secondary"]` (glob patterns matched against id, title, name, or path).
  - **After:** `includeStories: (story) => boolean`, `excludeStories: (story) => boolean`. The argument is a `StoryFilterContext` with `id`, `title`, `name`, and `filePath` (`"title/name"`).

  Migrate by replacing glob arrays with functions, e.g. `includeStories: (s) => s.id.startsWith('button--')`. Use `minimatch` in your config if you want glob-style matching. The package no longer depends on `minimatch`.

## 0.6.3

### Patch Changes

- 288b81c: feat(plugin-storybook): add storybook-addon keyword and catalog metadata

## 0.6.2

### Patch Changes

- Updated dependencies [a7b0539]
  - @cappa/core@0.7.2

## 0.6.1

### Patch Changes

- Updated dependencies [21ebbc5]
  - @cappa/core@0.7.1

## 0.6.0

### Minor Changes

- 558a782: feat: improve performance for page initialization

### Patch Changes

- b6d8ad7: Improve screenshot capture performance and stability
- Updated dependencies [b6d8ad7]
- Updated dependencies [558a782]
  - @cappa/core@0.7.0

## 0.5.6

### Patch Changes

- Updated dependencies [b1eb4c8]
  - @cappa/core@0.6.3

## 0.5.5

### Patch Changes

- 66124db: Update dependencies to latest versions
- Updated dependencies [66124db]
  - @cappa/core@0.6.2
  - @cappa/logger@0.0.10

## 0.5.4

### Patch Changes

- 09f5068: chore(deps): upgrade + minimatch security fix
- Updated dependencies [09f5068]
  - @cappa/core@0.6.1

## 0.5.3

### Patch Changes

- 990b71d: fix: build clean

## 0.5.2

### Patch Changes

- ccc1c16: fix diff option typing and runtime handling for pixel and gmsd algorithms across config and Storybook per-screenshot overrides.
- b70bb4e: Add debug logging when screenshot capture waits for a configured `delay`, and add regression tests to verify delay handling in core screenshots and Storybook-provided screenshot options.
- Updated dependencies [ccc1c16]
- Updated dependencies [337f150]
- Updated dependencies [b70bb4e]
- Updated dependencies [5159a52]
  - @cappa/core@0.6.0
  - @cappa/logger@0.0.9

## 0.5.1

### Patch Changes

- Updated dependencies [1606296]
  - @cappa/core@0.5.1

## 0.5.0

### Minor Changes

- 3f392e2: feat: add options to override diff configs on per-screenshot level

### Patch Changes

- Updated dependencies [3f392e2]
- Updated dependencies [11aeef9]
- Updated dependencies [34d27f5]
  - @cappa/core@0.5.0

## 0.4.7

### Patch Changes

- Updated dependencies [5fb1cb5]
  - @cappa/core@0.4.7

## 0.4.6

### Patch Changes

- Updated dependencies [52922a9]
  - @cappa/core@0.4.6

## 0.4.5

### Patch Changes

- Updated dependencies [c3b2cfc]
  - @cappa/core@0.4.5

## 0.4.4

### Patch Changes

- e59bfe7: deps: upgrade dependencies
- Updated dependencies [e59bfe7]
  - @cappa/core@0.4.4

## 0.4.3

### Patch Changes

- 365290f: fix: package files export
- Updated dependencies [365290f]
  - @cappa/logger@0.0.8
  - @cappa/core@0.4.3

## 0.4.2

### Patch Changes

- 1fad7cc: fix: deleted screenshot handling in approve command
- Updated dependencies [1fad7cc]
  - @cappa/logger@0.0.7
  - @cappa/core@0.4.2

## 0.4.1

### Patch Changes

- 298486b: fix: package export types
- Updated dependencies [298486b]
  - @cappa/logger@0.0.6
  - @cappa/core@0.4.1

## 0.4.0

### Minor Changes

- 915be10: Add a `logConsoleEvents` base configuration option that controls whether Playwright console
  messages are logged during captures, and have the Storybook plugin respect the global setting.

### Patch Changes

- Updated dependencies [915be10]
- Updated dependencies [1e8f301]
  - @cappa/core@0.4.0
  - @cappa/logger@0.0.5

## 0.3.3

### Patch Changes

- Updated dependencies [772d0f6]
  - @cappa/core@0.3.1

## 0.3.2

### Patch Changes

- c2614bc: fix: only run storybook exposed code when in cappa

## 0.3.1

### Patch Changes

- fd97a08: fix: emitted types

## 0.3.0

### Minor Changes

- 78c4e4c: feat: support storybook 10

## 0.2.6

### Patch Changes

- 80b44af: feat: add glob pattern for storybook include/exclude options
- Updated dependencies [e0f7f08]
  - @cappa/core@0.3.0

## 0.2.5

### Patch Changes

- Updated dependencies [faa5c05]
  - @cappa/core@0.2.5

## 0.2.4

### Patch Changes

- 6afa8eb: fix: less redundant logs
- Updated dependencies [6afa8eb]
  - @cappa/core@0.2.4

## 0.2.3

### Patch Changes

- Updated dependencies [4068bca]
  - @cappa/core@0.2.3

## 0.2.2

### Patch Changes

- 6526418: fix: actual screenshot error
- Updated dependencies [6526418]
  - @cappa/core@0.2.2

## 0.2.1

### Patch Changes

- 526857a: feat: add variant and play function support
- Updated dependencies [526857a]
  - @cappa/core@0.2.1
  - @cappa/logger@0.0.4

## 0.2.0

### Minor Changes

- 5b1f66f: Add support for capturing screenshot variants and configure Storybook stories to request multiple viewport screenshots.
- 4cd0ee2: Allow configuring Storybook args and globals for captured screenshots.

### Patch Changes

- a1d91c6: feat: add viewport options
- Updated dependencies [5b1f66f]
- Updated dependencies [87c8ab9]
- Updated dependencies [a1d91c6]
- Updated dependencies [88b3648]
  - @cappa/core@0.2.0

## 0.1.3

### Patch Changes

- f6456fb: feat: add retry functionality
- Updated dependencies [f6456fb]
  - @cappa/core@0.1.3
  - @cappa/logger@0.0.3

## 0.1.2

### Patch Changes

- a772b76: Add better logging + cleanup
- Updated dependencies [a772b76]
  - @cappa/core@0.1.2
  - @cappa/logger@0.0.2

## 0.1.1

### Patch Changes

- d640855: Fix server public folder publish
- Updated dependencies [d640855]
  - @cappa/core@0.1.1

## 0.1.0

### Minor Changes

- 78c1423: Add review functionality

### Patch Changes

- Updated dependencies [78c1423]
  - @cappa/core@0.1.0

## 0.0.27

### Patch Changes

- Updated dependencies [8c17aac]
  - @cappa/core@0.0.27

## 0.0.26

### Patch Changes

- Updated dependencies [f232833]
  - @cappa/core@0.0.26

## 0.0.25

### Patch Changes

- e949088: Improve ui freezing styles
- Updated dependencies [e949088]
  - @cappa/core@0.0.25

## 0.0.24

### Patch Changes

- 4e109c5: Fix browsers path discovery
- Updated dependencies [4e109c5]
  - @cappa/core@0.0.24

## 0.0.23

### Patch Changes

- df7a7ec: Add more screenshot options
- Updated dependencies [df7a7ec]
  - @cappa/core@0.0.23

## 0.0.22

### Patch Changes

- 27a570a: Always use png screenshots
- Updated dependencies [27a570a]
  - @cappa/core@0.0.22

## 0.0.21

### Patch Changes

- e01e7c5: Add better report output
- Updated dependencies [e01e7c5]
  - @cappa/core@0.0.21

## 0.0.20

### Patch Changes

- eb34ecb: Add clean option to cli
- Updated dependencies [eb34ecb]
  - @cappa/core@0.0.20

## 0.0.19

### Patch Changes

- 63cf442: Use logging in storybook plugin
- Updated dependencies [63cf442]
  - @cappa/core@0.0.19

## 0.0.18

### Patch Changes

- 3a8b89e: Fix skipped stories and report
- Updated dependencies [3a8b89e]
  - @cappa/core@0.0.18

## 0.0.17

### Patch Changes

- 6d7176e: Fix error reporting
- Updated dependencies [6d7176e]
  - @cappa/core@0.0.17

## 0.0.16

### Patch Changes

- 92d164e: Fix directory creation
- Updated dependencies [92d164e]
  - @cappa/core@0.0.16

## 0.0.15

### Patch Changes

- a41a91e: Add fullPage option
- Updated dependencies [a41a91e]
  - @cappa/core@0.0.15

## 0.0.14

### Patch Changes

- b8af138: Screenshot Creation folders
- Updated dependencies [b8af138]
  - @cappa/core@0.0.14

## 0.0.13

### Patch Changes

- c538974: Replace playwright with playwright-core
- Updated dependencies [c538974]
  - @cappa/core@0.0.13

## 0.0.12

### Patch Changes

- 4e529fd: New options
- Updated dependencies [4e529fd]
  - @cappa/core@0.0.12

## 0.0.11

### Patch Changes

- Updated dependencies [990246d]
  - @cappa/core@0.0.11

## 0.0.10

### Patch Changes

- c8f7bd8: Fix concurrency
- Updated dependencies [c8f7bd8]
  - @cappa/core@0.0.10

## 0.0.9

### Patch Changes

- 37f2587: Fix pages
- Updated dependencies [37f2587]
  - @cappa/core@0.0.9

## 0.0.8

### Patch Changes

- 76854a2: fix context
- Updated dependencies [76854a2]
  - @cappa/core@0.0.8

## 0.0.7

### Patch Changes

- 3c53e57: Reuse playwright pages
- Updated dependencies [3c53e57]
  - @cappa/core@0.0.7

## 0.0.6

### Patch Changes

- 2acecef: Add skip option
- Updated dependencies [2acecef]
  - @cappa/core@0.0.6

## 0.0.5

### Patch Changes

- a8a0d8f: Add delay option
- Updated dependencies [a8a0d8f]
  - @cappa/core@0.0.5

## 0.0.4

### Patch Changes

- Updated dependencies [148b9ca]
  - @cappa/core@0.0.4

## 0.0.3

### Patch Changes

- Updated dependencies [bff1e95]
  - @cappa/core@0.0.3

## 0.0.2

### Patch Changes

- b3d2806: Init
- Updated dependencies [b3d2806]
  - @cappa/core@0.0.2
