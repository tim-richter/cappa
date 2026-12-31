# @cappa/core

## 1.0.0-rc.1

### Major Changes

- 6a9b349: **Breaking, types only:** the plugin types no longer default to `any`. `PluginDef<TResult, TContext, TData>` is now `PluginDef<TData, TContext>`, `Plugin` takes both after its options, and what is left out is `unknown`. The result of `execute` has to fit `PluginCaptureResult`, or be nothing. The unused `PluginFunction` type is removed.

### Minor Changes

- af9bde9: The grid of the review UI loads small thumbnails instead of the full screenshots, and the browser keeps every image until it changes. Large projects open and scroll much faster, most of all on a remote host.

### Patch Changes

- @cappa/logger@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- b092cd5: **Breaking:** `@cappa/core` only exports what a config or a custom plugin needs: `defineConfig`, `playwright`, `attachConsoleLogging` and the types. The capture engine, comparison, file system and everything else moved to `@cappa/core/internal`, which can change in any release. `ScreenshotTool` is still exported as a type.
- 598c53b: **Breaking:** the default `maxScore` of `diff: { type: "gmsd" }` is `0.05` instead of `0.1`. Set `maxScore: 0.1` to keep the old limit.
- b092cd5: **Breaking:** the `threshold` of `diff: { type: "gmsd" }` is now called `maxScore`, as it limits the score of the whole image and not, like the `threshold` of `"pixel"`, how much a single pixel may differ. The old name fails with an error that says so.
- b092cd5: **Breaking:** `--filter` works the same in `cappa capture` and `cappa approve`. A pattern that is exactly an id or name selects only that one; otherwise it is a glob if it has glob characters, and part of the id or name if not. Case is ignored. `capture` takes several patterns, and `approve` also matches task ids, so `cappa approve` with the filter of a capture approves what it captured. `approve` no longer matches the path of the image file.
  
  Both commands exit 1 when nothing matches, so a typo in a filter does not pass as a green run.
- b092cd5: **Breaking:** `retries` is now the number of attempts after the first one, and `0` works: it compares once. It used to be the total number of attempts, and `0` meant the default. The default is now `1`, which makes the same two attempts as before. Lower your own setting by one to keep its behaviour.

### Minor Changes

- 9f3bf0c: Stop `cappa approve` from deleting baselines that were merely not captured: on a fresh checkout, after a filtered run, or when a story or page failed with an error. A screenshot is now only `deleted` when a capture run established that it is gone. `approve`, `status` and `agent check` warn about the other baselines without a capture, and `status` and `agent check` still exit 1 for them. A filtered capture on a fresh checkout no longer fails because of the screenshots it left out.
- d00aeaf: Mask every element with a `data-cappa-mask` attribute, without listing a selector. The agent skill's `MASKING.md` covers it, and its example for a page's own `mask` now puts it under `options`, where it takes effect.
- d00aeaf: Add `deterministic: true | { time, seed }`: a fixed `Date` (in UTC) and seeded `Math.random()` and `crypto.randomUUID()` on every page load, so relative dates and random placeholders stop failing the diff. Off by default.
- d00aeaf: Launch Chromium with `--disable-lcd-text`, `--font-render-hinting=none` and `--disable-skia-runtime-opts`, so text no longer renders differently depending on the machine's font settings. Baselines approved on a machine with subpixel text may need approving again. Turn it off with `playwright({ hardenRendering: false })`.
- 5e1ae37: Fix `diff.includeAA`, which did the opposite of what it documents. With the default `includeAA: false`, anti-aliased pixels are now detected and ignored, so sub-pixel differences in fonts and rounded shapes no longer fail a screenshot. With `includeAA: true` they are now counted, so comparisons get stricter than before. Pixel counts can change either way; if you tuned `maxDiffPixels` or `maxDiffPercentage` around the old counts, check whether they are still needed.
- 3a234bd: Stop screenshots from silently overwriting each other when their names come out the same.
  
  - Storybook: stories whose names clash ("With Icon" and "WithIcon") or have no ASCII letters or digits in the name or a part of the title ("日本語") are now named by their story id, e.g. `forms/input/forms-input--with-icon.png`. Their baselines have to be approved again; all other names stay the same.
  - Pages: `capture` stops with an error when two pages would share a file, for example because their URLs only differ in the query string. Give each its own `name`. Names in other scripts now work.
  - Variants and custom plugins: a task fails when two of its variants, or two tasks, would be saved as the same file. Names that only differ in case count as the same.
