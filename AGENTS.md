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
│   ├── core/          # @cappa/core — ScreenshotTool, filesystem, diff algorithms, types
│   ├── cli/           # @cappa/cli — CLI entry point (commander), config loading, commands
│   ├── logger/        # @cappa/logger — shared logging via consola
│   ├── ui/            # @workspace/ui — shared React component library (Radix + Tailwind)
│   ├── config-ts/     # @cappa/config-ts — shared TypeScript configs
│   └── plugins/
│       ├── plugin-storybook/  # @cappa/plugin-storybook — Storybook integration plugin
│       └── plugin-pages/      # @cappa/plugin-pages — screenshot arbitrary URLs
├── examples/
│   ├── storybook/     # Storybook v9 example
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
- `compareImagesGMSD` / `imagesMatchGMSD` — GMSD perceptual comparison (via `@blazediff/gmsd`)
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
- `init` — scaffolds `cappa.config.ts` in the current directory

Config is loaded from `cappa.config.ts` in CWD via **jiti** (supports TypeScript without compilation).

### `@cappa/server`
Fastify server that:
- Serves the pre-built `web` UI as static files embedded in the package
- Exposes REST endpoints consumed by the web UI (screenshot listing, approval, etc.)

### `@cappa/plugin-storybook`
Two-phase Storybook plugin:
1. **discover** — queries the Storybook API to list all stories
2. **execute** — navigates to each story URL and calls `ScreenshotTool.captureScreenshot`

Also exports a Storybook addon entry (`./browser`) for in-browser usage. Built with tsdown; peer dep `storybook ^9 || ^10`.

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
    viewport: { width: 1920, height: 1080 },
  },
  review: { theme: 'light' },    // 'light' | 'dark'
  browser: { instances: [{ browser: 'chromium' }] }, // several: the others add @<browser> to their names (button@firefox.png)
  plugins: [cappaPluginStorybook({ url: 'http://localhost:6006' })],
  onFail: async (failingScreenshots) => { /* upload, notify, etc. */ },
});
```

`defineConfig` also accepts a function `(env: ConfigEnv) => UserConfig` for dynamic configuration.

## Screenshot Storage Layout

```
<outputDir>/
├── actual/     # freshly captured screenshots (cleared before each run)
├── expected/   # approved baseline screenshots
└── diff/       # diff images for changed screenshots (cleared before each run)
```

Screenshot categories: `new`, `deleted`, `changed`, `passed`.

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

Published packages: `@cappa/core`, `@cappa/cli`, `@cappa/logger`, `@cappa/server`, `@cappa/plugin-storybook`, `@cappa/plugin-pages`

All packages use dual ESM/CJS output and are validated with `attw --profile node16`.

Build artifacts go to `dist/`. The `bin/cappa.cjs` file in `@cappa/cli` is the pre-built CLI entry point.
