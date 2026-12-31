# Cappa — AI Assistant Guide

Cappa is a Playwright-based screenshot capture and visual regression testing tool with a plugin system. It is a pnpm monorepo managed with Turborepo.

## Package Manager & Tooling

- **Always use `pnpm`** — never npm or yarn
- **Turborepo** orchestrates build/test pipelines (`turbo.json`)
- **Biome** handles linting and formatting (replaces ESLint + Prettier): `pnpm lint` / `pnpm lint:fix`
- **tsdown** is the build tool for every library package (ESM + CJS output); each has its own `tsdown.config.ts`
- **Vitest** is used for all tests across all packages
- **TypeScript** `7.x` (catalog-pinned) with strict settings throughout
- Shared dependency versions are pinned in `pnpm-workspace.yaml` under the `catalog:` key — always prefer catalog versions over custom version specs

## Monorepo Structure

```
cappa/
├── apps/
│   ├── docs/          # Astro-based documentation site (@cappa/docs)
│   ├── server/        # Fastify server that serves the review UI (@cappa/server)
│   └── web/           # React + Vite review UI (private, not published)
├── packages/
│   ├── core/          # @cappa/core — ScreenshotTool, capture engine/runner, filesystem, diff algorithms, types
│   ├── cli/           # @cappa/cli — CLI entry point (commander), config loading, commands
│   ├── protocol/      # @cappa/protocol — the wire contract (zod schemas + types) shared by server, client and web
│   ├── client/        # @cappa/client — typed fetch/SSE client implementing CaptureEngine over HTTP
│   ├── config/        # @cappa/config — cappa.config.ts loading (jiti), shared by the CLI and the server
│   ├── logger/        # @cappa/logger — shared logging via consola
│   ├── ui/            # @workspace/ui — shared React component library (Radix + Tailwind)
│   ├── config-ts/     # @cappa/config-ts — shared TypeScript configs
│   └── plugins/
│       ├── plugin-storybook/  # @cappa/plugin-storybook — Storybook integration plugin
│       └── plugin-pages/      # @cappa/plugin-pages — screenshot arbitrary URLs
├── examples/
│   ├── storybook/     # Storybook v11 example
│   └── storybook-10/  # Storybook v10 example
├── openspec/          # spec-driven artifact tracking (proposals, tasks, changes)
└── AGENTS.md          # short agent guidelines (companion to this file)
```

## Key Packages

### `@cappa/core`
The foundational library. The root export is the public API: what a config or a custom plugin needs (`src/index.ts`: `defineConfig`, `playwright`, `attachConsoleLogging` and types). Everything else below is exported from `@cappa/core/internal` (`src/internal.ts`), which cappa's own packages use and which semver does not cover. Shipped plugins only use the root, as `@cappa/core` is their peer dependency.