- d00aeaf: Store the OS and browser build a screenshot was rendered with in its PNG. When a screenshot fails against a baseline rendered somewhere else, the capture output, `cappa status` and the review UI now say so. Matching baselines are not rewritten.
- 179c75b: Declare the Node.js version Cappa needs: 22.12 or newer. Older versions already crashed on startup; the CLI now says why.
- 598c53b: Capture with several browsers in one run: `browser.instances` takes more than one entry. The first browser keeps the names of its screenshots, so existing baselines stay valid, and the others add their own name, such as `button/primary@firefox.png`. An entry can have its own `provider`, for launch options that only fit one browser.
- d00aeaf: Add `wait: { waitForNetworkIdle, waitForSelector, waitForTimeout }` to the plugin options, stories and variants. It replaces the plugin's documented `waitForSelector` and `waitForTimeout` options, which had no effect and now fail with an error that names the new ones.
- 9f3bf0c: Fail a run when a variant changed or is new. `cappa capture` only looked at a story's own screenshot, so a regression in a variant exited 0, also with `--ci` and `--json`. Whether a task passed now follows from every screenshot it took, for every plugin and whatever its `execute` returns, and the failure report names the screenshots. CI runs that passed despite a changed variant will start to fail: review and approve those variants.

### Patch Changes

- 8f2d60d: Update the diff engine to `@blazediff/core-native` 8 and `@blazediff/gmsd` 2. Comparisons are faster, most of all for screenshots whose size changed, and diff images are smaller. Pixel counts and GMSD scores do not change.
- 5e1ae37: Diff images are now compressed. The diff of a 1920x10297 full-page screenshot goes from 79 MB to under 1 MB, which makes the review UI and CI artifacts much lighter.
- d00aeaf: Fix `launchOptions.args` being silently ignored with `playwright({ container })` on Playwright 1.60 and newer. The container's server now runs with `--unsafe`, behind a random path so that only cappa can use it; a new container replaces the running one (`cappa browser down` removes old ones). With `connectOptions.wsEndpoint`, cappa now warns when the server dropped launch arguments.
- 3a234bd: Wait the configured `delay` before the first comparison too. It was only applied from the first retry on, so a page that needed it always failed its first attempt, and could fail for good.
- 29bbecc: `diff.fastBufferCheck` (on by default) now does what it documents: a screenshot that is byte-for-byte the same as its baseline passes without a pixel comparison. The option was previously accepted but ignored.
- b2b80cc: Update `@blazediff/interpret-native` to 7. Interpretation results do not change.
- b092cd5: A story, page or variant with `diff: { type: "pixel" }` is compared by pixels when the config says `"gmsd"`. The type used to be ignored. Switching the type either way starts from the defaults of that type instead of taking over the config's numbers for the other one.
- d00aeaf: Load a variant with its own `viewport` at that size, instead of loading it at the story's size and resizing right before the screenshot. Components that read the width on mount now show the right layout, and the waits cover it. Affected variants need approving again.
- Updated dependencies [179c75b]
  - @cappa/logger@1.0.0-rc.0

## 0.22.0

### Minor Changes

- 3648eca: Capture screenshots in an externally managed Chromium browser with `playwright({ cdpOptions: { endpointURL } })`. Cappa closes its own contexts and leaves the browser running. Keep the CDP endpoint out of connection errors and configuration logs.

## 0.21.0

### Minor Changes

- 9424e8c: `playwright({ container: { build } })` builds the container image from a Dockerfile instead of pulling one. Cappa passes the installed `playwright-core` version as the `PLAYWRIGHT_VERSION` build arg, tags the result `cappa-browser:v<version>-<hash>` and rebuilds only when the version, the Dockerfile's contents, `context`, `target` or `args` change. `build` and `image` are mutually exclusive, and a missing Dockerfile is a config error.
  
  `readyTimeout` now starts once the image exists, so a slow first pull (or build) no longer uses it up.
  
  New exports: `buildPlaywrightImage`, `buildImageTag`, `removePlaywrightImages` and `installedPlaywrightVersion`; `removePlaywrightContainers` takes an optional `image` to remove only the containers running it.

## 0.20.0

### Minor Changes

- 2bf9c1d: Screenshots remember the pixel ratio they were captured at. A screenshot taken with `scale: 'device'` carries its ratio in the PNG (a `cappa:pixelRatio` text chunk plus a standard `pHYs` DPI chunk); 1× screenshots are unchanged. `Screenshot` gains `actualPixelRatio` / `expectedPixelRatio` (absent means 1), read back by `collectScreenshots` and carried by the protocol.
  
  A baseline captured at another ratio now fails at once instead of retrying, with an error that names both ratios; `cappa capture` and `cappa status` mark it `1× → 2×`. The review UI shows every image at its CSS size, so 2× screenshots are no longer displayed at twice their size and a baseline and capture of different ratios line up, with a notice explaining the mismatch.
- 2bf9c1d: Add `screenshot.scale` (`'css' | 'device'`, default `'css'`). Screenshots were always taken with Playwright's `scale: 'css'`, so a custom `deviceScaleFactor` changed how the page rendered but never the size of the PNG. With `scale: 'device'` the PNG is `deviceScaleFactor` times larger, for sharp captures of small components. Storybook story/variant parameters and plugin-pages per-page options can override it.

## 0.19.0

### Minor Changes

