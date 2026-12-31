# @cappa/cli

## 1.0.0-rc.1

### Patch Changes

- 6a9b349: `cappa init` no longer writes `retries: 2` into the new config. Since `retries` counts the attempts after the first, that was one more than the default.
- Updated dependencies [af9bde9]
- Updated dependencies [6a9b349]
- Updated dependencies [af9bde9]
- Updated dependencies [6a9b349]
- Updated dependencies [af9bde9]
  - @cappa/server@1.0.0-rc.1
  - @cappa/core@1.0.0-rc.1
  - @cappa/config@1.0.0-rc.1
  - @cappa/client@1.0.0-rc.1
  - @cappa/logger@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- b092cd5: **Breaking:** `@cappa/core` only exports what a config or a custom plugin needs: `defineConfig`, `playwright`, `attachConsoleLogging` and the types. The capture engine, comparison, file system and everything else moved to `@cappa/core/internal`, which can change in any release. `ScreenshotTool` is still exported as a type.
- b092cd5: **Breaking:** `--filter` works the same in `cappa capture` and `cappa approve`. A pattern that is exactly an id or name selects only that one; otherwise it is a glob if it has glob characters, and part of the id or name if not. Case is ignored. `capture` takes several patterns, and `approve` also matches task ids, so `cappa approve` with the filter of a capture approves what it captured. `approve` no longer matches the path of the image file.
  
  Both commands exit 1 when nothing matches, so a typo in a filter does not pass as a green run.
- b092cd5: **Breaking:** unknown options in `cappa.config.ts` are an error, with a suggestion for typos: `unknown option "diff.treshold", did you mean "threshold"?` They used to be ignored, which left the default in place unnoticed. `retries` and `concurrency` have to be whole numbers of at least 0 and 1.

### Minor Changes

- 9f3bf0c: Stop `cappa approve` from deleting baselines that were merely not captured: on a fresh checkout, after a filtered run, or when a story or page failed with an error. A screenshot is now only `deleted` when a capture run established that it is gone. `approve`, `status` and `agent check` warn about the other baselines without a capture, and `status` and `agent check` still exit 1 for them. A filtered capture on a fresh checkout no longer fails because of the screenshots it left out.
- d00aeaf: Store the OS and browser build a screenshot was rendered with in its PNG. When a screenshot fails against a baseline rendered somewhere else, the capture output, `cappa status` and the review UI now say so. Matching baselines are not rewritten.
- 179c75b: Declare the Node.js version Cappa needs: 22.12 or newer. Older versions already crashed on startup; the CLI now says why.
- 598c53b: Capture with several browsers in one run: `browser.instances` takes more than one entry. The first browser keeps the names of its screenshots, so existing baselines stay valid, and the others add their own name, such as `button/primary@firefox.png`. An entry can have its own `provider`, for launch options that only fit one browser.

### Patch Changes

- d00aeaf: Mask every element with a `data-cappa-mask` attribute, without listing a selector. The agent skill's `MASKING.md` covers it, and its example for a page's own `mask` now puts it under `options`, where it takes effect.
- 1ae412d: A command that fails, for example because no `cappa.config.ts` exists, now prints the error message and exits with code 1 instead of dumping a Node stack trace. Use `--log-level 4` to see the stack.
- 179c75b: Security: enforce the access token everywhere. With a token set, screenshot images were served without it, and a specially encoded URL could reach the API without it too, capture and approval included. Update if you expose `cappa review` or `cappa serve` beyond your own machine. The review UI keeps working as before; scripts that fetch images have to send the token.
- 9f3bf0c: Fail a run when a variant changed or is new. `cappa capture` only looked at a story's own screenshot, so a regression in a variant exited 0, also with `--ci` and `--json`. Whether a task passed now follows from every screenshot it took, for every plugin and whatever its `execute` returns, and the failure report names the screenshots. CI runs that passed despite a changed variant will start to fail: review and approve those variants.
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
- Updated dependencies [472bdea]
- Updated dependencies [3a234bd]
- Updated dependencies [b092cd5]
- Updated dependencies [b092cd5]
- Updated dependencies [d00aeaf]
- Updated dependencies [179c75b]
- Updated dependencies [b092cd5]
- Updated dependencies [598c53b]
- Updated dependencies [44f16b4]
- Updated dependencies [b092cd5]
- Updated dependencies [d00aeaf]
- Updated dependencies [179c75b]
- Updated dependencies [9f3bf0c]
- Updated dependencies [d00aeaf]
  - @cappa/core@1.0.0-rc.0
  - @cappa/config@1.0.0-rc.0
  - @cappa/server@1.0.0-rc.0
  - @cappa/client@1.0.0-rc.0
  - @cappa/logger@1.0.0-rc.0

## 0.21.1

### Patch Changes

- Updated dependencies [3648eca]
  - @cappa/core@0.22.0
  - @cappa/config@0.5.2
  - @cappa/server@0.11.2
  - @cappa/client@0.11.0

## 0.21.0

### Minor Changes