Main parts:
- `ScreenshotTool` — initialises Playwright browser, manages page pool, captures screenshots, compares them against baselines
- `ScreenshotFileSystem` — manages `actual/`, `expected/`, and `diff/` directories inside `outputDir`
- `defineConfig` — type helper for `cappa.config.ts`
- `compareImages` / `imagesMatch` — pixel-diff comparison (via `@blazediff/core-native`)
- `compareImagesGMSD` / `imagesMatchGMSD` — GMSD perceptual comparison (via `@blazediff/gmsd`). Both compare different-size images on a canvas padded to the larger size (`features/png/canvas.ts`, each image padded with its own edge colour); a size change never passes
- `withPixelRatio` / `readPixelRatio` — a screenshot's pixel ratio stored in the PNG (`features/png/pixelRatio.ts`: `cappa:pixelRatio` tEXt + `pHYs`, only for ratios ≠ 1). Stamped at capture, read into `Screenshot.actualPixelRatio`/`expectedPixelRatio`; a baseline at another ratio fails without retries
- `measureContentClip` / `resolveCrop` — content crop (`src/crop.ts`): measures painted ink in the page and returns a Playwright `clip`
- `runAgentCheck` / `describeChange` / `renderJudgmentTiles` — agent review (`src/agent/`): a judgment request with region crops for every changed screenshot (no heuristic labels — only a judge labels a change), verdicts tied to an image fingerprint
- `withEnvironment` / `readEnvironment` — the OS and browser build a screenshot was rendered with, also stored in the PNG (`features/png/environment.ts`, `cappa:environment` tEXt). Only explains a failure (`describeEnvironmentMismatch`), never decides one; `compareImages` strips it before the identical-file check
- `resolveDeterministic` — `deterministic` config (`src/deterministic.ts`): fixed `Date`, seeded `Math.random`/`crypto.randomUUID`, UTC. Uses `clock.setFixedTime`, not `clock.install`: the plugins' settle waits need `performance.now()` to run
- `RENDER_HARDENING_ARGS` / `resolveLaunchOptions` — Chromium switches added to every launch unless `playwright({ hardenRendering: false })`
- `playwright` / `resolveBrowserConfig` — the `browser.provider` factory and its defaults/validation (`src/playwright.ts`, also the `@cappa/core/playwright` subpath)
- `toBrowserRuns` / `BrowserSet` — several `browser.instances`: one `ScreenshotTool` per browser, started and stopped as one (`engine/BrowserSet.ts`). `CaptureRunner` runs a task in each in turn and merges the outcomes (`mergeBrowserOutcomes`), so a task keeps one record. `ScreenshotTool` adds the `@<browser>` suffix itself where it writes files; plugins never see it
- `ensurePlaywrightContainer` / `removePlaywrightContainers` — `playwright({ container })` (`src/container.ts`): starts or reuses the official Playwright image through a configurable container CLI (docker/podman/nerdctl), mounting the host's `playwright-core` as the server so versions always match. `container.build` builds the image from a Dockerfile first (`buildPlaywrightImage`, rebuilt only when its tag's hash changes); `readyTimeout` starts once the image exists. The server runs with `--unsafe` on Playwright ≥ 1.60, which otherwise drops launch args; the random `--path` that goes with it is a security measure, as `run-server` checks no `Origin`
- `matchFilter` — the one matcher behind every `--filter` (`src/filter.ts`): exact key, else glob, else substring, ignoring case. `capture` matches task ids, `approve` screenshot names and task ids
- All public types (`UserConfig`, `Plugin`, `PluginDef`, `Screenshot`, etc.)

Build output: ESM (`.mjs`) and CJS (`.cjs`) of `index`, `internal` and `playwright` in `dist/`. Peer dep: `playwright-core ^1.55`.