- 0eca3b9: Add a `browser` config block shaped like Vitest browser mode's: `provider: playwright({ launchOptions, connectOptions, contextOptions, actionTimeout })`, `headless` and `instances`. Setting `connectOptions.wsEndpoint` connects to a remote Playwright server (e.g. `playwright run-server` in the official Docker image) instead of launching a local browser, forwarding `launchOptions` and `headless` in the `x-playwright-launch-options` header. Connection failures name the problem (no server, timeout, or a version mismatch with the matching Docker image), and a warm browser that disconnects is replaced on the next run instead of failing it. `playwright` is available from the new `@cappa/core/playwright` subpath and the package root. With no `browser` block, behaviour is unchanged.
- aecf25c: Add `playwright({ container })`: cappa starts (or reuses) the official `mcr.microsoft.com/playwright` image for the exact installed `playwright-core` version and connects to it, so a containerised browser no longer needs a hand-matched image tag. The host's `playwright-core` is mounted read-only and run as the server, so versions always match and the container needs no npm access. The container CLI is configurable (`cli: 'podman'`, `nerdctl`, or `CAPPA_CONTAINER_CLI`), as are `image` (`{version}` templated), `runArgs`, `keepAlive` (default `true`) and `readyTimeout`. `exposeNetwork` defaults to `'<loopback>'` so the browser reaches dev servers on localhost; an explicit `connectOptions.wsEndpoint` still wins. New `cappa browser down` removes the containers.

## 0.18.0

### Minor Changes

- 1297141: Agent review no longer labels changes from diff signals. Cappa's diff threshold already absorbs sub-pixel rendering, and the heuristic mislabelled exactly the changes that matter — a larger font read as a harmless shift plus recolour and was never looked at. Now every changed screenshot gets a judgment request and stays pending until a judge records a verdict.
  
  - `cappa agent check` drops `--judge`; results carry a neutral `change` line (`2 regions @ top-left (1.20%)`) for grouping instead of a heuristic `verdict`, and `verdict.source` is gone.
  - `request.json` no longer includes the heuristic label, severity, interpretation summary or region change types, so nothing primes the judge.
  - `cappa agent approve --label` only matches judged screenshots.
  - The skill's judging guide asks the judge to compare sizes and spacing, and to treat the code diff as evidence only for what it should change.
  - `@cappa/core` removes `deriveVerdict`, `buildHeadline`, `SUB_PERCEPTUAL_PIXELS`, `JUDGED_LABELS`, `isJudgedLabel`, `JudgeMode` and `JUDGE_MODES`, and adds `describeChange`. `VERDICT_LABELS` no longer includes `ambiguous`. The agent report format is now version 2; reports from earlier versions are ignored.
  - The review UI shows only judges' verdicts.

## 0.17.0

### Minor Changes

- b913c60: New `screenshot.crop` option crops screenshots to the content actually painted on the page instead of capturing the whole viewport. A small component on a 1920px viewport is mostly empty canvas, which dilutes every diff percentage: one changed word is ~0.01% of the viewport but several percent of the component. The viewport stays the layout size, so responsive styles are unaffected; it becomes the most a screenshot can cover.
  
  - `crop: true` measures `body` with 8px of padding; `{ root, padding }` changes either.
  - Content is what is painted: text, images, SVGs, form controls, and elements with a visible background, border, outline or box-shadow. Full-width wrappers with nothing of their own to draw do not stretch the crop. Portals rendered into `body` (popovers, dialogs) are included, and hidden subtrees and overflow-clipped descendants are not.
  - `@cappa/plugin-storybook` takes `crop` at plugin level, as a story parameter and per variant. `@cappa/plugin-pages` takes it in `defaults` and per page.
  - `ScreenshotSettings.crop` and `measureContentClip` are exported from `@cappa/core` for custom plugins.
  
  Turning `crop` on changes the size of every screenshot, so existing baselines show as changed once.
- b913c60: Screenshots whose size changed are now actually diffed. Before, a size mismatch returned no pixel count, a 200×200 red placeholder as the diff image, and no regions for agent review. Both images are now compared on a canvas padded to the larger width and height, anchored top-left, with each image padded with its own edge background. Only real content in the grown area counts, so a list that gained an item diffs as that item. A size change still never passes.
  
  - Pixel and GMSD comparisons return a real diff image for size changes. Pixel results also carry `dimensions` and, with `diff.interpret`, an interpretation.
  - `cappa agent check` locates regions for size changes and renders `locator.png` and `regions.png` next to `overview.png`. The headline starts with `dimensions changed;`, and a size change is never labelled `noise-likely`.
  - The `noise-likely` sub-perceptual rule now uses an absolute pixel count (`SUB_PERCEPTUAL_PIXELS = 25`) instead of a share of the image, so the same change gets the same label in a tight crop and in a 1920×1080 capture. `SUB_PERCEPTUAL_PERCENT` is replaced by `SUB_PERCEPTUAL_PIXELS`.

### Patch Changes

- b913c60: A screenshot whose images were written in the same millisecond `cappa agent check` started no longer loses its verdict in the review UI. The report's timestamp has whole-millisecond precision and file times have sub-millisecond precision, so such images used to count as newer than the check.

## 0.16.0

### Minor Changes