- 9424e8c: `cappa browser build [--cli <cli>]` rebuilds the `playwright({ container: { build } })` image (the layer cache still applies) for changes cappa cannot see, such as files the Dockerfile `COPY`s, then removes the containers still running the previous build. `cappa browser down --images` also removes every image cappa built; plain `browser down` still removes containers only.

### Patch Changes

- Updated dependencies [9424e8c]
  - @cappa/core@0.21.0
  - @cappa/server@0.11.1
  - @cappa/client@0.11.0
  - @cappa/config@0.5.1

## 0.20.0

### Minor Changes

- 2bf9c1d: Screenshots remember the pixel ratio they were captured at. A screenshot taken with `scale: 'device'` carries its ratio in the PNG (a `cappa:pixelRatio` text chunk plus a standard `pHYs` DPI chunk); 1× screenshots are unchanged. `Screenshot` gains `actualPixelRatio` / `expectedPixelRatio` (absent means 1), read back by `collectScreenshots` and carried by the protocol.
  
  A baseline captured at another ratio now fails at once instead of retrying, with an error that names both ratios; `cappa capture` and `cappa status` mark it `1× → 2×`. The review UI shows every image at its CSS size, so 2× screenshots are no longer displayed at twice their size and a baseline and capture of different ratios line up, with a notice explaining the mismatch.
- 2a176b9: `cappa review` and `cappa serve` move to the next free port when the requested one is taken (up to 20 ports on), warn, and print the URL they actually bound. `serve`'s structured `port=` line reports the bound port. Pass `--strict-port` to exit with an error instead.
  
  A loopback bind now also listens on the other loopback address (`::1` for `127.0.0.1` and vice versa), and a port taken on either counts as in use, so the printed `localhost` URL can no longer reach a different server holding the other address. `--host localhost` binds `127.0.0.1` plus `::1`, bracketed IPv6 hosts (`--host [::1]`) bind correctly, and URLs for other `127.x` or IPv6 hosts print the literal address instead of `localhost`.

### Patch Changes

- Updated dependencies [2bf9c1d]
- Updated dependencies [2bf9c1d]
  - @cappa/core@0.20.0
  - @cappa/server@0.11.0
  - @cappa/config@0.5.0
  - @cappa/client@0.11.0

## 0.19.0

### Minor Changes

- aecf25c: Add `playwright({ container })`: cappa starts (or reuses) the official `mcr.microsoft.com/playwright` image for the exact installed `playwright-core` version and connects to it, so a containerised browser no longer needs a hand-matched image tag. The host's `playwright-core` is mounted read-only and run as the server, so versions always match and the container needs no npm access. The container CLI is configurable (`cli: 'podman'`, `nerdctl`, or `CAPPA_CONTAINER_CLI`), as are `image` (`{version}` templated), `runArgs`, `keepAlive` (default `true`) and `readyTimeout`. `exposeNetwork` defaults to `'<loopback>'` so the browser reaches dev servers on localhost; an explicit `connectOptions.wsEndpoint` still wins. New `cappa browser down` removes the containers.

### Patch Changes

- Updated dependencies [0eca3b9]
- Updated dependencies [aecf25c]
  - @cappa/core@0.19.0
  - @cappa/config@0.4.0
  - @cappa/server@0.10.4
  - @cappa/client@0.10.0

## 0.18.0

### Minor Changes

- 1297141: Agent review no longer labels changes from diff signals. Cappa's diff threshold already absorbs sub-pixel rendering, and the heuristic mislabelled exactly the changes that matter — a larger font read as a harmless shift plus recolour and was never looked at. Now every changed screenshot gets a judgment request and stays pending until a judge records a verdict.
  
  - `cappa agent check` drops `--judge`; results carry a neutral `change` line (`2 regions @ top-left (1.20%)`) for grouping instead of a heuristic `verdict`, and `verdict.source` is gone.
  - `request.json` no longer includes the heuristic label, severity, interpretation summary or region change types, so nothing primes the judge.
  - `cappa agent approve --label` only matches judged screenshots.
  - The skill's judging guide asks the judge to compare sizes and spacing, and to treat the code diff as evidence only for what it should change.
  - `@cappa/core` removes `deriveVerdict`, `buildHeadline`, `SUB_PERCEPTUAL_PIXELS`, `JUDGED_LABELS`, `isJudgedLabel`, `JudgeMode` and `JUDGE_MODES`, and adds `describeChange`. `VERDICT_LABELS` no longer includes `ambiguous`. The agent report format is now version 2; reports from earlier versions are ignored.
  - The review UI shows only judges' verdicts.

### Patch Changes

- Updated dependencies [1297141]
  - @cappa/core@0.18.0
  - @cappa/server@0.10.3
  - @cappa/client@0.10.0
  - @cappa/config@0.3.1

## 0.17.1

### Patch Changes

