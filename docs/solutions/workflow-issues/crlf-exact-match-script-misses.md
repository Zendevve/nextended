---
title: Exact-match edit scripts silently miss on CRLF worktree files
date: 2026-12-12
category: workflow-issues
module: editing workflow (Windows checkout, autocrlf)
problem_type: workflow_issue
component: tooling
symptoms:
  - "A Node replace script reports success while making zero changes to a file"
  - "Multi-line exact-string replacements fail where the same text reads correctly in the editor"
  - "git warns 'LF will be replaced by CRLF' on every touched file"
root_cause: incomplete_setup
resolution_type: environment_setup
severity: medium
framework_version: "Windows, git autocrlf, Node v26.13.0"
retire_when: "The checkout is configured core.autocrlf=false or files are edited only with whitespace-tolerant tools. Check by running an exact-match replacement probe on a CRLF file."
tags: [windows, crlf, autocrlf, editing, tooling]
---

# Exact-match edit scripts silently miss on CRLF worktree files

## Problem

On this Windows checkout, files are LF in git but CRLF on disk (`core.autocrlf` converts on checkout; git warns "LF will be replaced by CRLF" for every touched file). Ad-hoc Node scripts that do exact `String.split`/`join` or multi-line template-string replacement against file contents containing `\n` silently match nothing: the script exits 0, prints "done", and the intended change never lands. The failure is silent — it looks exactly like success until a later review or grep notices the missing change.

## Symptoms

- A tokenize/fix script rewires most declarations but later additions (tabular-nums on two selectors, an armed-state CSS rule) never appear in the file, with no error.
- Single-line replacements keep working, which masks the problem: only replacements whose search text contains a newline fail.
- The dedicated edit tool does not have this problem (it matches ignoring line-ending variants and fails loudly on nomatch), so the defect only appears in hand-written scripts.

## What Didn't Work

- Trusting the script's exit code / "done" log line. `split().join()` on no match is an identity transform — no exception, no signal.
- Re-running the same script. Idempotent no-ops stay no-ops.

## Solution

When transforming files with a script on this checkout:

1. Normalize line endings first (`s.replace(/\r\n/g, '\n')`) and write back, or match with regexes that tolerate `\r?`.
2. Count replacements per pattern and assert the expected count; treat zero matches for a pattern you expected to hit as a failure, not a pass. Log misses explicitly per pattern.
3. Prefer the dedicated edit tool for one-off changes — it normalizes line endings and errors on no match.
4. After any scripted transform, verify with a grep/read of the result (the change being present), not by trusting the script output.

## Verification

Found twice during the native-UI redesign (branch `feat/native-nexus-ui`): tabular-nums additions and a merged CSS rule silently absent until the two-axis review flagged them. After switching to count-asserting replacements and CRLF-tolerant matching, the same transforms landed and were verified by grep.

## Prevention

- Treat "script ran clean" as no evidence; assert replacement counts and re-read the touched region.
- Keep the repo's LF convention in mind: any future `core.autocrlf=false` change retires this doc (see `retire_when`).