- 7323d2c: Add a `webServer` config option that starts the app under test before capturing and stops it when done.
  
  ```ts
  export default defineConfig({
    webServer: {
      command: "pnpm storybook --ci",
      url: "http://localhost:6006",
    },
  });
  ```
  
  - Fields: `command`, `url`, `reuseExistingServer` (default `!process.env.CI`), `timeout` (default 60s, measured from spawn), `cwd` (default and base for relative paths: the directory of `cappa.config.ts`), `env`. An array starts several servers in parallel.
  - The engine owns the lifecycle, so `capture`, `capture --watch`, `review`, `serve` and single-screenshot re-capture from the review UI all get it: started on the first run, stopped on close and with the idle browser, started again on the next run. A reused server is never stopped.
  - The whole process tree is stopped (SIGTERM, then SIGKILL after 5s; `taskkill /T /F` on Windows). Output is buffered and shown when the server fails to start; `--log-level 4` streams it.
  - A refused connection from any plugin now reads `Cannot reach <url>: connection refused.` plus what to do about it, and identical errors collapse into one entry in `capture --json` (with a `count`) and in the failure report.
  - `cappa agent init` points out a missing `webServer`, and the bundled skill relies on it instead of starting Storybook by hand.

## 0.15.0

### Minor Changes

- 540c914: Show agent review verdicts in the review UI, add `cappa capture --json`, and stop filtered captures from marking everything else as deleted.
  
  - `collectScreenshots` folds the last `cappa agent check` verdict into changed screenshots as `review` (label, headline, rationale, source, confidence, pending, reviewedAt). It is dropped as soon as either image is newer than the check. `@cappa/protocol` carries it as an optional field. The review UI shows a verdict badge in the list, the grid and the detail header, plus a summary of the headline and its reasons on the detail page.
  - `cappa capture --json` prints one JSON document (`ok`, `tasks`, `screenshots`, `errors`, `results`, `next`) instead of progress output. Info output is muted, while warnings and errors stay on stderr. Broken tasks (`errors`) are kept separate from screenshots that differ (`results`).
  - The review UI's severity and change-type styles now match the lowercase and kebab-case values that current `@blazediff/interpret-native` reports.
  - `cappa capture --filter` no longer empties `actual/` and `diff/`. Before, every screenshot outside the filter lost its capture and showed up as `deleted`, and approving that deleted its baseline. Full runs still start clean.
  - Each capture now removes its screenshot's diff from earlier runs before comparing. A screenshot that was re-captured on its own (from the review UI, or with a filtered run) and now matches no longer stays `changed` because of a leftover diff image.
- 540c914: Add agent visual review. `cappa agent check` labels every changed screenshot (`regression-likely`, `intentional-likely`, `noise-likely` or `ambiguous`) from its diff interpretation — computed on demand when `diff.interpret` is off — and writes judgment requests with small region crops (`locator.png`, `regions.png`) for the ambiguous ones. `cappa agent judge` records an agent's verdict (tied to a fingerprint of the judged images), `cappa agent approve` approves by exact name or verdict label and is refused in CI, and `cappa agent init` installs a Claude Code / Agent Skills skill. `@cappa/core` exports the building blocks (`runAgentCheck`, `deriveVerdict`, `renderJudgmentTiles`, …).
  
  Also fixes the change report ignoring severity colours and change-type labels for the lowercase/kebab-case values current `@blazediff/interpret-native` reports.

## 0.14.0

### Minor Changes

- 0162c16: `logConsoleEvents` now also accepts a severity (`'error' | 'warn' | 'info' | 'log' | 'debug'`). Only browser console messages at or above that severity are logged, at their matching log level, so `logConsoleEvents: 'error'` surfaces browser errors without raising `--log-level`. `true` and `false` behave as before. Adds the `attachConsoleLogging` helper to `@cappa/core` for plugins.

## 0.13.2

### Patch Changes

- b0c2cd5: Fix inverted diff interpretation: additions were reported as deletions and vice versa. The capture comparison passed the fresh screenshot as the baseline and the approved reference as the comparison, but blazediff's `interpret` treats its first argument as the baseline. The comparison now runs `(expected, actual)`. Existing `diff/<name>.json` sidecars are regenerated on the next capture.

## 0.13.1

### Patch Changes

- 21556e3: Confine screenshot writes to the screenshot directories.
  
  `variants[].filename` was passed through verbatim into `path.resolve(actual, filename)`, so an absolute path or `../` traversal could write a PNG outside `outputDir`. For `@cappa/plugin-storybook` that name comes from story parameters in the browser, meaning a story could clobber any file the process can write.
  
  `getVariantFilename` now sanitizes an explicit variant filename (separators are kept, traversal, `.`, empty segments and Windows drive prefixes are dropped, falling back to the derived name when nothing usable is left), and `ScreenshotFileSystem` rejects any filename that resolves outside of `actual/`, `expected/` or `diff/` as a hard backstop. `sanitizeScreenshotFilename` is exported for plugin authors.

## 0.13.0

### Minor Changes