- b913c60: The agent skill's `JUDGING.md` now describes size changes. They come with regions located on a padded canvas plus `overview.png`, instead of an overview alone.
- Updated dependencies [b913c60]
- Updated dependencies [b913c60]
- Updated dependencies [b913c60]
  - @cappa/core@0.17.0
  - @cappa/config@0.3.0
  - @cappa/server@0.10.2
  - @cappa/client@0.10.0

## 0.17.0

### Minor Changes

- 8927986: `cappa agent init --judge-model <model>` pins the `cappa-judge` subagent to a model that can read images (`provider/model` for OpenCode, an alias or model id for Claude Code). Before, the judge always ran on the calling model, so a text-only main agent got a judge that could not see the crops. Other changes to the judge and the skill:
  
  - A judge that cannot read images says so and records nothing, instead of guessing verdicts.
  - When `cappa-judge` is installed, the skill always hands judging to it, so a pinned judge is never bypassed. Large reviews are split across several judges running in parallel.
  - The Claude Code judge's Bash is now restricted by a `PreToolUse` hook (`cappa agent guard`) to `cappa agent check|judge` and read-only git.
  - The OpenCode judge no longer allow-lists bash commands: its patterns matched command text literally and broke when the runner, shell or quoting differed. It still cannot edit files, fetch from the web or start other agents.
  - Both judges share one body that follows the skill's `JUDGING.md`. The OpenCode judge follows the `.claude` copy of the skill when OpenCode reads that one.
  - The skill no longer suggests writing `verdict.json` by hand; verdicts go through `cappa agent judge`.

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

### Patch Changes

- Updated dependencies [7323d2c]
  - @cappa/core@0.16.0
  - @cappa/config@0.2.0
  - @cappa/server@0.10.1
  - @cappa/client@0.10.0

## 0.15.1

### Patch Changes

- 2b356b1: `cappa agent init` run inside a workspace package (e.g. `pnpm -F web exec cappa agent init`) now installs the skill at the workspace root, where agents look for it, and writes a runner that switches into the package (`pnpm -C packages/web exec cappa`) instead of falling back to `npx cappa`.

## 0.15.0

### Minor Changes

- 74f05e1: Agent review hardening:
  
  - `cappa agent approve` refuses screenshots whose current verdict is `regression-likely`. If the change is intended, judge it `intentional-likely` first. Pass `--allow-regression` to approve a regression anyway.
  - `cappa agent init` installs a `cappa-judge` subagent for Claude Code (`.claude/agents/cappa-judge.md`).
  - The skill now treats heuristic labels as guesses. It uses `--judge all` to get crops whenever a change needs a look, and judges every request it makes, since requests stay pending until judged. It hands judging to an image-capable subagent when the model can't read images, never hand-rolls crops or pixel forensics, and knows that `agent check` exits 1 whenever anything differs.

## 0.14.0

### Minor Changes

- 540c914: Show agent review verdicts in the review UI, add `cappa capture --json`, and stop filtered captures from marking everything else as deleted.
  
  - `collectScreenshots` folds the last `cappa agent check` verdict into changed screenshots as `review` (label, headline, rationale, source, confidence, pending, reviewedAt). It is dropped as soon as either image is newer than the check. `@cappa/protocol` carries it as an optional field. The review UI shows a verdict badge in the list, the grid and the detail header, plus a summary of the headline and its reasons on the detail page.
  - `cappa capture --json` prints one JSON document (`ok`, `tasks`, `screenshots`, `errors`, `results`, `next`) instead of progress output. Info output is muted, while warnings and errors stay on stderr. Broken tasks (`errors`) are kept separate from screenshots that differ (`results`).
  - The review UI's severity and change-type styles now match the lowercase and kebab-case values that current `@blazediff/interpret-native` reports.
  - `cappa capture --filter` no longer empties `actual/` and `diff/`. Before, every screenshot outside the filter lost its capture and showed up as `deleted`, and approving that deleted its baseline. Full runs still start clean.
  - Each capture now removes its screenshot's diff from earlier runs before comparing. A screenshot that was re-captured on its own (from the review UI, or with a filtered run) and now matches no longer stays `changed` because of a leftover diff image.
- 540c914: Add agent visual review. `cappa agent check` labels every changed screenshot (`regression-likely`, `intentional-likely`, `noise-likely` or `ambiguous`) from its diff interpretation — computed on demand when `diff.interpret` is off — and writes judgment requests with small region crops (`locator.png`, `regions.png`) for the ambiguous ones. `cappa agent judge` records an agent's verdict (tied to a fingerprint of the judged images), `cappa agent approve` approves by exact name or verdict label and is refused in CI, and `cappa agent init` installs a Claude Code / Agent Skills skill. `@cappa/core` exports the building blocks (`runAgentCheck`, `deriveVerdict`, `renderJudgmentTiles`, …).
  
  Also fixes the change report ignoring severity colours and change-type labels for the lowercase/kebab-case values current `@blazediff/interpret-native` reports.
