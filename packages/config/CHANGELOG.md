# @cappa/config

## 1.0.0-rc.1

### Patch Changes

- 6a9b349: `cappa init` no longer writes `retries: 2` into the new config. Since `retries` counts the attempts after the first, that was one more than the default.
- Updated dependencies [af9bde9]
- Updated dependencies [6a9b349]
  - @cappa/core@1.0.0-rc.1
  - @cappa/logger@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- b092cd5: **Breaking:** `@cappa/core` only exports what a config or a custom plugin needs: `defineConfig`, `playwright`, `attachConsoleLogging` and the types. The capture engine, comparison, file system and everything else moved to `@cappa/core/internal`, which can change in any release. `ScreenshotTool` is still exported as a type.
- 598c53b: **Breaking:** the default `maxScore` of `diff: { type: "gmsd" }` is `0.05` instead of `0.1`. Set `maxScore: 0.1` to keep the old limit.
- b092cd5: **Breaking:** the `threshold` of `diff: { type: "gmsd" }` is now called `maxScore`, as it limits the score of the whole image and not, like the `threshold` of `"pixel"`, how much a single pixel may differ. The old name fails with an error that says so.
- b092cd5: **Breaking:** unknown options in `cappa.config.ts` are an error, with a suggestion for typos: `unknown option "diff.treshold", did you mean "threshold"?` They used to be ignored, which left the default in place unnoticed. `retries` and `concurrency` have to be whole numbers of at least 0 and 1.
- b092cd5: **Breaking:** `retries` is now the number of attempts after the first one, and `0` works: it compares once. It used to be the total number of attempts, and `0` meant the default. The default is now `1`, which makes the same two attempts as before. Lower your own setting by one to keep its behaviour.

### Minor Changes

- d00aeaf: Add `deterministic: true | { time, seed }`: a fixed `Date` (in UTC) and seeded `Math.random()` and `crypto.randomUUID()` on every page load, so relative dates and random placeholders stop failing the diff. Off by default.
- 179c75b: Declare the Node.js version Cappa needs: 22.12 or newer. Older versions already crashed on startup; the CLI now says why.
- 598c53b: Capture with several browsers in one run: `browser.instances` takes more than one entry. The first browser keeps the names of its screenshots, so existing baselines stay valid, and the others add their own name, such as `button/primary@firefox.png`. An entry can have its own `provider`, for launch options that only fit one browser.

### Patch Changes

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

## 0.5.2

### Patch Changes

- 3648eca: Capture screenshots in an externally managed Chromium browser with `playwright({ cdpOptions: { endpointURL } })`. Cappa closes its own contexts and leaves the browser running. Keep the CDP endpoint out of connection errors and configuration logs.
- Updated dependencies [3648eca]
  - @cappa/core@0.22.0

## 0.5.1

### Patch Changes

- Updated dependencies [9424e8c]
  - @cappa/core@0.21.0

## 0.5.0

### Minor Changes

- 2bf9c1d: Add `screenshot.scale` (`'css' | 'device'`, default `'css'`). Screenshots were always taken with Playwright's `scale: 'css'`, so a custom `deviceScaleFactor` changed how the page rendered but never the size of the PNG. With `scale: 'device'` the PNG is `deviceScaleFactor` times larger, for sharp captures of small components. Storybook story/variant parameters and plugin-pages per-page options can override it.

### Patch Changes

- Updated dependencies [2bf9c1d]
- Updated dependencies [2bf9c1d]
  - @cappa/core@0.20.0

## 0.4.0

### Minor Changes

- 0eca3b9: Add a `browser` config block shaped like Vitest browser mode's: `provider: playwright({ launchOptions, connectOptions, contextOptions, actionTimeout })`, `headless` and `instances`. Setting `connectOptions.wsEndpoint` connects to a remote Playwright server (e.g. `playwright run-server` in the official Docker image) instead of launching a local browser, forwarding `launchOptions` and `headless` in the `x-playwright-launch-options` header. Connection failures name the problem (no server, timeout, or a version mismatch with the matching Docker image), and a warm browser that disconnects is replaced on the next run instead of failing it. `playwright` is available from the new `@cappa/core/playwright` subpath and the package root. With no `browser` block, behaviour is unchanged.

### Patch Changes

- Updated dependencies [0eca3b9]
- Updated dependencies [aecf25c]
  - @cappa/core@0.19.0

## 0.3.1

### Patch Changes

- Updated dependencies [1297141]
  - @cappa/core@0.18.0

## 0.3.0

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

## 0.2.0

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

### Patch Changes

- Updated dependencies [7323d2c]
  - @cappa/core@0.16.0

## 0.1.4

### Patch Changes

- Updated dependencies [540c914]
- Updated dependencies [540c914]
  - @cappa/core@0.15.0

## 0.1.3

### Patch Changes

- Updated dependencies [0162c16]
  - @cappa/core@0.14.0

## 0.1.2

### Patch Changes

- Updated dependencies [b0c2cd5]
  - @cappa/core@0.13.2

## 0.1.1

### Patch Changes

- Updated dependencies [21556e3]
  - @cappa/core@0.13.1

## 0.1.0

### Minor Changes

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
- 180c4a6: Drive `cappa capture` through a `CaptureEngine`.
  
  `capture` built a `ScreenshotTool` and a `CaptureRunner` by hand while `review` built a
  `LocalEngine` that builds the same two internally — two ways to start a run, and the CLI's
  was the one that skipped the engine's concurrency guard, target cache and typed errors.
  `capture` now starts a run on the engine, renders its event stream, and takes failures from
  `getRun`, so both commands reach a run the same way. Screenshot results for the `onFail`
  payload and the changed-screenshot report are read through `engine.listScreenshots()`
  rather than the filesystem directly.
  
  `@cappa/config` gains `configToEngineOptions(config)`, the config-to-engine mapping the two
  commands were each keeping their own copy of. How long a browser stays warm is left to the
  caller, since it is a per-command policy: `review` uses the configured timeout, and a
  one-shot `capture` keeps no browser warm at all.
  
  No user-visible change — terminal output and exit codes are unchanged.

### Patch Changes

- 180c4a6: Add `cappa serve`, a capture host without the review UI's framing.
  
  `cappa review` assumes a person is about to open a browser: it names itself after
  the UI, prints a URL, and generates an access token off loopback so that URL is
  usable. `cappa serve` is the same server for a machine — `--port`, `--host`,
  `--token`, `--read-only`, `--no-ui` — that logs one structured line and then goes
  quiet. It is what a remote `cappa capture --server` will connect to.
  
  The one deliberate divergence is the token. `review` generates one off loopback
  because a human is reading the URL it prints; `serve` has no such reader, so
  generating one there would produce a daemon nobody can authenticate against.
  Off loopback `serve` requires a token and refuses to start without one, naming
  `--token` and `CAPPA_TOKEN` in the error.
  
  `--token` now falls back to `CAPPA_TOKEN` on both commands, so a CI job need not
  put the token in its process list.
  
  `@cappa/server`'s `createServer` gains a `ui` option, separating "serve the
  review UI" from "run in production mode" — `--no-ui` skips the UI's static files
  and its SPA fallback while leaving `/api/*` untouched.
- 4485e88: Build and type-check with TypeScript 7. The catalog-pinned `typescript` devDependency moves from
  `6.0.3` to `7.0.2`, so declaration files are now emitted by the native compiler. No source or public
  API changes.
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