- aeaaf3d: Extract the capture orchestrator out of the CLI into a new `CaptureRunner` in `@cappa/core`.
  
  `CaptureRunner` owns the discover → filter → execute pipeline that previously lived inside the
  `capture` command. It emits a typed, sequence-numbered `RunEvent` stream, supports cancellation via
  `abort()`, and can capture a subset of the discovered tasks (`plugins`, `filter`, `taskIds`). It
  takes an already-initialised `ScreenshotTool`, so a long-lived process can keep one browser warm
  across runs.
  
  `@cappa/core` now also exports `groupScreenshots` and `collectScreenshots` (moved from `@cappa/cli`,
  which was not a published entry point for them), along with the runner types: `RunEvent`,
  `RunSummary`, `RunDetail`, `StartRunRequest`, `TaskStatus`, `Target`, plus `didScreenshotFail`,
  `toTaskStatus`, `filterTasks`, `selectTasks` and `getDeletedScreenshots`.
  
  `cappa capture` is now a consumer of that event stream and renders it to the terminal. Its output,
  exit codes and `onFail` behaviour are unchanged.
- 98c862e: Add watch mode to `LocalEngine`: `startWatch`, `stopWatch`, `getWatchStatus`
  and `subscribeWatch`.
  
  A watch session watches the project, debounces changes (300ms by default), asks
  each plugin which tasks a changed file affects, and drives the existing
  `startRun` with the result — so a watch capture is an ordinary run with the same
  events, the same run store and the same one-run-at-a-time rule. `clearActual` is
  always false, a change arriving during a run is queued rather than rejected, and
  a resolved set larger than `maxTasks` (200) falls back to a filtered full run.
  
  An active session holds a `WarmBrowser` lease that suspends idle eviction, so a
  session left idle does not pay browser start-up on the next save.
- b92b9c4: Fix re-capturing a single screenshot from the review UI
  
  The **Re-capture** button sent the screenshot's *name* as a task id. That is only
  a task id for `@cappa/plugin-pages`: `@cappa/plugin-storybook` writes
  `example/button/primary.png` for the task `example-button--primary`, so every
  click came back `400 CAPPA_UNKNOWN_TARGETS`. Variants never worked either, for
  any plugin.
  
  Nothing on disk recorded the link, so there was nothing to look it up in.
  `CaptureRunner` now records which task produced which screenshot as it captures
  — including variants, whose filenames only `ScreenshotTool` ever sees — into a
  `.cappa-manifest.json` beside `actual/` and `expected/`. `Screenshot` gains an
  optional `taskId` (and `plugin`) read back from it, and the button uses that,
  hiding itself when a screenshot has no recorded task rather than guessing.
  
  The manifest is best-effort throughout: a missing, unreadable or unwritable one
  costs the button and nothing else. A screenshot captured before this release has
  no entry until its next capture.
- aeaaf3d: Add `review.browserIdleTimeout` and shut `cappa review` down cleanly.
  
  `review.browserIdleTimeout` (default `300000`) controls how long the browser stays alive
  between captures started from the interactive UI. Keeping it warm makes an interactive
  capture feel immediate instead of paying browser startup on every click; evicting it once
  idle stops a forgotten review session holding a browser process indefinitely. Set it to `0`
  to shut the browser down after every run. It has no effect on `cappa capture`, which starts
  and stops a browser per invocation either way.
  
  `cappa review` now handles SIGINT and SIGTERM: it closes the HTTP server first so no new run
  can start mid-teardown, then closes the engine, which aborts any active run and shuts the
  browser down — previously a killed review server could leave an orphaned Chromium behind.
  The two closes are independent, so a server that fails to close still cannot prevent the
  browser from being cleaned up, and a second Ctrl-C exits immediately rather than making you
  reach for `kill -9`.
  
  When `cappa review` generates an access token, the URL carrying it is now also logged at
  warning level. It was only printed via `success`, which is suppressed below `-l 3`, so a
  quieter log level produced a token the user could never see — locking them out of their own
  review UI.
- aeaaf3d: Add the capture engine seam, the wire protocol, and a shared config loader.
  
  **New `@cappa/protocol`** — the wire contract (zod schemas plus inferred types) for
  runs, run events, targets, screenshots and every request/response body, together with the
  route table and a `PROTOCOL_VERSION`. Depends only on `zod`: no `node:*`, no
  `playwright-core`, so a browser client can install it without pulling in native diff
  bindings. Compile-time assertions in the package fail the build if its shapes drift from
  `@cappa/core`.
  
  **New `@cappa/config`** — `loadConfig` / `getConfig` moved out of `@cappa/cli` so anything
  that needs to evaluate `cappa.config.ts` can, without depending on the CLI. Both now accept
  an explicit `cwd` (and `getConfig` a `command`) instead of always reading `process.cwd()`
  and `process.argv`.
  
  **`@cappa/core`** gains the engine layer:
  
  - `CaptureEngine` — the interface a UI drives captures through, deliberately
    serializable in both directions so a remote implementation is possible later.
  - `LocalEngine` — in-process implementation. Runs one capture at a time, caches
    discovered targets, validates requested task ids against them, and reads the screenshot
    index from disk on every call rather than caching a snapshot.
  - `WarmBrowser` — keeps the browser alive between runs behind an idle timeout (default 5
    minutes) so an interactive capture does not pay Chromium startup every time.
  - `RunStore` — run registry with a bounded per-run event log and replay from a given
    sequence number, so a dropped event stream can resume without gaps.
  - `ScreenshotStore` / `FsScreenshotStore` — storage interface over screenshot bytes, with
    the local-filesystem implementation.
  - `ScreenshotTool.recycleContexts()` and `closeContexts()` — replace the context pool
    without restarting the browser. A reused browser's pages carry cookies, storage and
    scroll position from the previous run, so a warm engine recycles contexts before each
    run to keep captures identical to a cold CLI run. `close()` now also clears `browser`.
  
  `@cappa/cli` keeps its behaviour; it consumes `@cappa/config` and no longer bundles `jiti`.