- 540c914: `cappa agent init` gains an `opencode` stack. It installs the skill into `.agents/skills/cappa`, slash commands (`/cappa-review`, `/cappa-judge`, `/cappa-approve`) and a sandboxed `cappa-judge` subagent. The subagent judges screenshots in its own context and may only run `cappa agent check|judge` and read-only git. The stack is detected from `.opencode/` or `opencode.json(c)`. The installed files now call cappa the way the project runs it (`pnpm exec cappa`, `yarn cappa`, `bunx cappa` or `npx cappa`, picked from the lockfile, overridable with `--runner`), and the bundled sources moved to `integrations/`.

### Patch Changes

- Updated dependencies [540c914]
- Updated dependencies [540c914]
  - @cappa/core@0.15.0
  - @cappa/server@0.10.0
  - @cappa/client@0.10.0
  - @cappa/config@0.1.4

## 0.13.4

### Patch Changes

- Updated dependencies [0162c16]
  - @cappa/core@0.14.0
  - @cappa/server@0.9.4
  - @cappa/client@0.9.0
  - @cappa/config@0.1.3

## 0.13.3

### Patch Changes

- Updated dependencies [b0c2cd5]
  - @cappa/core@0.13.2
  - @cappa/server@0.9.3
  - @cappa/client@0.9.0
  - @cappa/config@0.1.2

## 0.13.2

### Patch Changes

- Updated dependencies [99aa5ea]
- Updated dependencies [2a06bb3]
- Updated dependencies [21556e3]
- Updated dependencies [0d502c9]
  - @cappa/server@0.9.2
  - @cappa/core@0.13.1
  - @cappa/client@0.9.0
  - @cappa/config@0.1.1

## 0.13.1

### Patch Changes

- Updated dependencies [8aed831]
  - @cappa/server@0.9.1
  - @cappa/client@0.9.0

## 0.13.0

### Minor Changes

- 180c4a6: Add `cappa capture --server <url>`, capturing against a `cappa serve` host.
  
  The browser runs on one machine and the CI job on another. Everything downstream
  is unchanged: the same live output, the same failure report, the same exit code.
  Pair it with `--token <token>`, which also reads `CAPPA_TOKEN`.
  
  A pre-flight `GET /api/health` turns four failures into four distinct messages
  before any capture starts — an unreachable host, a rejected token, a protocol
  mismatch, and a `--read-only` host that cannot capture — rather than letting
  them arrive mid-run. A host that is already busy reports that it is, instead of
  raising a stack trace.
  
  Two documented differences from a local capture:
  
  - **`onFail` receives relative paths only.** The screenshot files are on the
    host, so the `absolute*Path` fields would be fiction. They are left undefined
    and the reason is logged once. The callback still runs.
  - **Diff regions are best effort.** The protocol carries
    `diffMeta.interpretation` opaquely so a diff-engine upgrade is not a breaking
    wire change, so the changed-screenshot report now narrows it and omits the
    region breakdown when it does not match. Diff statistics are typed in the
    protocol and always render. Local capture is unaffected — it narrows a value
    that already matched.
  
  Ctrl-C cancels the run on the host and waits, briefly, for it to confirm before
  exiting 130; a second Ctrl-C leaves at once and says the remote run may still be
  going.
- 98c862e: Add `cappa capture --watch`: capture once, then re-capture affected tasks on
  every file change, holding one browser open across iterations.
  
  Each iteration prints what changed, the tasks that did not pass, and a one-line
  summary. A failing screenshot does not stop the session or set a non-zero exit
  code — it is what you are there to fix. Ctrl-C stops the watcher, closes the
  browser and exits `0`.
  
  `--watch` refuses to combine with `--ci` or `--server`, with a message rather
  than a silent no-op.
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

### Patch Changes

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
- b92b9c4: Make the review UI honest about a run it did not start, and about being locked out
  
  Three things the UI could not say before:
  
  - **A capture already in flight.** The run id lived in component state, so a
    reload mid-capture — or a `cappa capture` in another terminal — left the page
    showing an idle panel whose Start button could only produce a `409`. It now
    reads the active run from the server and reattaches to it, replaying the
    stream, with the capture controls disabled while somebody else holds the
    browser.
  
  - **A rejected access token.** A `401` was retried like any other failure and
    then reported as "Error fetching screenshots" ten seconds later, with a blank
    sidebar and a capture page offering to start a run over "0 tasks available".
    `@cappa/client` now raises `UnauthorizedError` for a `401`, the UI does not
    retry it, and it explains that the server needs the token from its printed URL.
    A version mismatch gets the same treatment.
  
  - **`cappa review --host 0.0.0.0`** printed `http://0.0.0.0:PORT?token=…`, which
    no browser will open — and that URL is the only place a generated token ever
    appears. It now prints `localhost`.
  
  Also fixes `@cappa/client` caching a *failed* protocol handshake: the first
  unauthenticated call poisoned every later one for the lifetime of the client,
  including calls made after a token became available. A genuine version mismatch
  is still cached, since that one cannot resolve itself.
- 4485e88: Build and type-check with TypeScript 7. The catalog-pinned `typescript` devDependency moves from
  `6.0.3` to `7.0.2`, so declaration files are now emitted by the native compiler. No source or public
  API changes.