### `@cappa/cli`
The published CLI binary (`cappa`). Commands:
- `capture` — runs all plugin `discover` → `execute` phases, clears `actual/` and `diff/` before each full run (a `--filter` run keeps them; each captured screenshot replaces its own diff)
- `capture --ci` — CI mode; also fires `onFail` callback after capture
- `capture --json` — one JSON summary on stdout (`errors` = broken tasks, `results` = screenshots that differ); logs muted, warnings/errors on stderr
- `review` — opens the review UI (starts `@cappa/server`)
- `approve [--filter <pattern...>]` — promotes `actual/` screenshots to `expected/`; `capture` takes the same filter, and both exit 1 when nothing matches
- `status` — shows diff summary
- `agent check|judge|approve|init` — visual review for coding agents: judgment requests with region crops for every change, exact-name approval, skill install for Claude Code / Agent Skills / OpenCode (sources in `packages/cli/integrations/`; `{{cappa}}` is replaced with the project's runner at install)
- `browser build [--cli <cli>]` — force-rebuilds the `container.build` image, then removes containers running it
- `browser down [--cli <cli>] [--images]` — removes every Playwright container `playwright({ container })` started; `--images` also removes images cappa built
- `init` — scaffolds `cappa.config.ts` in the current directory

Config is loaded from `cappa.config.ts` in CWD via **jiti** (supports TypeScript without compilation).

### `@cappa/server`
Fastify server that:
- Serves the pre-built `web` UI as static files embedded in the package
- Exposes REST endpoints consumed by the web UI (screenshot listing, approval, etc.)
- Serves the images of `outputDir` (no dotfiles) and WebP thumbnails of them for the grid (`src/images.ts`). A capture or approval rewrites an image in place, so the API returns every image URL with the file's version (`?v=`); only a request for the current version may be cached
- With a token, requires it on every route but the UI's own static files (`src/auth.ts`). Decided by the matched route, never by the raw URL, which the router decodes. Images are opened by a cookie, as an `<img>` cannot send the header

### `@cappa/plugin-storybook`
Two-phase Storybook plugin:
1. **discover** — queries the Storybook API to list all stories
2. **execute** — navigates to each story URL and calls `ScreenshotTool.captureWithVariants`

A story is always loaded at the viewport it is captured at (its own `viewport` costs a reload), never
at what the pooled page had before. `discover` names every story (`filenames.ts`): title and name, or
the story id where that would clash or be empty.

Every navigation, variants included, goes through the same `settle` (network idle / selector from `wait`, visual idle, play function). Elements with `data-cappa-mask` are masked by core for every plugin.

Also exports a Storybook addon entry (`./browser`) for in-browser usage. The `./preview` export is the addon's preview annotations (the decorator) as named exports, plus a default `cappa()` CSF Next addon (`definePreviewAddon`, types `parameters.cappa`) — with `definePreview`, Storybook ignores preset `previewAnnotations`, so users must list `cappa()` there. Storybook 11 also needs `./preview` to resolve the addon when `main.ts` passes a package directory (`getAbsolutePath()`). Built with tsdown; peer dep `storybook ^9 || ^10 || ^11`.

### `@cappa/plugin-pages`
Captures screenshots of an arbitrary list of URLs. Exported as `cappaPluginPages({ pages: [...] })`. Supports per-page `name`, viewport overrides, masks, delays, and configurable wait strategies (e.g. wait for network/visual idle). Each page becomes a discover task; execute navigates, freezes UI animations, applies the wait strategy, and calls `ScreenshotTool.captureWithVariants`.

### `@cappa/logger`
Thin wrapper around `consola`. Call `initLogger(level)` once (CLI does this in the `preAction` hook), then use `getLogger()` everywhere else.

## Plugin System

A plugin is a factory function matching:

```ts
type Plugin<Config, TData, TContext> = (config?: Config) => PluginDef<TData, TContext>;

type PluginDef<TData, TContext> = { // both `unknown` when left out
  name: string;
  description: string;
  discover: (screenshotTool: ScreenshotTool) => Promise<PluginTask<TData>[]>;
  execute: (task, page, screenshotTool, context) => Promise<PluginCaptureResult | void>;
  initPage?: (page, screenshotTool) => Promise<TContext>; // called once per page before tasks
};
```

The CLI runs plugins sequentially. Within each plugin, tasks are split into chunks and executed in parallel using the page pool (`concurrency` setting, default 1).

`Plugin`, `PluginDef`, and `PluginTask` types live in `packages/core/src/plugin.ts` (re-exported from the package root). Shipped plugins: `@cappa/plugin-storybook` and `@cappa/plugin-pages`.

## Configuration

Users create `cappa.config.ts` in their project root:

```ts
import { defineConfig } from '@cappa/core';
import { cappaPluginStorybook } from '@cappa/plugin-storybook';

export default defineConfig({
  outputDir: './screenshots',    // default: './screenshots'
  retries: 1,                    // default: 1 (attempts after the first; 0 compares once)
  concurrency: 1,                // default: 1 (number of parallel browser contexts)
  logConsoleEvents: true,        // default: true; or 'error' | 'warn' | ...
  diff: {
    type: 'pixel',               // 'pixel' (default) or 'gmsd'
    threshold: 0.1,
    maxDiffPixels: 0,
    maxDiffPercentage: 0,
  },
  screenshot: {
    fullPage: true,
    viewport: { width: 1920, height: 1080 }, // layout size; with crop, the most a shot covers
    crop: false,                 // true | { root, padding } — crop to painted content (src/crop.ts)
    scale: 'css',                // 'device' → PNG is deviceScaleFactor× larger (Playwright's scale)
  },
  deterministic: false,          // true | { time, seed } — same clock and randomness on every page load
  review: { theme: 'light' },    // 'light' | 'dark'
  browser: {                     // Vitest-browser-mode shape (src/playwright.ts)
    provider: playwright({       // from '@cappa/core/playwright'
      connectOptions: { wsEndpoint: process.env.CAPPA_BROWSER_WS }, // set → connect(), unset → launch()
      container: true,           // or { cli: 'podman', image, runArgs, keepAlive } — run the official image for the installed playwright-core (src/container.ts); wsEndpoint wins
                                 // or { build: './cappa-browser.Dockerfile' | { dockerfile, context, target, args } } — build the image instead (not with image): PLAYWRIGHT_VERSION build arg, tag cappa-browser:v<version>-<hash> over Dockerfile contents/context/target/args
      hardenRendering: true,     // default: --disable-lcd-text, --font-render-hinting=none, --disable-skia-runtime-opts
      contextOptions: {},        // merged over reducedMotion/deviceScaleFactor; viewport stays in screenshot
    }),
    headless: true,
    instances: [{ browser: 'chromium' }], // several: each task runs in all; the first keeps its names, the others add @<browser> (button@firefox.png); an entry can have its own provider
  },
  plugins: [cappaPluginStorybook({ url: 'http://localhost:6006' })],
  onFail: async (failingScreenshots) => { /* upload, notify, etc. */ },
});
```

`defineConfig` also accepts a function `(env: ConfigEnv) => UserConfig` for dynamic configuration.

Unknown options are an error (`packages/config/src/validateConfig.ts`). A new option in `UserConfig` has to be listed there; it does not compile otherwise.

## Screenshot Storage Layout

```
<outputDir>/
├── actual/                # freshly captured screenshots (cleared before each run)
│   └── cappa-deleted.json # baselines the last run established are gone (only when there are any)
├── expected/              # approved baseline screenshots
├── diff/                  # diff images for changed screenshots (cleared before each run)
├── .cappa-manifest.json   # screenshot name → the capture task that produced it
└── .cappa-agent/          # `cappa agent` report + judgment requests/verdicts (self-gitignored)
```

Screenshot categories: `new`, `deleted`, `changed`, `passed`.

`deleted` is never inferred from a missing capture, because approving it unlinks the baseline.
`CaptureRunner.confirmDeleted` decides it and records it in `actual/cappa-deleted.json`
(`screenshots/deletedBaselines.ts`); `collectScreenshots` drops every other baseline without a
capture, and `listUncapturedBaselines` returns those (fresh checkout, filtered run, errored task).

Whether a task passed is decided in core too: `ScreenshotTool` reports each capture's comparison to
`CaptureRunner`, and `withCaptureOutcome` overrides the plugin's `success`/`isNew` with it, variants
included (`result.failedScreenshots`).

No screenshot may overwrite another. `CaptureRunner` fails a task that captured a file another task of
the run already did, `ScreenshotTool` refuses variants that resolve to the same file, and
`@cappa/plugin-pages` rejects such pages in `discover`. All compare names case-insensitively.

The manifest exists because a screenshot's name is a filename a plugin chose and a task id
is that plugin's own address for it — `@cappa/plugin-storybook` writes
`example/button/primary.png` for task `example-button--primary`. `CaptureRunner` records
the link as it captures, and `collectScreenshots` folds it back in as `taskId`, which is
what makes re-capturing a single screenshot from the review UI possible. It is optional
everywhere: a screenshot with no entry simply has no `taskId`, and nothing may fall back
to `name`.

`collectScreenshots` folds in `.cappa-agent/report.json` the same way: a changed screenshot gets
`review` (the judge's verdict applied by the last `cappa agent check`) only while both its images are older than that
check, so the review UI never shows a verdict about pixels that have since been re-captured.

## Development Workflows

### Install dependencies
```bash
pnpm install
```

### Build all packages
```bash
pnpm build        # builds all packages via Turborepo
```

### Run tests
```bash
pnpm test         # all packages
pnpm -F @cappa/core test          # single package
pnpm -F @cappa/cli test:run       # run once (no watch)
```

### Lint & format
```bash
pnpm lint         # check (Biome)
pnpm lint:fix     # auto-fix
```

### Type-check
```bash
pnpm tsc          # all packages
```

### Are Types Wrong check
```bash
pnpm attw         # validates dual CJS/ESM exports
```

### Start dev server (review UI)
```bash
pnpm dev
```

### Release
```bash
pnpm release      # builds all + changeset publish
```

Releases normally run in `release.yml`: merging the "Version Packages" PR it keeps open publishes to npm.

While `.changeset/pre.json` has `"mode": "pre"`, that PR releases the next `-rc.N` under the npm tag `rc`,
and `latest` stays where it is. To release the stable version, commit the result of
`pnpm changeset pre exit`. The release PR then collects the changesets of all RCs from `.changeset/pre/`. Once it is published, drop `@rc` from the
install commands in `apps/docs` (quickstart, storybook, pages, upgrading).

## Conventions

### Code Style (enforced by Biome)
- 2-space indentation, 80-char line width
- `noExplicitAny` is **off** (explicit `any` is allowed where necessary)
- Imports are managed by Biome's organizer

### TypeScript
- Strict mode across all packages
- Use `type` imports for type-only imports (`import type { Foo } from '...'`)
- Public API types are defined in `packages/core/src/types.ts` (config/screenshot types) and `packages/core/src/plugin.ts` (plugin types), re-exported from `packages/core/src/index.ts`

### Tests
- Test files are co-located with source: `foo.ts` → `foo.test.ts`
- Add or update tests for every code change, even if not explicitly requested
- Fix all type errors and test failures before committing

### Changesets
- Every change to a published package needs a changeset file
- Run `pnpm changeset` to create one interactively
- Packages excluded from changesets (`.changeset/config.json` `ignore`): `web`, `@workspace/ui`, `@cappa/example-storybook`, `@cappa/example-storybook-10`, `@cappa/config-ts`, `@cappa/docs`
- All published packages share one version (`fixed` in changeset config): a new one has to be added there. `baseBranch` is `main`

### Documentation
- Update `apps/docs` when making changes or adding features to any public package
- Links between docs pages include the base: `/cappa/cli#cappa-approve`. The docs build fails on a dead one

### PR Conventions
- Title must follow **Conventional Commits** (`feat:`, `fix:`, `chore:`, `docs:`, etc.)
- Run `pnpm lint` and `pnpm test` before committing
- Include a changeset file with appropriate changes documented

### Workspace Dependencies
- Use `workspace:*` for internal package references; `@cappa/core` in a plugin is a `workspace:^` peer dependency
- Use the pnpm catalog for shared external dependency versions

## Package Publishing

Published packages: `@cappa/core`, `@cappa/cli`, `@cappa/logger`, `@cappa/server`, `@cappa/protocol`, `@cappa/client`, `@cappa/config`, `@cappa/plugin-storybook`, `@cappa/plugin-pages`

All library packages use dual ESM/CJS output and are validated with `attw --profile node16`. `@cappa/server` is the exception: it ships ESM only, so it has no `attw` script.

Every published package declares `engines.node` (`>=22.12.0`); `bin/cappa.cjs` enforces the CLI's, and CI runs the tests on it. Raise them all together, with the version in `ci.yml` and the quickstart.

Build artifacts go to `dist/`. The `bin/cappa.cjs` file in `@cappa/cli` is the pre-built CLI entry point.