- 180c4a6: Carry `ScreenshotTool`'s own output on the run event stream.
  
  `ScreenshotTool` wrote the lines a user actually watches — `Screenshot saved`,
  `Screenshot passed visual comparison`, the retry warnings — straight to the
  global logger. In-process that is fine. With the browser on another machine it
  meant those lines stayed in the *host's* terminal while a
  `cappa capture --server` client showed a run with no commentary.
  
  `CaptureRunner` now installs a log sink on the tool for the duration of a run,
  so its output travels as `log` events like everything else, and removes it again
  afterwards — including when the run throws, since a tool still pointing at a
  finished run's stream would swallow whatever it logged next.
  
  `RunLogLevel` gains `success`, which is the level those lines use. This is a
  wire change, and it lands before `PROTOCOL_VERSION` 1 has ever been published,
  so it is part of what v1 will be rather than a bump.
  
  A remote capture's terminal output is now identical to a local one. The
  exception is a plugin that logs on its own account through `getLogger()`: that
  still goes to the host's terminal. A plugin whose output should reach a remote
  client can log through `screenshotTool.logger`, which is routed into the run
  while one is in flight.
- 98c862e: Add an optional `watch` member to `PluginDef`, so a plugin can map a changed
  file onto the tasks it affects.
  
  `watch.paths` widens what a watch session watches; `watch.resolve(file, tasks)`
  answers with task ids, or `null` for "cannot tell — re-run everything this
  plugin owns". Optional everywhere: a plugin without it keeps working and simply
  contributes its whole task set on any change.

### Patch Changes

- 4485e88: Build and type-check with TypeScript 7. The catalog-pinned `typescript` devDependency moves from
  `6.0.3` to `7.0.2`, so declaration files are now emitted by the native compiler. No source or public
  API changes.
- 98c862e: Shut down cleanly when the browser is already gone.
  
  A Ctrl-C in a terminal is delivered to the whole foreground process group,
  Chromium included, so by the time cappa's signal handler closes the browser
  every context can already be dead — and the resulting protocol error turned a
  clean quit into an uncaught exception. `ScreenshotTool.close` and the CLI's
  signal handlers now treat that as the ordinary case.
- aeaaf3d: Make the server stateful and expose the capture routes.
  
  `createServer` no longer takes a pre-computed `screenshots` array — it takes a `CaptureEngine`
  instead, and reads the screenshot index through it on every request. The open review UI now
  reflects a capture run, or a `cappa` invocation in another terminal, instead of showing the
  snapshot taken when the server booted. The `diff` option is gone; approval belongs to the
  engine.
  
  New routes: `GET /api/plugins`, `GET /api/targets` (`?refresh=1`), `POST /api/runs`,
  `GET /api/runs`, `GET /api/runs/:id`, `POST /api/runs/:id/cancel`, and
  `GET /api/runs/:id/events` — a server-sent event stream that tags each frame with the
  event's sequence number, so a reconnecting client resumes exactly where it left off via
  `Last-Event-ID` (or `?sinceSeq=`). `GET /api/health` now reports the protocol version and
  the server's capabilities.
  
  Two new safety controls, because this server drives a real browser and writes to disk:
  `readOnly` refuses capture, approval and every other mutation, and `token` requires a shared
  secret on every `/api/*` request.
  
  `cappa review` builds a `LocalEngine` from the loaded config and injects it, and gains
  `--port`, `--host`, `--read-only` and `--token`. Binding to a non-loopback host without a
  token now generates one rather than exposing capture control unauthenticated.
  
  `@cappa/core` adds `isRunInProgressError` and `isUnknownTargetsError`. Prefer these over
  `instanceof`: the package ships dual ESM/CJS builds, so an error thrown by a CJS consumer is
  not an `instanceof` the ESM copy's class, and the check fails silently.
- Updated dependencies [4485e88]
  - @cappa/logger@0.0.12

## 0.12.4

### Patch Changes

- 84c0de4: Add `--filter` / `-f` option to the `capture` command to filter tasks by id using a glob pattern. Also exports the `PluginTask` type from `@cappa/core`.

## 0.12.3

### Patch Changes

- 98940bf: update deps

## 0.12.2

### Patch Changes