- 98c862e: Shut down cleanly when the browser is already gone.
  
  A Ctrl-C in a terminal is delivered to the whole foreground process group,
  Chromium included, so by the time cappa's signal handler closes the browser
  every context can already be dead — and the resulting protocol error turned a
  clean quit into an uncaught exception. `ScreenshotTool.close` and the CLI's
  signal handlers now treat that as the ordinary case.
- Updated dependencies [aeaaf3d]
- Updated dependencies [ba73521]
- Updated dependencies [aeaaf3d]
- Updated dependencies [ba73521]
- Updated dependencies [aeaaf3d]
- Updated dependencies [180c4a6]
- Updated dependencies [98c862e]
- Updated dependencies [b92b9c4]
- Updated dependencies [98c862e]
- Updated dependencies [ba73521]
- Updated dependencies [aeaaf3d]
- Updated dependencies [aeaaf3d]
- Updated dependencies [180c4a6]
- Updated dependencies [ba73521]
- Updated dependencies [ba73521]
- Updated dependencies [b92b9c4]
- Updated dependencies [4485e88]
- Updated dependencies [98c862e]
- Updated dependencies [180c4a6]
- Updated dependencies [ba73521]
- Updated dependencies [98c862e]
- Updated dependencies [98c862e]
- Updated dependencies [ba73521]
- Updated dependencies [98c862e]
- Updated dependencies [aeaaf3d]
  - @cappa/server@0.9.0
  - @cappa/core@0.13.0
  - @cappa/client@0.9.0
  - @cappa/config@0.1.0
  - @cappa/logger@0.0.12

## 0.12.0

### Minor Changes

- e400216: Print the diff interpretation in `cappa capture` output. When a run fails, a "Changed Screenshots" box now lists every changed screenshot with its diff percentage and — when `diff.interpret` is enabled — its severity, summary and detected regions (change type, position and bounding box), so CI logs show where a change happened without opening the review UI. `cappa status` shows the same per-region breakdown. Regions are listed largest first and capped at five per screenshot; use the new `--max-regions <count>` flag on either command to list more (or `0` to omit the breakdown).

## 0.11.1

### Patch Changes

- Updated dependencies [9a3a5c0]
  - @cappa/server@0.8.6

## 0.11.0

### Minor Changes

- 84c0de4: Add `--filter` / `-f` option to the `capture` command to filter tasks by id using a glob pattern. Also exports the `PluginTask` type from `@cappa/core`.

### Patch Changes

- Updated dependencies [84c0de4]
  - @cappa/core@0.12.4
  - @cappa/server@0.8.5

## 0.10.5

### Patch Changes

- Updated dependencies [98940bf]
  - @cappa/core@0.12.3
  - @cappa/server@0.8.4

## 0.10.4

### Patch Changes

- Updated dependencies [ef49619]
  - @cappa/core@0.12.2
  - @cappa/server@0.8.3

## 0.10.3

### Patch Changes

- 26f09dc: Add info-level progress feedback during capture so users see `[N/total] captured <task>` as each screenshot completes, instead of silence until the plugin finishes.
- 5548381: perf(cli): replace static pre-chunking with work-stealing pool in capture

  Replace fixed chunk assignment with a shared work queue so pages grab the
  next task as soon as they finish the current one. Reuses and extends the
  existing `mapWithConcurrency` utility from `@cappa/core` to support return
  values and worker indices. Eliminates idle tail time when task durations vary.

- Updated dependencies [5548381]
- Updated dependencies [9b49288]
  - @cappa/core@0.12.1
  - @cappa/server@0.8.2

## 0.10.2

### Patch Changes

- ee60b61: fix(cli): make `approve --filter` case-insensitive

  `--filter Button` now matches `Button/Primary` as expected. Previously the filter was lowercased but compared against the raw-cased screenshot name, so capitalized story names never matched.

- 466eb57: fix(cli): exit 1 for new and deleted screenshots so CI catches unreviewed baselines

  New screenshots (no baseline to compare) now return `success: false` instead of `true`, so `capture` exits 1 and the failure report lists them alongside changed screenshots. After all plugins finish, `capture` also checks for deleted screenshots (baselines with no corresponding actual) and exits 1 if any are found. This aligns the exit code with the `onFail` callback, which already included both categories.

- c4f1011: fix(cli): register SIGINT/SIGTERM handlers so Ctrl-C during capture closes the browser before exit
- 3656ed1: `cappa status` now exits with code 1 when any screenshots are new, changed, or deleted, making it usable as a CI/script gate (e.g. `cappa status && deploy.sh`).

## 0.10.1

### Patch Changes

- 06cc73f: fix: pass through `diff.interpret` when normalizing the pixel diff config

  The CLI's config normalization rebuilt the pixel `diff` object from a fixed
  field whitelist that omitted `interpret`, so `diff: { interpret: true }` in
  `cappa.config.ts` was silently dropped before reaching the screenshot tool. As
  a result the interpretation pass never ran and no `diff/<name>.json` sidecars
  were written, so the CLI `status` output and the review UI never surfaced any
  interpretation. The flag is now forwarded correctly.

