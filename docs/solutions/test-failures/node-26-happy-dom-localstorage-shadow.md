---
title: Node 26 shadows happy-dom localStorage, failing most suites on setup
date: 2026-12-12
category: test-failures
module: test infrastructure (Vitest + happy-dom)
problem_type: test_failure
component: testing_framework
symptoms:
  - "97 of 172 tests fail before assertions with TypeError reading setItem or clear of undefined"
  - "Node prints an ExperimentalWarning that localStorage is not available because --localstorage-file was not provided"
  - "Failures cluster in suites whose setup seeds StorageManager through the localStorage fallback in src/common/storage.ts"
root_cause: incomplete_setup
resolution_type: environment_setup
severity: high
framework_version: "node v26.13.0, happy-dom ^17.1.8, vitest ^3.0.7"
retire_when: "Node or happy-dom changes global injection so bare localStorage resolves to the DOM implementation. Check by running the full suite on Node 26 or newer without NODE_OPTIONS."
tags: [node-26, happy-dom, localstorage, vitest, test-environment]
---

# Node 26 shadows happy-dom localStorage, failing most suites on setup

## Problem

On Node 26, the documented `npm test` command fails most storage-backed suites before any assertion runs, even though the same tree passes fully on the Node versions the project was developed against. The failures look like product bugs in unrelated modules.

## Symptoms

- 97 of 172 tests fail with `TypeError: Cannot read properties of undefined (reading 'setItem')` (and the same shape for `clear`) originating in `StorageManager` fallback code.
- Node prints `ExperimentalWarning: localStorage is not available because --localstorage-file was not provided`.
- Suites that never touch storage pass; suites seeding config, history, or rate-limit state through `localStorage` fail in setup.

## What Didn't Work

- Plain `npm test`: 97 failures, all in setup paths that read or write the bare `localStorage` global.
- `--localstorage-file=<path>`: single suites pass, but parallel Vitest workers then share one on-disk localStorage file, producing cross-suite interference failures (6 failures across 4 files in a full parallel run that pass serially). It treats the symptom in Node's storage instead of restoring the DOM one.

## Solution

Disable Node's experimental webstorage global so happy-dom's `localStorage` is the one test code sees:

```powershell
# PowerShell (this environment blocks the npm.ps1 shim, hence npm.cmd via cmd)
$env:NODE_OPTIONS = "--no-experimental-webstorage"
cmd /c "npm test"
```

```bash
# POSIX shells
NODE_OPTIONS=--no-experimental-webstorage npm test
```

Verified on Node v26.13.0: the unmodified tree goes from 97 failures to 172/172 passing at baseline, and 273/273 passing with the collection-workspace port in PR #17 (pending merge at capture time).

## Why This Works

`StorageManager` deliberately falls back to the bare `localStorage` global when `chrome.storage` is unavailable (`src/common/storage.ts`), which is every Vitest run. happy-dom provides that global as part of the DOM environment, but Node 26 also defines its own experimental `localStorage` global, which is undefined unless `--localstorage-file` is supplied. Node's global shadows the DOM one, so fallback code reads properties of `undefined`. `--no-experimental-webstorage` removes Node's global at process start, leaving happy-dom's implementation visible again.

## Prevention

- On Node 26 or newer, run suites with `NODE_OPTIONS=--no-experimental-webstorage` (see Solution). Recognise the signature — mass setup failures reading `setItem`/`clear` of undefined plus the `--localstorage-file` experimental warning — as this environment issue, not product regressions.
- If Node 26 becomes the project's baseline, codify the flag in the test command or a pinned Node version instead of relying on every runner remembering it; that codification was left out of the capturing change because `package.json` has no engines field and the flag is version-scoped.

## Related Issues

- PR #17 (collection workspace operability port, pending merge at capture time) — its verification uncovered this workaround and depends on it under Node 26.
- `docs/solutions/workflow-issues/snapshot-lineage-vs-main.md` — the companion lesson from the same body of work about checking branch lineage before choosing a base.