- ef49619: Fix missing diff images when `diff.interpret` is enabled. The native comparison binding skips writing the diff output file when `interpret: true` is passed, causing ENOENT errors during capture. Interpretation is now fetched in a separate call so the diff image is always produced.

## 0.12.1

### Patch Changes

- 5548381: perf(cli): replace static pre-chunking with work-stealing pool in capture

  Replace fixed chunk assignment with a shared work queue so pages grab the
  next task as soon as they finish the current one. Reuses and extends the
  existing `mapWithConcurrency` utility from `@cappa/core` to support return
  values and worker indices. Eliminates idle tail time when task durations vary.

- 9b49288: perf(core): eliminate redundant PNG decodes and temp-file round-trips in image comparison

  - Pass expected-image file path directly to the native comparator instead of reading into a Buffer and writing back to a temp file
  - Replace full sharp decode for PNG validation with an 8-byte signature check
  - Extract image dimensions from the 24-byte IHDR header instead of a full sharp decode
  - Inject diff metadata directly into the PNG buffer instead of decode/set/re-encode

## 0.12.0

### Minor Changes

- f90c13e: Add opt-in structured diff interpretation via `diff.interpret`. When enabled, changed screenshots get a `diff/<name>.json` sidecar (alongside the diff image) describing _what_ changed — additions, deletions, color shifts and content changes grouped into regions, with a human-readable summary and severity. The sidecar is only written when interpretation is enabled (no extra files appear otherwise), is read back when the review UI and CLI rebuild state from disk, and is exposed on `ChangedScreenshot.diffMeta`.

  When the sidecar is present, the `cappa status` command prints a per-screenshot breakdown of changed screenshots (diff percentage, severity, region count and summary), and the review UI surfaces a severity badge, an interpretation summary banner and interactive, color-coded region overlays on the diff view.

  Interpretation is pixel-diff only and ignored when `diff.type: 'gmsd'`.

## 0.11.0

### Minor Changes

- e4c8abc: add support for keyboard shortcuts for screenshot navigation + approval

### Patch Changes

- 480735f: update deps

## 0.10.0

### Minor Changes

- fdbc39e: Adding a configuration option to override the default port 3000 for the review UI.

## 0.9.0

### Minor Changes

- a14c04b: use core-native instead of core to improve performance

## 0.8.1

### Patch Changes

- 3c247a1: chore: upgrade deps
- Updated dependencies [3c247a1]
  - @cappa/logger@0.0.11

## 0.8.0

### Minor Changes

- eef23fa: Add `connectionTimeout` config option (default: 20s) to prevent indefinite hangs when targets like Storybook are unreachable

## 0.7.3

### Patch Changes

- feff10a: fix deletion in ui
- 6a21106: update dependencies

## 0.7.2

### Patch Changes

- a7b0539: Use sharp instead of pngjs for PNG load/encode in the core package for improved performance. PNG.toBuffer() and PNG.save() are now async; createDiffSizePngImage() is now async.

## 0.7.1

### Patch Changes

- 21ebbc5: Log how long each screenshot capture took in milliseconds at debug level

## 0.7.0

### Minor Changes

- 558a782: feat: improve performance for page initialization

### Patch Changes

- b6d8ad7: Improve screenshot capture performance and stability

## 0.6.3

### Patch Changes

- b1eb4c8: Continue retrying screenshots when image sizes differ instead of failing immediately. Layout shifts and pages still loading can cause transient size mismatches that resolve on subsequent attempts.

  Also fixes the GMSD comparator to skip the comparison algorithm when image dimensions don't match, aligning it with the pixel comparator's behaviour.

## 0.6.2

### Patch Changes

- 66124db: Update dependencies to latest versions
- Updated dependencies [66124db]
  - @cappa/logger@0.0.10

## 0.6.1

### Patch Changes

- 09f5068: chore(deps): upgrade + minimatch security fix

## 0.6.0

### Minor Changes

- 337f150: Add global `screenshot.fullPage` and `screenshot.viewport` configuration.

  Screenshots now default to full-page capture (`fullPage: true`) at the global level. This applies to all plugins (including Storybook) when per-task options don't override it. Set `screenshot.fullPage: false` in `cappa.config.ts` to use viewport-only screenshots by default.

### Patch Changes

- ccc1c16: fix diff option typing and runtime handling for pixel and gmsd algorithms across config and Storybook per-screenshot overrides.
- b70bb4e: Add debug logging when screenshot capture waits for a configured `delay`, and add regression tests to verify delay handling in core screenshots and Storybook-provided screenshot options.
- 5159a52: fix: build
- Updated dependencies [5159a52]
  - @cappa/logger@0.0.9

## 0.5.1

### Patch Changes

- 1606296: Remove deprecated @blazediff/types dependency. Types for pixel comparison now come from @blazediff/core (CoreOptions), and GMSD comparison uses GmsdOptions from @blazediff/gmsd.

## 0.5.0

### Minor Changes

- 3f392e2: feat: add options to override diff configs on per-screenshot level
- 11aeef9: feat: add review.theme config option for dark mode in review UI

### Patch Changes