## 0.10.0

### Minor Changes

- f90c13e: Add opt-in structured diff interpretation via `diff.interpret`. When enabled, changed screenshots get a `diff/<name>.json` sidecar (alongside the diff image) describing _what_ changed — additions, deletions, color shifts and content changes grouped into regions, with a human-readable summary and severity. The sidecar is only written when interpretation is enabled (no extra files appear otherwise), is read back when the review UI and CLI rebuild state from disk, and is exposed on `ChangedScreenshot.diffMeta`.

  When the sidecar is present, the `cappa status` command prints a per-screenshot breakdown of changed screenshots (diff percentage, severity, region count and summary), and the review UI surfaces a severity badge, an interpretation summary banner and interactive, color-coded region overlays on the diff view.

  Interpretation is pixel-diff only and ignored when `diff.type: 'gmsd'`.

### Patch Changes

- Updated dependencies [f90c13e]
  - @cappa/core@0.12.0
  - @cappa/server@0.8.1

## 0.9.1

### Patch Changes

- 480735f: update deps
- Updated dependencies [e4c8abc]
- Updated dependencies [480735f]
  - @cappa/core@0.11.0
  - @cappa/server@0.8.0

## 0.9.0

### Minor Changes

- fdbc39e: Adding a configuration option to override the default port 3000 for the review UI.

### Patch Changes

- Updated dependencies [fdbc39e]
  - @cappa/core@0.10.0
  - @cappa/server@0.7.1

## 0.8.4

### Patch Changes

- 079307b: update deps
- Updated dependencies [079307b]
- Updated dependencies [f13c5da]
- Updated dependencies [dd02a52]
  - @cappa/server@0.7.0

## 0.8.3

### Patch Changes

- Updated dependencies [a14c04b]
  - @cappa/core@0.9.0
  - @cappa/server@0.6.1

## 0.8.2

### Patch Changes

- Updated dependencies [26c55a9]
  - @cappa/server@0.6.0

## 0.8.1

### Patch Changes

- 3c247a1: chore: upgrade deps
- Updated dependencies [3c247a1]
  - @cappa/server@0.5.7
  - @cappa/core@0.8.1
  - @cappa/logger@0.0.11

## 0.8.0

### Minor Changes

- eef23fa: Add `connectionTimeout` config option (default: 20s) to prevent indefinite hangs when targets like Storybook are unreachable

### Patch Changes

- Updated dependencies [eef23fa]
  - @cappa/core@0.8.0
  - @cappa/server@0.5.6

## 0.7.11

### Patch Changes

- Updated dependencies [f5e5977]
  - @cappa/server@0.5.5

## 0.7.10

### Patch Changes

- feff10a: fix deletion in ui
- Updated dependencies [feff10a]
- Updated dependencies [6a21106]
  - @cappa/core@0.7.3
  - @cappa/server@0.5.4

## 0.7.9

### Patch Changes

- Updated dependencies [dd34818]
  - @cappa/server@0.5.3

## 0.7.8

### Patch Changes

- Updated dependencies [a7b0539]
  - @cappa/core@0.7.2
  - @cappa/server@0.5.2

## 0.7.7

### Patch Changes

- Updated dependencies [9c0b5e5]
  - @cappa/server@0.5.1

## 0.7.6

### Patch Changes

- Updated dependencies [52cd104]
- Updated dependencies [830622d]
  - @cappa/server@0.5.0

## 0.7.5

### Patch Changes

- Updated dependencies [21ebbc5]
  - @cappa/core@0.7.1
  - @cappa/server@0.4.1

## 0.7.4

### Patch Changes

- Updated dependencies [b6d8ad7]
- Updated dependencies [558a782]
  - @cappa/core@0.7.0
  - @cappa/server@0.4.0

## 0.7.3

### Patch Changes

- Updated dependencies [b1eb4c8]
  - @cappa/core@0.6.3
  - @cappa/server@0.3.5

## 0.7.2

### Patch Changes

- 66124db: Update dependencies to latest versions
- Updated dependencies [66124db]
  - @cappa/core@0.6.2
  - @cappa/logger@0.0.10
  - @cappa/server@0.3.4

## 0.7.1

### Patch Changes

- 09f5068: chore(deps): upgrade + minimatch security fix
- Updated dependencies [09f5068]
  - @cappa/core@0.6.1
  - @cappa/server@0.3.3

## 0.7.0

### Minor Changes

- a9109e9: Remove the dedicated `ci` command and add a `--ci` option to `cappa capture`.

  When CI mode is enabled (either with `cappa capture --ci` or `CI=true`), Cappa now executes the configured `onFail` callback for failing screenshots.

- 337f150: Add global `screenshot.fullPage` and `screenshot.viewport` configuration.

  Screenshots now default to full-page capture (`fullPage: true`) at the global level. This applies to all plugins (including Storybook) when per-task options don't override it. Set `screenshot.fullPage: false` in `cappa.config.ts` to use viewport-only screenshots by default.

