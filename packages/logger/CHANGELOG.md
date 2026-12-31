# @cappa/logger

## 1.0.0-rc.1

No changes in this release.

## 1.0.0-rc.0

### Minor Changes

- 179c75b: Declare the Node.js version Cappa needs: 22.12 or newer. Older versions already crashed on startup; the CLI now says why.

## 0.0.12

### Patch Changes

- 4485e88: Build and type-check with TypeScript 7. The catalog-pinned `typescript` devDependency moves from
  `6.0.3` to `7.0.2`, so declaration files are now emitted by the native compiler. No source or public
  API changes.

## 0.0.11

### Patch Changes

- 3c247a1: chore: upgrade deps

## 0.0.10

### Patch Changes

- 66124db: Update dependencies to latest versions

## 0.0.9

### Patch Changes

- 5159a52: fix: build

## 0.0.8

### Patch Changes

- 365290f: fix: package files export

## 0.0.7

### Patch Changes

- 1fad7cc: fix: deleted screenshot handling in approve command

## 0.0.6

### Patch Changes

- 298486b: fix: package export types

## 0.0.5

### Patch Changes

- 1e8f301: Store the logger instance on the global scope so it can be reused across packages, preventing "Logger not initialized" errors when plugins use the logger.

## 0.0.4

### Patch Changes

- 526857a: feat: add variant and play function support

## 0.0.3

### Patch Changes

- f6456fb: feat: add retry functionality

## 0.0.2

### Patch Changes

- a772b76: Add better logging + cleanup