- 34d27f5: Store diff generation metadata in produced PNG files, including the diff algorithm and configured comparison options. When approving screenshots, copy diff metadata onto approved expected PNGs so baseline images retain the accepted diff context.

## 0.4.7

### Patch Changes

- 5fb1cb5: fix: move playwright-core into peer deps

## 0.4.6

### Patch Changes

- 52922a9: deps: upgrade dependencies

## 0.4.5

### Patch Changes

- c3b2cfc: fix: new diff types

## 0.4.4

### Patch Changes

- e59bfe7: deps: upgrade dependencies

## 0.4.3

### Patch Changes

- 365290f: fix: package files export
- Updated dependencies [365290f]
  - @cappa/logger@0.0.8

## 0.4.2

### Patch Changes

- 1fad7cc: fix: deleted screenshot handling in approve command
- Updated dependencies [1fad7cc]
  - @cappa/logger@0.0.7

## 0.4.1

### Patch Changes

- 298486b: fix: package export types
- Updated dependencies [298486b]
  - @cappa/logger@0.0.6

## 0.4.0

### Minor Changes

- 915be10: Add a `logConsoleEvents` base configuration option that controls whether Playwright console
  messages are logged during captures, and have the Storybook plugin respect the global setting.

### Patch Changes

- Updated dependencies [1e8f301]
  - @cappa/logger@0.0.5

## 0.3.1

### Patch Changes

- 772d0f6: Ensure approving screenshots only updates baselines when actual and expected images differ.

## 0.3.0

### Minor Changes

- e0f7f08: Add an `onFail` configuration callback for failed screenshots and forward environment details to configuration functions.

## 0.2.5

### Patch Changes

- faa5c05: fix: better logs

## 0.2.4

### Patch Changes

- 6afa8eb: fix: less redundant logs

## 0.2.3

### Patch Changes

- 4068bca: fix: correct screenshot handling logic in ScreenshotTool

## 0.2.2

### Patch Changes

- 6526418: fix: actual screenshot error

## 0.2.1

### Patch Changes

- 526857a: feat: add variant and play function support
- Updated dependencies [526857a]
  - @cappa/logger@0.0.4

## 0.2.0

### Minor Changes

- 5b1f66f: Add support for capturing screenshot variants and configure Storybook stories to request multiple viewport screenshots.
- 88b3648: Centralize screenshot directory management in the core package and update the CLI and server to consume the shared helpers.

### Patch Changes

- 87c8ab9: Document how screenshot retries work in the docs so users know how to
  configure and reason about the behaviour.
- a1d91c6: feat: add viewport options

## 0.1.3

### Patch Changes

- f6456fb: feat: add retry functionality
- Updated dependencies [f6456fb]
  - @cappa/logger@0.0.3

## 0.1.2

### Patch Changes

- a772b76: Add better logging + cleanup
- Updated dependencies [a772b76]
  - @cappa/logger@0.0.2

## 0.1.1

### Patch Changes

- d640855: Fix server public folder publish

## 0.1.0

### Minor Changes

- 78c1423: Add review functionality

## 0.0.27

### Patch Changes

- 8c17aac: Remove sandboxing

## 0.0.26

### Patch Changes

- f232833: Increase deviceScaleFactor

## 0.0.25

### Patch Changes

- e949088: Improve ui freezing styles

## 0.0.24

### Patch Changes

- 4e109c5: Fix browsers path discovery

## 0.0.23

### Patch Changes

- df7a7ec: Add more screenshot options

## 0.0.22

### Patch Changes

- 27a570a: Always use png screenshots

## 0.0.21

### Patch Changes

- e01e7c5: Add better report output

## 0.0.20

### Patch Changes

- eb34ecb: Add clean option to cli

## 0.0.19

### Patch Changes

- 63cf442: Use logging in storybook plugin

## 0.0.18

### Patch Changes

- 3a8b89e: Fix skipped stories and report

## 0.0.17

### Patch Changes

- 6d7176e: Fix error reporting

## 0.0.16

### Patch Changes

- 92d164e: Fix directory creation

## 0.0.15

### Patch Changes

- a41a91e: Add fullPage option

## 0.0.14

### Patch Changes

- b8af138: Screenshot Creation folders

## 0.0.13

### Patch Changes

- c538974: Replace playwright with playwright-core

## 0.0.12

### Patch Changes

- 4e529fd: New options

## 0.0.11

### Patch Changes

- 990246d: Fix

## 0.0.10

### Patch Changes

- c8f7bd8: Fix concurrency

## 0.0.9

### Patch Changes

- 37f2587: Fix pages

## 0.0.8

### Patch Changes

- 76854a2: fix context

## 0.0.7

### Patch Changes

- 3c53e57: Reuse playwright pages

## 0.0.6

### Patch Changes

- 2acecef: Add skip option

## 0.0.5

### Patch Changes

- a8a0d8f: Add delay option

## 0.0.4

### Patch Changes

- 148b9ca: Fix dist folder

## 0.0.3

### Patch Changes

- bff1e95: Fix types

## 0.0.2

### Patch Changes

- b3d2806: Init