### Patch Changes

- ccc1c16: fix diff option typing and runtime handling for pixel and gmsd algorithms across config and Storybook per-screenshot overrides.
- 5159a52: fix: build
- Updated dependencies [ccc1c16]
- Updated dependencies [337f150]
- Updated dependencies [b70bb4e]
- Updated dependencies [5159a52]
  - @cappa/core@0.6.0
  - @cappa/logger@0.0.9
  - @cappa/server@0.3.2

## 0.6.1

### Patch Changes

- Updated dependencies [1606296]
  - @cappa/core@0.5.1
  - @cappa/server@0.3.1

## 0.6.0

### Minor Changes

- 11aeef9: feat: add review.theme config option for dark mode in review UI

### Patch Changes

- Updated dependencies [3f392e2]
- Updated dependencies [11aeef9]
- Updated dependencies [34d27f5]
  - @cappa/core@0.5.0
  - @cappa/server@0.3.0

## 0.5.2

### Patch Changes

- Updated dependencies [0f15cef]
  - @cappa/server@0.2.11

## 0.5.1

### Patch Changes

- Updated dependencies [5fb1cb5]
  - @cappa/core@0.4.7
  - @cappa/server@0.2.10

## 0.5.0

### Minor Changes

- 13d5697: feat(cli): add more detailed error report

### Patch Changes

- 52922a9: deps: upgrade dependencies
- Updated dependencies [52922a9]
  - @cappa/core@0.4.6
  - @cappa/server@0.2.9

## 0.4.5

### Patch Changes

- c248f15: fix(cli): cjs import

## 0.4.4

### Patch Changes

- c3b2cfc: fix: new diff types
- Updated dependencies [c3b2cfc]
  - @cappa/core@0.4.5
  - @cappa/server@0.2.8

## 0.4.3

### Patch Changes

- Updated dependencies [e59bfe7]
  - @cappa/core@0.4.4
  - @cappa/server@0.2.7

## 0.4.2

### Patch Changes

- Updated dependencies [365290f]
  - @cappa/logger@0.0.8
  - @cappa/core@0.4.3
  - @cappa/server@0.2.6

## 0.4.1

### Patch Changes

- 1fad7cc: fix: deleted screenshot handling in approve command
- Updated dependencies [1fad7cc]
  - @cappa/logger@0.0.7
  - @cappa/core@0.4.2
  - @cappa/server@0.2.5

## 0.4.0

### Minor Changes

- 188da53: Ensure `cappa approve` removes expected screenshots that no longer have a matching capture so stale baselines are cleaned up automatically.

## 0.3.2

### Patch Changes

- 298486b: fix: package export types
- Updated dependencies [298486b]
  - @cappa/logger@0.0.6
  - @cappa/core@0.4.1
  - @cappa/server@0.2.4

## 0.3.1

### Patch Changes

- Updated dependencies [1304724]
  - @cappa/server@0.2.3

## 0.3.0

### Minor Changes

- 915be10: Add a `logConsoleEvents` base configuration option that controls whether Playwright console
  messages are logged during captures, and have the Storybook plugin respect the global setting.

### Patch Changes

- Updated dependencies [915be10]
- Updated dependencies [1e8f301]
  - @cappa/core@0.4.0
  - @cappa/logger@0.0.5
  - @cappa/server@0.2.2

## 0.2.4

### Patch Changes

- 0203154: Sort review screenshots by status so new, deleted, changed, and passed items appear in a predictable order within the review server.
- 772d0f6: Ensure approving screenshots only updates baselines when actual and expected images differ.
- Updated dependencies [772d0f6]
  - @cappa/core@0.3.1
  - @cappa/server@0.2.1

## 0.2.3

### Patch Changes

- Updated dependencies [1228323]
  - @cappa/server@0.2.0

## 0.2.2

### Patch Changes

- Updated dependencies [360fa80]
  - @cappa/server@0.1.11

## 0.2.1

### Patch Changes

- d6fd7cc: Ensure the capture command exits with a non-zero status when any screenshot task fails or produces a comparison failure.

## 0.2.0

### Minor Changes

- e0f7f08: Add an `onFail` configuration callback for failed screenshots and forward environment details to configuration functions.

### Patch Changes

- Updated dependencies [e0f7f08]
  - @cappa/core@0.3.0
  - @cappa/server@0.1.10

## 0.1.9

### Patch Changes

- Updated dependencies [faa5c05]
  - @cappa/core@0.2.5
  - @cappa/server@0.1.9

## 0.1.8

### Patch Changes

- 6afa8eb: fix: less redundant logs
- Updated dependencies [6afa8eb]
  - @cappa/core@0.2.4
  - @cappa/server@0.1.8

## 0.1.7

### Patch Changes

- Updated dependencies [4068bca]
  - @cappa/core@0.2.3
  - @cappa/server@0.1.7

## 0.1.6

### Patch Changes

- Updated dependencies [6526418]
  - @cappa/core@0.2.2
  - @cappa/server@0.1.6

## 0.1.5

### Patch Changes

- 526857a: feat: add variant and play function support
- Updated dependencies [526857a]
  - @cappa/server@0.1.5
  - @cappa/core@0.2.1
  - @cappa/logger@0.0.4

## 0.1.4

### Patch Changes

- 4428907: Add unit test coverage for CLI commands.
- 88b3648: Centralize screenshot directory management in the core package and update the CLI and server to consume the shared helpers.
- f3f64c6: Switch CLI globbing to the built-in Node.js implementation.
- Updated dependencies [5b1f66f]
- Updated dependencies [87c8ab9]
- Updated dependencies [a1d91c6]
- Updated dependencies [88b3648]
  - @cappa/core@0.2.0
  - @cappa/server@0.1.4

## 0.1.3

### Patch Changes

- f6456fb: feat: add retry functionality
- Updated dependencies [f6456fb]
  - @cappa/server@0.1.3
  - @cappa/core@0.1.3
  - @cappa/logger@0.0.3

## 0.1.2

### Patch Changes

- a772b76: Add better logging + cleanup
- Updated dependencies [a772b76]
  - @cappa/server@0.1.2
  - @cappa/core@0.1.2
  - @cappa/logger@0.0.2

## 0.1.1

### Patch Changes

- d640855: Fix server public folder publish
- Updated dependencies [d640855]
  - @cappa/server@0.1.1
  - @cappa/core@0.1.1

## 0.1.0

### Minor Changes

- 78c1423: Add review functionality

### Patch Changes

- Updated dependencies [78c1423]
  - @cappa/server@0.1.0
  - @cappa/core@0.1.0

## 0.0.29

### Patch Changes

- Updated dependencies [8c17aac]
  - @cappa/core@0.0.27

## 0.0.28

### Patch Changes

- Updated dependencies [f232833]
  - @cappa/core@0.0.26

## 0.0.27

### Patch Changes

- e949088: Improve ui freezing styles
- Updated dependencies [e949088]
  - @cappa/core@0.0.25

## 0.0.26

### Patch Changes

- 4e109c5: Fix browsers path discovery
- Updated dependencies [4e109c5]
  - @cappa/core@0.0.24

## 0.0.25

### Patch Changes

- df7a7ec: Add more screenshot options
- Updated dependencies [df7a7ec]
  - @cappa/core@0.0.23

## 0.0.24

### Patch Changes

- 27a570a: Always use png screenshots
- Updated dependencies [27a570a]
  - @cappa/core@0.0.22

## 0.0.23

### Patch Changes

- e01e7c5: Add better report output
- Updated dependencies [e01e7c5]
  - @cappa/core@0.0.21

## 0.0.22

### Patch Changes

- eb34ecb: Add clean option to cli
- Updated dependencies [eb34ecb]
  - @cappa/core@0.0.20

## 0.0.21

### Patch Changes

- 63cf442: Use logging in storybook plugin
- Updated dependencies [63cf442]
  - @cappa/core@0.0.19

## 0.0.20

### Patch Changes

- 3a8b89e: Fix skipped stories and report
- Updated dependencies [3a8b89e]
  - @cappa/core@0.0.18

## 0.0.19

### Patch Changes

- 6d7176e: Fix error reporting
- Updated dependencies [6d7176e]
  - @cappa/core@0.0.17

## 0.0.18

### Patch Changes

- 92d164e: Fix directory creation
- Updated dependencies [92d164e]
  - @cappa/core@0.0.16

## 0.0.17

### Patch Changes

- a41a91e: Add fullPage option
- Updated dependencies [a41a91e]
  - @cappa/core@0.0.15

## 0.0.16

### Patch Changes

- b8af138: Screenshot Creation folders
- Updated dependencies [b8af138]
  - @cappa/core@0.0.14

## 0.0.15

### Patch Changes

- Updated dependencies [c538974]
  - @cappa/core@0.0.13

## 0.0.14

### Patch Changes

- 4e529fd: New options
- Updated dependencies [4e529fd]
  - @cappa/core@0.0.12

## 0.0.13

### Patch Changes

- db0af3a: Recreate outputdir

## 0.0.12

### Patch Changes

- 990246d: Fix
- Updated dependencies [990246d]
  - @cappa/core@0.0.11

## 0.0.11

### Patch Changes

- 861821a: Remove output dir

## 0.0.10

### Patch Changes

- c8f7bd8: Fix concurrency
- Updated dependencies [c8f7bd8]
  - @cappa/core@0.0.10

## 0.0.9

### Patch Changes

- Updated dependencies [37f2587]
  - @cappa/core@0.0.9

## 0.0.8

### Patch Changes

- Updated dependencies [76854a2]
  - @cappa/core@0.0.8

## 0.0.7

### Patch Changes

- Updated dependencies [3c53e57]
  - @cappa/core@0.0.7

## 0.0.6

### Patch Changes

- Updated dependencies [2acecef]
  - @cappa/core@0.0.6

## 0.0.5

### Patch Changes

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
