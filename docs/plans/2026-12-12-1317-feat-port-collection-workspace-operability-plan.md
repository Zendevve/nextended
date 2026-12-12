---
title: Port Collection Workspace Operability to Main - Plan
type: feat
date: 2026-12-12
topic: collection-workspace-operability-port
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Port Collection Workspace Operability to Main - Plan

**Target base:** `origin/main` at `b7767ff` in this repository. File references below are repo-relative to that tree unless prefixed with a git ref.

## Goal Capsule

- Objective: On main, a collection user can choose mods, review a batch, start it, monitor and control it, and recover or finish it without a pointer-only step, an unnamed control, or an all-or-nothing recovery choice — the same behaviours `local-nextended` already shows, running on main's current structure.
- Means: Remap the local behaviours onto main's TypeScript collection components behind one shared dialog foundation, engine-owned split batch state, and scoped measured styles (KTD1–KTD8).
- Product authority: Direction came from the user in this session, confirmed at the scoping synthesis: full local operability set, remapped to main.
- Execution profile: One pull request containing U1–U7, cut from a fresh `origin/main` branch or worktree. This plan file is carried onto that branch first; no code lands on the current snapshot checkout.
- Stop conditions: Stop and return to planning if freshly fetched `origin/main` has moved so that the seams named here — `CollectionEngine.startBatchDownload`, the two modal components, `ProgressBarComponent` status, or `SingleDownloader.resolveDownloadUrl` error returns — no longer exist in the traced form, or if `git merge-base origin/main <port-branch>` is empty.
- Finishes: The implementer lands U1–U7 on the main-based branch and completes the Verification Contract, including finished automated suites and the manual loaded-extension walks.
- Open blockers: None blocking planning.

---

## Product Contract

### Summary

This plan ports the collection workspace operability work from `origin/local-nextended` (landed there via PR #16) onto `origin/main`, behaviour by behaviour, inside main's existing modular TypeScript structure.

### Problem Frame

The two lineages are unrelated histories describing different codebase generations, so nothing can be merged or cherry-picked across. The local lineage gained a keyboard-completable collection workspace; main's workspace, evolved separately, still has pointer-bound selection that loses checked state on every search re-render, modals with Escape-only dismissal and no focus management, a single progress counter that counts failures and skips as completions, silent history skipping with no resume choice, failures collected as a bare count, a stopped batch re-labelled "Finished" four seconds before it vanishes, and no rendered-contrast measurement behind its styles.

Main also carries contracts the local lineage never had — Safe Floor pacing (ADR-0003), Browser Download as the first-class method with a Vortex handoff watchdog (ADR-0004), request timeouts, a pinned selection-export format, and a conflict detector keyed to the collection container's identity. A literal copy of the local files would regress every one of those. The port therefore moves behaviours and state semantics, not files, text, or literals.

### Key Decisions

- **Own only the Collection workspace on main.** Popup, options page, Instant Download, and Archive Unlocker surfaces are untouched, as in the origin plan.
- **Remap behaviours, never merge lineages.** `origin/main` and `local-nextended` share no ancestor; the work is re-implemented against main's components (KTD8).
- **Preserve main's contracts where local behaviour conflicts with them.** Safe Floor pacing, Browser-first delivery with watchdog fallback, the `DownloadHistoryStore` shape, and the selection-export document stay exactly as main defines them; local behaviours that contradict those contracts are adapted, not transplanted.
- **Keep main's visual identity.** The orange primary and dark surfaces stay; only measured failing pairs change (KTD7), contrary to the local lineage's monochrome literals, which are evidence of method, not values to copy.

### Actors

- A1. Collection user — installs or updates a Nexus collection, choosing tiers or specific mods and controlling the batch while it runs.
- A2. Nexus Mods collection page — the host surface the panel and dialogs render on.
- A3. Download destination — Browser Download (default on main), Vortex via `nxm://` hand-off, or an external downloader, chosen in existing settings.

### Requirements

**Choosing mods**

- R1. A user can select and deselect mods, including a contiguous range, by pointer and by keyboard. No selection step is pointer-only.
- R2. The modal shows each row's selected state and the total selected count and size without relying on colour alone. Selection persists while searching, sorting, and filtering within the modal session, and survives a review-cancel reopen.
- R3. Each modal moves focus inside when it opens, contains focus while open, returns focus to its trigger on close, and closes with Escape or a backdrop action without starting downloads or clearing saved history. Route change or engine teardown settles every open dialog to its safe abort.

**Starting a batch**

- R4. Before a new batch starts, the user sees a plain review of scope, mod count, total size, and destination. Resume-remaining and retry-failed continuations bypass the review because the finish summary already presented their scope.
- R5. Each pre-start view has one primary start action. Secondary paths — tier-only downloads, selection, revision update, import and export, and history clearing — stay reachable and visually subordinate.
- R6. Start and recovery choices name the action and its object or count in verb-first labels. No start or recovery decision is presented as OK/Cancel.

**Running a batch**

- R7. Batch state is available as text — status, percent, and completed/total count — and pause, resume, stop, skip-pause, and skip-to controls have visible text or accessible names stating their action.
- R8. Pacing pauses and cooldown waits show the wait and its remaining time outside the log console, with a skip action naming the active wait. Pausing the batch suspends the wait, and skipping or jumping never changes pause state.
- R9. Essential status and failures are announced in a way a screen-reader user can perceive, without moving focus away from the control the user is operating.

**Recovering and finishing**

- R10. When some mods in a tier are already in saved progress, the user chooses explicitly between skipping those handed-off mods and starting over, with the count and consequence of each labelled. Starting over clears tier history only at the first successful hand-off.
- R11. A failed mod download becomes an explicit exception naming the mod, with continue-with-rest and stop-batch actions on the first ordinary failure. Critical blockers halt the batch with no dialog and a named cause in the finish summary; later ordinary failures are collected silently and named at finish.
- R12. The finished summary identifies handed-off, history-skipped, skip-to-skipped, and failed counts, names failed mods, states the terminal kind truthfully, and offers one clear next action.
- R13. Clearing saved progress is visually distinct from download actions and states that saved handed-off history is forgotten before the user confirms.

**Operable and readable for everyone**

- R14. Every interactive control in the workspace has an accessible name, a visible focus indicator when keyboard-focused, and a hit area of at least 24 by 24 CSS pixels.
- R15. Selection, batch state, and revision-diff categories never carry meaning by colour alone; each pairs colour with text, an icon, or a label.
- R16. At 320px width and 200% zoom, essential controls and content remain reachable without clipping. Long mod or file names wrap or truncate only with a way to reach the full value.
- R17. Motion and hover effects respect reduced-motion and hover-capability preferences, and every state change remains perceivable when motion does not run.
- R18. Text and control pairs meet WCAG 2.2 AA contrast for their category, measured on the rendered pair before any value changes.
- R19. Load, fetch, and empty states say what happened and the next step at that point, including a retry where rereading the same information cannot recover it. The log console is never the only place essential status or an actionable error appears.

### Key Flows

```mermaid
flowchart TB
  Panel[Collection panel] --> Review[Review dialog]
  Panel --> Select[Select Mods dialog]
  Select --> Review
  Review -->|cancel on select path| Select
  Review --> Resume[Resume choice dialog]
  Resume --> Loop[Per-mod loop]
  Loop -->|pacing or cooldown wait| Wait[Progress-area wait display]
  Wait --> Loop
  Loop -->|first ordinary failure| Exception[Failure exception dialog]
  Exception -->|continue collecting| Loop
  Loop -->|critical blocker| Halt[Batch halted]
  Loop --> Finish[Finish summary from retained state]
  Exception -->|stop| Finish
  Halt --> Finish
  Finish -->|resume remaining or retry failed| Loop
```

- F1. Choose, review, and start
  - **Trigger:** A1 opens the collection workspace on A2.
  - **Actors:** A1, A2, A3
  - **Steps:** A1 chooses a tier or specific mods; the review shows scope, count, size, and destination; A1 starts the one primary action.
  - **Covers R1, R2, R3, R4, R5, R6.**
- F2. Run and control the batch
  - **Trigger:** A batch is downloading to A3.
  - **Actors:** A1, A3
  - **Steps:** Status stays available as text while pacing waits and cooldowns are skippable; A1 pauses, resumes, skips, or stops without losing the batch state.
  - **Covers R7, R8, R9, R15, R17, R18.**
- F3. Recover and finish
  - **Trigger:** A partial tier resumes, a mod fails, or the batch ends.
  - **Actors:** A1, A3
  - **Steps:** Resume and failure appear as explicit choices; the finish summary names the terminal kind, the buckets, and the failed mods, and offers the matching next action.
  - **Covers R10, R11, R12, R13, R19.**

### Acceptance Examples

- AE1. Keyboard-only selection
  - **Covers R1, R14.**
  - **Given:** A1 uses only a keyboard.
  - **When:** A1 opens Select Mods and selects a contiguous range.
  - **Then:** Row states and the selected count update, focus stays visible throughout, and Download Selected is reachable without a pointer.
- AE2. Resume a partial tier
  - **Covers R6, R10.**
  - **Given:** Some mods in the chosen tier are already in saved progress.
  - **When:** A1 starts that tier.
  - **Then:** Two labelled choices appear with counts and consequences: skip the mods already in saved progress, or start over. Neither is labelled OK or Cancel.
- AE3. Failure and finish
  - **Covers R11, R12.**
  - **Given:** One mod fails while a batch is running.
  - **When:** The failure surfaces.
  - **Then:** The workspace names the mod and offers continue-with-rest and stop-batch. At finish, the summary identifies handed-off, history-skipped, and skip-to-skipped counts and names failed mods.
- AE4. Narrow, zoomed, reduced-motion use
  - **Covers R16, R17.**
  - **Given:** A 320px-wide viewport or 200% zoom, with reduced motion preferred.
  - **When:** A1 uses the panel and dialogs.
  - **Then:** Essential controls remain reachable, long names remain fully reachable, and every state change is perceivable without motion.
- AE5. Run, wait, and announce
  - **Covers R7, R8, R9.**
  - **Given:** A batch is running and enters a pacing pause or cooldown.
  - **When:** The user pauses, resumes, and skips the wait.
  - **Then:** Remaining wait time survives the pause, the skip control names the active wait, status remains available as text outside the log, and transitions announce once with no per-tick announcements.
- AE6. Route change during a dialog or batch
  - **Covers R3, R19.**
  - **Given:** A dialog is open, or a batch is waiting, on a collection page.
  - **When:** The user navigates to another Nexus page, so the router tears the engine down.
  - **Then:** No dialog, listener, or timer is orphaned on the next page, focus is not stranded, and no history was written by the teardown itself.

### Success Criteria

- A keyboard-only walkthrough on main completes choosing, reviewing, starting, pausing, resuming, and finishing, with a visible focus indicator and a named control at every stop (R1, R3, R7, R14).
- Every rendered text and control contrast pair in the workspace is measured on the Nexus host page and passes its WCAG 2.2 AA category (R18).
- Main's existing guarantees are demonstrably unregressed: the full automated suite passes, the build succeeds, Safe Floor pacing values are unchanged, Browser Download remains the default with its watchdog fallback intact, and the selection-export document and history storage shapes are byte-compatible for existing users.

### Scope Boundaries

**Deferred for later**

- Extension popup redesign, and Instant Download / Archive Unlocker control redesign.
- A full staged wizard beyond the review and finish summaries in R4 and R12.
- Exact finish values beyond the measured-contrast and focus criteria in U6.

**Outside this product's identity**

- Merging, cherry-picking, or copying files across the two lineages; prerequisite work is a fresh branch from `origin/main` (KTD8).
- New download destinations, methods, resolver classifications, API changes, or settings keys. `src/content/modules/singleDownloader.ts` and `src/content/modules/rateLimiter.ts` keep their public behaviour.
- Changes to the history storage shape, the selection-export format, the manifest, or the popup and options surfaces and stylesheets.
- Importing the local lineage's in-modal Select Missing action or its live speed/pause inputs; main's equivalents are the toolbar's Import Local Mod Files action and the options page, and duplicating them inside the workspace is a regression risk, not a port.

#### Deferred to Follow-Up Work

- Preview confirmation for Import Local Mod Files overwriting imported history, carried from the origin plan: the harm is reversible by importing the correct folder again, and no evidence yet shows that recovery failing.
- Abort plumbing for in-flight resolution and delivery, so pause and stop act immediately instead of after the current mod settles. Status text states the deferred effect meanwhile (R8).
- Persisting the retained terminal record across page reloads. It stays in memory on the engine, as locally; a reload falls back to the history-intersection resume choice for tier paths.
- Classifying login and suspension failures as distinct halt reasons. Main's resolver returns only a Cloudflare-challenge error and a generic resolution failure today, so the port halts on the blocker it can identify (KTD4); extending the resolver is follow-up work if Nexus responses make those states identifiable.
- A design-token system for the palette. The utility class names main's components use are defined nowhere in this repo; U6 defines scoped rules for touched surfaces instead of introducing tokens.

#### Considered and Not Built

- **Native `<dialog>` elements per modal** — rejected in KTD1: no precedent in this codebase, unverified happy-dom behaviour, and the router's element-removal teardown has no native close path. Revisit if the shared host ever needs native top-layer stacking.
- **Undoing a history write when the Vortex watchdog later fails** — the hand-off is recorded when the `nxm://` dispatch happens, before the watchdog can know the outcome. Awaiting the watchdog would stall the batch per mod; wording says "handed off" instead (KTD2). Revisit only with evidence of users acting on false hand-off counts.
- **Copy-Debug raw-response buttons per failure** — present locally, absent on main, and main's resolver omits raw text on its generic failure path. No requirement asks for it; the named-failure summary covers recovery.

### Dependencies / Assumptions

- The audience is all types of collection users, as in the origin plan.
- `origin/main` seams traced during planning still hold at implementation start; the Goal Capsule stop conditions cover drift.
- Rendered contrast pairs on main are unmeasured and partly host-supplied because the utility classes in component markup resolve, if at all, from the Nexus host stylesheet. U6 measures rendered pairs before changing any value.
- The Nexus collection page, download destinations, and collection settings keep their current behaviour.

### Outstanding Questions

Resolve Before Planning:

- None.

Deferred to Implementation:

- The exact focusable-element predicate that works in both a real browser and happy-dom's zero-layout environment (U1 execution note).
- Whether `inert` behaves in happy-dom 17 beyond setting the attribute; tests assert the attribute, and the manual walk is authoritative for behaviour (U1).

### Sources / Research

- Origin plan and landed behaviour: `origin/local-nextended:docs/plans/2026-12-12-1125-feat-collection-workspace-uiux-plan.md` (R1–R19, KTD1–KTD7) and commits `a4caa0d` through `0c5e620` touching only `modules/collection-downloader.js` and `content/styles.css` there. Requirements above mirror the origin numbering so traceability survives the port.
- Institutional learning: `docs/solutions/workflow-issues/snapshot-lineage-vs-main.md` — the lineages are unrelated, merge-base must be verified, and improvements for the other lineage are new planned work against that codebase, never a merge. Shaped KTD8 and the Execution profile.
- Single-pass behaviour trace of both trees (engine loop branches, modal lifecycles, resolver error returns, router teardown, storage shapes), cross-checked by parallel repo research. Load-bearing findings: main's utility classes are defined nowhere in the repo; `conflictDetector.ts` excludes own mounts by the `#nextended-collection-container` ancestor, so the container id and placement are untouchable; main's resolver returns only `cloudflare-challenge` and a generic failure; local `Promise.withResolvers` and rect-based focus filtering do not survive main's ES2022 lib and happy-dom; local zero-pause pacing conflicts with ADR-0003's Safe Floor.
- Main contracts: `docs/adr/0002-do-no-harm-contract.md` (scoped styles, no ambient page change), `docs/adr/0003-account-safety-floors.md`, `docs/adr/0004-browser-download-first.md`, `AGENTS.md` on main (strict TypeScript, `build.js` authoritative, Vitest + happy-dom).
- External research was skipped deliberately: the pattern source is the landed local implementation and main's own components, versions are pinned in main's `package.json`/`tsconfig.json`, and WCAG 2.2 AA thresholds were settled upstream. No decision here depends on an unsettled external option.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **One shared dialog host for every collection dialog, adapted from the local `registerModal` semantics.** (Inherits the origin plan's KTD1 outcome, re-justified for main, which has no `registerModal` to extend.) A small helper under `src/content/modules/collections/components/` owns open/close for the select and revision modals and the new review, resume, failure, and clear-history dialogs: `role="dialog"`, `aria-modal`, labelled by heading, trigger captured at open (an explicit trigger wins; a trigger inside a hidden menu resolves to its menu button), focus moved in to a named initial target, Tab containment, the engine container made inert while open, focus returned on close with a connected fallback. Every dialog returns a promise that never rejects; Escape, backdrop, teardown, and route change resolve to that dialog's safe abort. The promise uses the executor form, not `Promise.withResolvers`, which main's ES2022 lib does not type. Chosen over native `<dialog>` per component — no precedent in this codebase, happy-dom `showModal` support is unverified, and main's router teardown removes elements without a close path — and over duplicating trap logic into two existing components and four new ones. A bake-off was not run: the choice is judgeable from repo evidence (test seam, teardown seam, promise-gating need) and reversal stays inside the collections module. Governs R3, R4, R10, R11, R13.
- KTD2. **The engine owns split batch state; a pure helper derives terminal facts.** Counters (`handedOff`, `historySkipped`, `skipToSkipped`, `failed`, `halted`) and the retained terminal record live on `CollectionEngine`; remainder ordering, retry subsets, carried-bucket adjustment, and the auto-clear predicate are pure functions in a new `src/content/modules/collections/utils/batchState.ts` following the `revisionDiffer.ts`/`fileMatcher.ts` precedent, so they are testable without DOM, timers, or Chrome APIs. `ProgressBarComponent` stays presentational and gains a `HALTED` status plus accessor methods mirroring the existing `isStopped()` flow-narrowing workaround. Tier history writes stay exactly where main writes them today — per successful hand-off, only for tier-sourced runs — with two deliberate alignments to local semantics: select- and revision-sourced runs carry no history tier, so they neither skip nor write history (main today writes them into the `all` bucket, polluting later Download All runs), and a clean, fully accounted tier run clears its bucket under the strict condition in U3. Hand-off counts dispatches, including the Vortex `nxm://` dispatch the watchdog may later fall back from, and all wording says "handed off", never "downloaded". Chosen over counters inside the progress component (a display class with UI-mutated fields) and over deriving state from history afterwards (history cannot represent select/revision batches, failures, or halted mods). Governs R10, R11, R12.
- KTD3. **One start gate at the top of `startBatchDownload`, with the source threaded through and the outcome returned to the toolbar.** All five entry paths (all, mandatory, optional, select, revision) pass the review, then the resume choice when the history intersection is positive; a re-entrancy guard refuses a second start while a decision is pending or a batch runs. The toolbar's start callback becomes awaitable and returns an outcome, because the toolbar owns the Select Mods modal that a select-path review cancel must reopen with its selection intact; other cancels abort to the idle panel with focus on Download All. Resume-remaining and retry-failed continuations bypass review and resume — the summary already presented their scope — and re-enter under the same guard with retained subsets and carried buckets. Chosen over reviews at each toolbar call site, which would let the paths drift. Governs R4, R5, R6, R10.
- KTD4. **Failures partition by the reasons main's resolver actually returns.** The implementation first enumerates every error return of `SingleDownloader.resolveDownloadUrl`; on today's main that set is `cloudflare-challenge` plus a generic failure. The Cloudflare challenge halts the batch with no dialog, and the finish summary names the cause and the next step. Any other failure opens the exception dialog once, naming the mod; choosing continue collects later failures silently, and dismissal or stop ends the batch as a stopped terminal state. Local-only reasons (`not-logged-in`, `suspended`) are not invented, and the single-download flow's VPN redirect for challenges is not applied mid-batch. Governs R11, R12.
- KTD5. **A `selectedIds` set is the selection source of truth in Select Mods; the native checkbox remains the only toggle path.** Main today derives selection from whichever checkboxes are in the DOM, so any search or sort re-render silently drops off-view selections and import only affects visible rows. The set survives re-renders, drives rendering, counts, and export, and shifts use the anchor row's toggled state for both Shift+click and Shift+Space, mutating in place and restoring focus. Import keeps main's pinned v1 document shape and replace semantics, applied to the full set rather than the visible rows; the local raw-array format and merge-on-import are deliberately not ported. A roving-tabindex grid was rejected on the same grounds as locally: the native checkbox provides toggle, state, and screen-reader semantics for free. Governs R1, R2, R19.
- KTD6. **One wait helper in the engine, with the wait rendered by the progress component and transitions announced from panel-local live regions.** Cooldown and pacing become two sequential labelled waits; remaining time suspends while paused and is preserved across pause/resume, skipping names and ends only the active wait, and skipping or jumping never changes pause state. Pause is also observed before each dispatch, not only inside waits as on main today. Announcements cover wait start/end, stop, halt, and finish only — never per-mod progress or per-tick countdowns, and never the per-second log spam main's cooldown loop emits today. Safe Floor pacing inputs are untouched: waits consume `RateLimiter.registerDownload()` and `calculateFilePause()` exactly as now. Governs R7, R8, R9.
- KTD7. **Measure rendered pairs on the Nexus host, then change only failing literals in scoped rules in `src/content/styles/content.css`.** Main's component utility classes (`bg-surface-low`, `text-neutral-moderate`, `flex`, `hidden`, and the like) are defined nowhere in this repo, so declared values alone prove nothing; rendered pairs in the loaded extension are the evidence. New and touched surfaces get scoped `.nextended-*` / `#nextended-collection-container` rules following the file's existing `!important` precedent against host CSS, rather than more utility classes. Defining the missing utilities globally was rejected: it would restyle surfaces this plan does not own and change the conflict detector's marker environment. The container element's id and class list are preserved verbatim, and no summary or dialog markup joins the detector's foreign signature outside that container. Governs R14–R18.
- KTD8. **Port by re-implementation on a fresh `origin/main` base; never merge or cherry-pick across lineages.** Execution begins by fetching, verifying a non-empty merge-base against the port branch, and creating the branch from current `origin/main`; the same check is repeated at PR time because `local-nextended` already advanced once past the snapshot this checkout started from. Governs the Execution profile and every unit's base.

### High-Level Technical Design

**Behaviour-to-seam map.** Local seams do not exist on main; each behaviour lands on the main seam that owns the same decision today.

| Behaviour | Local seam (origin/local-nextended) | Main seam | Unit |
|---|---|---|---|
| Dialog lifecycle | `registerModal` in the monolith | New shared dialog host + the two modal components | U1 |
| Selection state | `selectedIds` set in the monolith | `SelectModsModalComponent` DOM queries → set | U2 |
| Batch counters / terminal | Controller buckets + `lastBatch` | `CollectionEngine` loop + pure `batchState` util | U3 |
| Review / resume / failure | Queue-top gate + decision dialogs | `startBatchDownload` gate + new decision dialogs | U4 |
| Waits / announcements | `waitWithControls` + live regions | Engine wait helper + progress component regions | U5 |
| Contrast / focus / motion | `.nc-*` literals in `content/styles.css` | Scoped rules in `src/content/styles/content.css` | U6 |

```mermaid
flowchart TB
  Router[src/content/index.ts route teardown] -->|dispose| Engine[CollectionEngine]
  Toolbar[CollectionToolbarComponent] -->|awaitable start, source threaded| Engine
  Toolbar --> Select[SelectModsModalComponent]
  Toolbar --> Revision[UpdateRevisionModalComponent]
  Select --> Host[Shared dialog host]
  Revision --> Host
  Engine --> Decisions[Review / resume / failure / clear dialogs]
  Decisions --> Host
  Engine --> BatchState[batchState pure derivations]
  Engine --> Progress[ProgressBarComponent]
  Engine --> Log[LogConsoleComponent]
  Engine --> Storage[StorageManager history]
```

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> AwaitingDecision: start requested
  AwaitingDecision --> Idle: abort or dismiss
  AwaitingDecision --> Downloading: review and resume resolved
  Downloading --> Paused: pause action
  Paused --> Downloading: resume action
  Downloading --> Waiting: pacing pause or cooldown
  Waiting --> PausedWaiting: pause during wait
  PausedWaiting --> Waiting: resume wait
  Waiting --> Downloading: wait ends or is skipped
  Waiting --> Stopped: stop during wait
  PausedWaiting --> Stopped: stop during paused wait
  Downloading --> FinishedClean: queue completes, no failures
  Downloading --> FinishedWithFailures: queue completes with failures
  Downloading --> Stopped: stop action, exception stop, or safe abort
  Downloading --> Halted: critical blocker reason
  Stopped --> Downloading: resume remaining
  Halted --> Downloading: resume remaining
  FinishedWithFailures --> Downloading: retry failed
  FinishedClean --> Idle: dismiss
  Stopped --> Idle: dismiss
  Halted --> Idle: dismiss
```

```mermaid
flowchart TB
  Open[Dialog opens, trigger captured] --> FocusIn[Focus moves in, container inert]
  FocusIn --> Choice{Explicit choice, Escape, backdrop, or teardown}
  Choice -->|explicit choice| Resolve[Resolve that choice]
  Choice -->|dismiss or teardown| ResolveAbort[Resolve safe abort]
  Resolve --> Close[Close, restore inert]
  ResolveAbort --> Close
  Close --> Return[Focus returns to trigger or fallback]
```

### Sequencing

1. U1 first; every later dialog inherits its contract.
2. U2 and U3 next, in either order; selection state and batch-state correctness are independent and both feed U4.
3. U4 and U5 after U3, in either order; decision dialogs consume the counters, and the wait helper preserves the terminal model U3 defines.
4. U6 last among implementation units, because focus, contrast, motion, and narrow-width styles land on final surfaces. Measurement inside U6 still precedes any value change.
5. U7 closes the port: full verification plus removal of the superseded paths each earlier unit left behind only until its replacement landed.

### System-Wide Impact

- Router teardown: `src/content/index.ts` currently removes the engine element and nothing else, orphaning body-appended modals and window listeners. U1 adds a dispose call at that seam; no other router behaviour changes.
- Host-page interference (ADR-0002): new styles stay inside `#nextended-collection-container` and `.nextended-modal` subtrees and must win against Nexus host CSS without leaking out, so the page the user did not invoke nextended on remains untouched.
- Conflict detection: the container id, its class list, and its position as ancestor of toolbar, progress, and summary are preserved, and body-appended dialogs avoid the foreign toolbar class combination entirely (KTD7).
- Shared content stylesheet: `src/content/styles/content.css` also styles the archive-injector surface; scoped workspace selectors must not alter `.nextended-archive-actions` rendering.
- Storage shapes do not change. History write semantics align for select/revision runs (KTD2), which is a behaviour change for existing users and is called out there and in U3's characterization tests.
- `SingleDownloader`, `RateLimiter`, GraphQL client, background, popup, and options are untouched; U3 step 1's resolver enumeration verifies the resolver surface without modifying it.

### Risks & Dependencies

- Happy-dom has no layout and uncertain `inert` behaviour, so focus-trap tests can pass while real-browser visibility fails, or fail while the browser works. U1 names the predicate as an execution-time verification item and keeps the manual keyboard walk authoritative.
- Main's undefined utility classes mean rendered colours are partly host-supplied; measured pairs may implicate host CSS this repo does not control. U6's scoped rules are the mitigation, measured before any change.
- History semantics are the only persistent-data risk: the strict auto-clear condition and the select/revision tier alignment both change when existing users' history is written or cleared. U3 characterizes main's current behaviour in tests before changing it, bucket by bucket.
- The Vortex watchdog fallback can complete after the batch's terminal record is rendered, and only one hand-off watch is pending at a time, so a newer hand-off can silently replace an earlier mod's watch and its fallback notice. Counters therefore describe hand-offs, and the summary wording carries that caveat (KTD2).
- The Nexus host DOM and CSS change without notice. The Goal Capsule stop conditions cover contradictions found against the traced seams.

---

## Implementation Units

### U1. Shared dialog host and lifecycle seam

**Goal:** Every collection dialog on main opens, traps, dismisses, and closes through one safe, awaitable contract, and route teardown cannot orphan a dialog.

**Requirements:** R3; enables R4, R10, R11, R13 for U4; R14 for the names in step 5

**Dependencies:** None.

**Files:** `src/content/modules/collections/components/dialogHost.ts` (new), `src/content/modules/collections/components/selectModsModal.ts`, `src/content/modules/collections/components/updateRevisionModal.ts`, `src/content/modules/collections/components/collectionToolbar.ts` (explicit trigger, disclosure naming and Escape handling, panel status line, listener removal on dispose), `src/content/modules/collections/collectionEngine.ts` (dispose), `src/content/index.ts` (dispose call), `src/content/styles/content.css` (host/backdrop/dialog classes), `tests/unit/dialogHost.test.ts` (new), `tests/unit/collectionToolbar.test.ts` (new), `tests/unit/selectModsModal.test.ts`

**Approach:**

1. Implement the host per KTD1: a component-agnostic opener that takes a backdrop element, an inert target, an optional explicit trigger, a named initial-focus target, and a per-dialog abort value, and returns a close function carrying a never-rejecting executor-form promise. There is no destructive flag; each caller names its least destructive action as the initial-focus target.
2. Capture the trigger with the fallback order in KTD1, re-pointing a trigger hidden inside the closed toolbar menu to the menu button. The toolbar passes its menu button explicitly for menu-opened dialogs, since main's menu items are buttons whose elements hide with the menu.
3. Move focus to the initial target, contain Tab and Shift+Tab, make the inert target inert and restore its prior state on close, and return focus to the trigger or a connected fallback on close. Set `role`, `aria-modal`, and `aria-labelledby` from the heading. Named initial targets: search input (Select Mods), current-revision select (Revision), primary Start (Review), Skip (Resume), Continue collecting (Failure), Keep (Clear). The engine-opened Failure dialog captures the pause/resume control as its explicit trigger before opening and returns focus there on Continue; on Stop, focus goes to the finish summary's primary action (U4).
4. Register the revision modal's backdrop listener once inside the host instead of per `open()` call, which leaks a duplicate today, and give both existing modals explicit `open()` results that preserve their current callbacks for Download Selected / Download Updates.
5. Treat the toolbar caret as a disclosure, not a menu widget: name it ("More collection download options") and sync `aria-expanded` and `aria-controls` only, with no `role="menu"` and no `aria-haspopup` value. Menu items remain ordinary Tab stops. Activation, Escape, outside click, or focus leaving the caret-and-menu container closes the menu and syncs `aria-expanded`; Escape returns focus to the caret. Add a scoped closed-state `display:none` rule for the menu in `content.css` instead of relying on the host-supplied `hidden` utility. Add a persistent panel status line to the toolbar markup (`role="status"`, polite) with a setter for outcomes that must be perceivable outside the log — empty starts, refused starts, and the clear-history result — used by U3 and U4. Remove the toolbar's document click listener on dispose.
6. Add `dispose()` on the engine: it sets a disposed flag before closing any open dialog to its abort value and tearing down child listeners, and suppresses focus return. The engine checks the flag after every awaited dialog and URL resolution, and the U5 wait helper terminates on it, so a teardown abort is distinct from a user cancel: it suppresses the select-path reopen and any focus return that a user cancel performs (U4). Call `dispose()` from `src/content/index.ts` before removing the engine element on route change.

**Patterns to follow:** Local `registerModal` semantics in `origin/local-nextended:modules/collection-downloader.js`; main's existing per-component `open()`/`close()` shape and window-Escape handling in both modal components, with the listener target moved to the host's single registration and existing modal tests updated to dispatch there.

**Execution note:** Characterize happy-dom first: whether `focus()`, `document.activeElement`, `inert`, and `getClientRects()` behave, then choose the focusable predicate that includes elements under zero layout while excluding hidden subtrees in a real browser. Do not copy the local rect-based filter verbatim.

**Test scenarios:**

- Open Select Mods from the toolbar menu by keyboard, press Escape, and confirm focus lands on the caret button, not the hidden menu item, and the menu button reports collapsed afterwards.
- Open a dialog, Tab through every stop, and confirm focus never reaches the container behind it; Shift+Tab wraps the same way; assert the inert attribute is set while open and removed after.
- Press Escape with the toolbar menu open and confirm only the menu closes; press Escape again with a dialog open and confirm the dialog resolves its abort value.
- Dispose the engine with a dialog promise pending, and confirm the promise resolves to the abort value instead of hanging, no modal element remains in `document.body`, and a select-path review disposed mid-await reopens nothing and dispatches nothing.
- Open the revision modal twice on one instance and confirm exactly one backdrop dismissal occurs per click, with no duplicate listeners.
- Request a dialog close twice, by Escape and by backdrop in the same tick, and confirm the promise resolves once with the first value.

**Verification:** All scenarios pass in Vitest/happy-dom, existing select-modal suites still pass, and a manual keyboard pass in the loaded extension shows visible focus containment. No dialog can hang, reject unhandled, or strand focus on `body`.

### U2. Selection and revision modal operability

**Goal:** Choosing mods and reading a revision diff work completely by keyboard on main, with persistent visible state and named empty and error outcomes.

**Requirements:** R1, R2, R15, R19 (F1, F3)

**Dependencies:** U1.

**Files:** `src/content/modules/collections/components/selectModsModal.ts`, `src/content/modules/collections/components/updateRevisionModal.ts`, `src/content/modules/collections/utils/escapeHtml.ts` (new), `src/content/styles/content.css`, `tests/unit/selectModsModal.test.ts`, `tests/unit/updateRevisionModal.test.ts` (new)

**Approach:**

1. Introduce the `selectedIds` set and a current-view list per KTD5. Rendered checkboxes derive from the set; count and size pills are computed from the set, never from DOM queries. The existing `input[data-file-id]` row selector that current tests rely on is preserved.
2. Handle ranges in the delegated change path: record the anchor on a plain toggle, and apply the endpoint's toggled state across the anchored range in the current view for Shift+click and Shift+Space alike, mutating rows in place and restoring focus to the anchor row.
3. Preserve focus across re-renders: record the focused row before a rebuild, restore to the same mod or the nearest remaining row, and never move focus out of the search or sort controls when they trigger the rebuild. Reset the anchor when the view changes by search or sort.
4. Apply import to the full set with replace semantics and re-render, keeping the v1 document shape and the existing ignored-entries reporting; export reads from the set. Label bulk actions for the filtered scope ("Select all shown") while a search is active, and count off-view selections in the pills throughout.
5. Add an `initialSelectedIds` constructor input so a later unit can reopen the modal with selection intact, without changing the existing two-argument construction used by current tests and the toolbar.
6. Label the search and sort controls, add an empty-results message with a clear-search action, require mod and file names to wrap rather than truncate (rows may grow and the checkbox stays top-aligned; `title` is only a supplement, since a tooltip is unreachable by keyboard and touch), and escape every interpolated name and attribute at the row sink.
7. In the revision modal, guard `calculateDiff` with a latest-request token so stale fetches cannot overwrite newer results or enable Download from an old diff; name the same-revision and no-differences outcomes in text; surface load and fetch failures as a named error with Retry instead of falling back to the current mods as if they were fetched. Escape diff names in text and `title` attributes, and make diff entries wrap long names instead of truncating to a title-only reveal.

**Patterns to follow:** Main's own `SelectionDocument` v1 handling and status reporting in `selectModsModal.ts`; local range/focus-restore semantics in `origin/local-nextended:modules/collection-downloader.js`; main's labelled revision selects as the labelling precedent.

**Execution note:** Characterization first: add failing tests for selection loss across search and visible-only import against current main behaviour, then change the state model. The existing test helpers (`checkbox()`, `importJson()`, status-observer completion) are the seam to reuse.

**Test scenarios:**

- Covers AE1. Select a range by keyboard only, including Shift+Space, change search text, and confirm selection, count, size, and focus position survive the re-render.
- Solve the search-focus case: type a multi-character term character by character and confirm every character lands in the search box and focus never leaves it.
- Filter to a subset, run Select All, and confirm the label and count both make the filtered scope obvious, and clearing the filter keeps the off-view selections.
- Search for text with no matches, and confirm an inline empty message with a clear action appears instead of a blank list.
- Import a v1 selection while a filter hides some matching rows, and confirm all matching entries end up selected and counted, and malformed documents still leave the set untouched.
- Change both revision selectors quickly with a slow fetch in flight, and confirm only the latest result enables Download; fail the fetch and confirm a named error with Retry appears.

**Verification:** AE1's selection half passes keyboard-only in tests; no selection step requires a pointer, no async outcome renders as silence, and the pinned v1 import/export tests pass unmodified in shape.

### U3. Batch state core: counters, terminal record, history semantics

**Goal:** Main's engine records exactly what happened to every mod, so resume counts, history clearing, and summaries report the truth without changing the storage shape.

**Requirements:** R10, R12 (enables AE2 and AE3 presentation in U4)

**Dependencies:** U1.

**Files:** `src/content/modules/collections/collectionEngine.ts`, `src/content/modules/collections/components/collectionToolbar.ts` (start-callback signature only; awaitable outcome conversion lands in U4), `src/content/modules/collections/components/progressBar.ts`, `src/content/modules/collections/utils/batchState.ts` (new), `tests/unit/batchState.test.ts` (new), `tests/unit/collectionEngine.test.ts` (new)

**Approach:**

1. Before changing the loop, enumerate every error return of `resolveDownloadUrl` and the `DownloadResolutionResult` shape; record the critical-reason set for KTD4 in the unit's test fixtures. Today that set is the Cloudflare challenge only.
2. Add the pure derivations in `batchState.ts`: empty buckets, terminal-kind derivation, remainder and retry-mod ordering, carried-bucket adjustment for continuations, the history-intersection count, and the strict auto-clear predicate.
3. Split the engine's single progress increment into the five buckets at the existing branch points (history hit, skip-to jump, resolution failure, hand-off, critical halt), and render progress on the progress component from the bucket sum over the full-scope total. Keep `setProgress`/`setModsCount` display behaviour compatible.
4. Thread an explicit source and history tier per KTD2/KTD3: tier runs write and skip against their bucket; select and revision runs carry no history tier and neither skip nor write. The history object's `{all, mandatory, optional}` shape does not change.
5. Implement start-over as a pending flag that clears the tier bucket immediately before the first successful hand-off appends to it, and retain that flag in the terminal record so a halt before any hand-off does not lose it.
6. Apply the strict auto-clear: only for tier-sourced runs, only when handed-off plus history-skipped accounts for the full original scope and failed, halted, and skip-to-skipped are all zero, evaluating continuations against the full scope with carried buckets.
7. Retain the terminal record on the engine after the loop returns — full-scope mods, history tier, source, buckets, failures, halted mod and reason, index offset, start-over flag, destination label, remainder, retry mods, terminal kind — in memory only. Add the `HALTED` progress status with label and an `isHalted()` accessor, and replace direct `status` field reads in the engine with accessors so the flow-narrowing workaround from main's history is preserved.
8. Add the re-entrancy guard: a second start while a decision is pending or a batch is active changes nothing and surfaces a message on the toolbar panel status line from U1.
9. Check stop state after URL resolution and before dispatch: a mod resolved while the user stopped is not dispatched and leads the not-attempted remainder.

**Patterns to follow:** Pure-util precedent in `src/content/modules/collections/utils/revisionDiffer.ts` and `fileMatcher.ts`; main's `isStopped()` method pattern in `progressBar.ts`; existing static-class spy patterns (`vi.spyOn` on `SingleDownloader`, `StorageManager`, `RateLimiter`) from `tests/unit/singleDownloader.test.ts`.

**Execution note:** Characterization before behaviour change. Main has no `collectionEngine.test.ts` today; write tests that pin current branch behaviour (history-skip increments progress, failures increment progress, stop is overwritten by Finished, select runs write the `all` bucket), run them, then change the loop. Default test config is Browser Download, which also keeps happy-dom away from `location.href` navigation on the Vortex branch.

**Test scenarios:**

- Run a tier batch with some mods already in history, and confirm history-skipped increments only for intersection members while handed-off increments only for dispatched mods.
- Skip-to past several mods, finish the batch, and confirm history is not cleared and the skipped mods appear in neither remainder nor retry set.
- Start over after a confirmed choice and halt before any hand-off, and confirm prior tier history is still intact.
- Stop a select-sourced batch after a failure, and confirm the retained remainder orders failed mods first, then not-attempted mods, with no history written for the run.
- Complete a tier fully by hand-offs plus history skips, and confirm the strict auto-clear fires; repeat with one failure and confirm it does not.
- Stop while URL resolution is in flight, and confirm the resolved mod is not dispatched and leads the remainder.
- Request a second start while a decision promise is pending, and confirm counters, flags, and history are unchanged.

**Verification:** Bucket totals reconcile with per-mod log lines in every scenario, including continuations with carried buckets. No history clear happens for a run with failed, halted, or skip-to-skipped mods.

### U4. Review gate, resume/failure decisions, finish summary, clear-history

**Goal:** Every new non-empty batch start passes one review (Resume-remaining and Retry-failed continuations bypass review and resume because the finish summary already presented their scope), resume and failure choices are explicit and safe, every ending lands on a truthful summary with one clear next action, and saved progress can be cleared behind a confirmation.

**Requirements:** R4, R5, R6, R10, R11, R12, R13, R19 (F1, F3)

**Dependencies:** U1, U2, U3.

**Files:** `src/content/modules/collections/collectionEngine.ts`, `src/content/modules/collections/components/collectionToolbar.ts`, `src/content/modules/collections/components/decisionDialogs.ts` (new), `src/content/modules/collections/components/finishSummary.ts` (new), `src/content/modules/collections/utils/formatSize.ts` (new), `src/content/modules/collections/utils/escapeHtml.ts` (from U2), `src/content/styles/content.css`, `tests/unit/decisionDialogs.test.ts` (new), `tests/unit/collectionToolbar.test.ts` (new), `tests/unit/collectionEngine.test.ts`

**Approach:**

1. Gate at the top of `startBatchDownload` per KTD3: empty runs show a message on the toolbar panel status line from U1 and open no dialog; otherwise the review dialog shows scope by source, the count of the mods argument, total size by the new shared formatter, and the destination derived from live config (Browser Download by default, Vortex hand-off, or the configured external downloader). One verb-first primary names the count; Cancel is secondary.
2. Make the toolbar start callback awaitable and return the gate outcome. A select-path review cancel reopens Select Mods through the toolbar with the selected ids passed back; any other user cancel aborts to the idle panel with focus on Download All. A teardown-disposed abort returns a distinct internal outcome with no reopen and no focus return, because the engine is being removed. When progress first shows, move focus to the pause/resume control.
3. Open the resume dialog only for tier-sourced runs with a positive intersection count, both choices labelled with count and consequence per R6/R10, initial focus on Skip. Dismissal aborts with history untouched. Continuations bypass review and resume per KTD3.
4. Apply KTD4 in the loop: a critical reason halts with no dialog; the first ordinary failure opens the exception dialog naming mod and file, offering continue-collecting and stop-batch, with dismissal stopping safely; later failures collect silently while collect-only stands. Escape every rendered name.
5. Replace the unconditional Finished status and four-second auto-hide with the finish summary component, rendered inside the collection container from the retained record: terminal-kind title, hand-off wording per destination, history-skipped and skip-to-skipped counts, failed names, halted mod with cause and next step for the reasons main can produce, and remaining count. The primary action follows the terminal kind (Retry failed, Resume remaining, or Dismiss), focus lands on it, and starting a new batch clears it. Toolbar visibility follows main's existing lifecycle: hidden from progress show until the summary renders, shown again alongside the summary, and inert behind any pending decision dialog, with the engine guard as backstop only.
6. Wire Resume remaining and Retry failed through the engine continuations from U3, using the panel's current destination setting and the retained full-scope and carried-bucket inputs.
7. Add the danger-styled Clear Saved Progress menu item to the toolbar menu, behind the clear-history confirmation dialog (initial focus on Keep), deleting only this collection's history entry on confirm and reporting success or failure on the toolbar panel status line with focus kept on the caret; the log line is secondary detail, and a failed deletion leaves history untouched and says to try again.

**Patterns to follow:** Local dialog copy and sequencing in `origin/local-nextended:modules/collection-downloader.js` (`openReviewDialog`, `openResumeDialog`, `openFailureDialog`, `openClearHistoryDialog`, `renderFinishSummary`), reworded for main's destinations and reasons; main's component-class pattern for the two new components.

**Execution note:** Test-first at the seams main already supports: decision dialogs as black-box DOM components, the toolbar with seeded storage, and the engine with spied statics. The summary is the observable surface for the retained record, so private engine state needs no test-only accessors.

**Test scenarios:**

- Covers AE2. Start a partly downloaded tier and confirm both resume choices carry counts, neither is labelled OK or Cancel, and dismissal leaves history untouched.
- Covers AE3. Fail one mod mid-batch, confirm the exception names it and offers continue and stop; continue, fail another, and confirm no second dialog opens; confirm the summary names both failures.
- Trigger the critical reason, and confirm the batch halts with no dialog, the summary names the cause and next step, and the halted mod leads Resume remaining.
- Cancel review from the select path, and confirm Select Mods reopens with the same selection and count. Cancel review from the revision path, and confirm the batch aborts to the idle panel instead.
- Confirm review and resume by keyboard, and confirm visible focus lands on the pause/resume control as progress shows.
- Resume a stopped batch that excludes skip-to-skipped mods, complete it, and confirm tier history is not cleared.
- Stop a batch mid-way and confirm the summary offers Resume remaining, its label carries the count, and focus lands on it.
- Open Clear Saved Progress, dismiss the confirmation, and confirm history is unchanged; confirm it, and confirm only this collection's entry is gone while another collection's entry survives.
- Start Download Selected with nothing selected and confirm no dialog opens, no batch starts, and an actionable status appears outside the log.

**Verification:** AE2 and AE3 pass. No ending relabels a stopped or halted batch as finished, and no dismissal path deletes history.

### U5. Waits, running controls, and announcements

**Goal:** Running state is readable outside the log, waits behave under pause and skip, and assistive technology hears transitions once.

**Requirements:** R7, R8, R9, R17 (status perceivable without motion)

**Dependencies:** U3; U1 for live-region placement under inert containers.

**Files:** `src/content/modules/collections/collectionEngine.ts`, `src/content/modules/collections/components/progressBar.ts`, `src/content/styles/content.css`, `tests/unit/progressBar.test.ts` (new), `tests/unit/collectionEngine.test.ts`

**Approach:**

1. Replace the two inline wait loops with one engine wait helper per KTD6, driven by wall-clock remaining time. Fix pause accounting so remaining time is preserved across pauses for both the pacing wait (already correct on main) and the cooldown wait (which decrements through pauses today). The helper terminates immediately when the engine is disposed (U1).
2. Observe pause before each dispatch with a short poll, and state in the status text that pause and stop during a resolution or delivery take effect after the current mod settles.
3. Render the active wait's label and remaining time in the progress area, update the skip control's name to the active wait, and make it inactive outside a wait so no stale flag arms the next wait; if inactivating it while it holds focus — including right after a successful skip — move focus to the pause/resume control rather than dropping focus to the page body. Skipping or jumping never changes pause state: remove the auto-resume from the skip handlers, and apply a skip-to recorded while paused when the batch resumes.
4. Stop during a wait ends the wait and lands on the stopped terminal state from U3. Pacing inputs remain `RateLimiter.calculateFilePause()` over existing config; the Safe Floor clamp is untouched and no zero-pause path is introduced.
5. Name the pause/resume and stop controls with text or accessible names synced in `setStatus`, including pressed state on the toggle, and label the skip-to input "Skip to mod number". Invalid skip-to entries (blank, current index, or past the end) record no jump, keep focus in the input, and show a polite visible range message ("Enter a number from <current+1> to <total>") that also announces through the live region; a valid entry clears it.
6. Add the scoped visually-hidden utility and persistent polite and assertive live regions to the progress component per KTD6, announcing only transitions: wait start and end, stop, critical halt, and finish. Per-mod progress and countdown ticks stay non-live, and cooldown no longer logs a line per second.

**Patterns to follow:** Local `waitWithControls` semantics and live-region placement in `origin/local-nextended:modules/collection-downloader.js`; main's `setStatus` as the single status writer in `progressBar.ts`.

**Execution note:** Fake-timer precedents exist in `tests/unit/singleDownloader.test.ts`, `tests/unit/graphQLClient.test.ts`, and `tests/unit/options.test.ts`; copy their `vi.useFakeTimers()` patterns for engine waits, or design zero-length waits and a skip flag that short-circuits deterministically. Beware async storage interleaving under fake timers.

**Test scenarios:**

- Covers AE5. Start a cooldown, pause the batch for longer than the cooldown, resume, and confirm the remaining wait is preserved, not collapsed.
- Press Skip Pause with no wait active, start the next mod, and confirm its wait still runs in full.
- During cooldown, confirm the skip control names the cooldown; skip it, and confirm the pacing wait still runs.
- Pause during a resolution, and confirm nothing further is dispatched until resume, and the status text says the pause takes effect after the current mod settles.
- Apply Skip To while paused, and confirm the jump is recorded, the batch stays paused, and the jump applies on resume.
- With the accessibility tree, confirm wait start, halt, and finish announce once each, and no per-mod or per-tick announcements occur.
- Tab to the skip-to input and confirm it announces "Skip to mod number"; enter an out-of-range index and confirm the range message appears and announces, focus stays in the input, and nothing is skipped; then enter a valid index and confirm the message clears.

**Verification:** R8 holds by measurement against the clock in tests. Announcements occur only on transitions, and the Safe Floor test suite passes unmodified.

### U6. Measured contrast, visible focus, motion, and narrow-width styles

**Goal:** The finished surfaces stay visible, legible, and reachable at narrow widths, under zoom, and under reduced motion, on main's rendered styles rather than local literals.

**Requirements:** R14, R15, R16, R17, R18, R19 (final portion of AE1 and AE4)

**Dependencies:** U1, U2, U4, U5.

**Files:** `src/content/styles/content.css`, `src/content/modules/collections/components/collectionToolbar.ts`, `src/content/modules/collections/components/progressBar.ts`, `src/content/modules/collections/components/selectModsModal.ts`, `src/content/modules/collections/components/updateRevisionModal.ts`, `src/content/modules/collections/components/decisionDialogs.ts`, `src/content/modules/collections/components/finishSummary.ts`, `src/content/modules/collections/components/logConsole.ts`

**Approach:**

1. Measure every rendered text and control pair in the workspace in the loaded extension before changing any value, including pairs over the progress fill, over modal backdrops, inline log colours, diff heading colours, disabled controls, and the orange primary at rest and hover. Record each pair's before and after ratios in the PR description. Change only failing literals, in scoped rules per KTD7.
2. Define the shipped styles for new and touched surfaces in `content.css` under `#nextended-collection-container` and `.nextended-modal` selectors; do not add further utility classes whose definitions do not exist in this repo, and do not mass-rewrite existing component markup beyond the surfaces these units touch.
3. Add a scoped `:focus-visible` block for buttons, menu items, inputs, selects, rows (via `:has(input:focus-visible)`), and dialog/summary actions, preferring the browser ring with offset and restoring visible focus where scoped rules removed borders.
4. Bring sub-24px targets — logs toggle, caret, import button, skip buttons, dialog close buttons — to at least 24 by 24 CSS pixels by measured rendered size.
5. Pair colour-only state with text or icons everywhere it appears: selected rows, terminal status labels, revision-diff categories (already symbol-plus-heading; keep), and the danger clear-history item.
6. Gate hover styles behind `(hover: hover)`, neutralise the modal fade/scale animation, button press transform, and progress-fill transition under `prefers-reduced-motion` while keeping percentage and count text perceivable, and add narrow-width rules so dialogs fit a 320px viewport, revision selectors and diff grids stack, select rows and diff entries wrap long names with `min-width: 0` flex children, the split button and menu shrink within the container, and scrollers get `overscroll-behavior: contain`.

**Patterns to follow:** Main's existing scoped, `!important`-heavy selectors in `src/content/styles/content.css`; the local unit's measurement method (not its palette) in `origin/local-nextended:content/styles.css`.

**Execution note:** Measurement before values. Declared hex previews likely failures — white on the orange primary is the prime suspect — but rendered host-supplied pairs are the only evidence that counts, and several component colours resolve from host CSS today.

**Test scenarios:**

- Test expectation: none -- pure style values; behavioural attributes introduced here are covered by U1, U2, and U5 scenarios. The manual measurement list below is the verification for this unit.

**Verification:** The recorded pair table passes WCAG 2.2 AA per category after changes; AE4 passes at 320px, 200% zoom, reduced motion, and a hover-incapable pointer; focus is visible at every keyboard stop in the loaded extension.

### U7. Integration verification and superseded-code removal

**Goal:** The ported workspace is proven as one whole on main, and nothing from the replaced paths remains.

**Requirements:** All R1–R19; Success Criteria

**Dependencies:** U1–U6.

**Files:** `src/content/modules/collections/collectionEngine.ts`, `src/content/modules/collections/components/selectModsModal.ts`, `src/content/modules/collections/components/updateRevisionModal.ts`, `src/content/modules/collections/components/progressBar.ts`, `src/content/modules/collections/components/collectionToolbar.ts`, `src/content/index.ts`, `tests/unit/collectionEngine.test.ts`, `tests/unit/collectionToolbar.test.ts`, `tests/unit/dialogHost.test.ts`, `tests/unit/decisionDialogs.test.ts`, `tests/unit/progressBar.test.ts`, `tests/unit/selectModsModal.test.ts`, `tests/unit/updateRevisionModal.test.ts`, `tests/unit/batchState.test.ts`

**Approach:**

1. Remove the superseded paths: the unconditional Finished status and four-second auto-hide, the failed-count-only finish log as the terminal surface, direct `status` field reads in the engine, skip handlers that force-resume, the inline cooldown and pacing loops, DOM-query selection getters, visible-only import application, the revision modal's fetch-failure fallback to current mods, the per-open backdrop listener, and the toolbar's never-removed document listener.
2. Sweep the remaining surfaces for R19: engine init fetch failure gets a named error with a Retry that re-runs init, and empty initial states say what happened and the next step.
3. Run the full verification ladder in the Verification Contract, then the manual walks, and fix only regressions the port introduced; pre-existing failures on the base branch are reported, not absorbed.

**Patterns to follow:** Main's `AGENTS.md` build and test guidance on the target base; existing suite conventions in `tests/unit/` (seed storage in `beforeEach`, black-box DOM assertions, static-class spies).

**Test scenarios:**

- Covers AE6. Change route mid-dialog, mid-batch, and mid-wait in the loaded extension, and confirm no orphaned modal, listener, or timer survives on the next page and no history was written by teardown.
- Keyboard-only end-to-end walk: choose by range selection, cancel a review and return to the intact selection, resume a partial tier, pause through a wait, skip the named wait, take a failure exception, and finish with a named summary.
- Reduced-motion and narrow walks from AE4, plus the contrast pair table review from U6.
- Regression walk on untouched contracts: Browser Download default delivery, one Vortex hand-off with watchdog arming, Safe Floor pacing above the floor, and selection export/import round-trip in the v1 format.

**Verification:** The Verification Contract's automated commands pass, the manual walks pass, and a diff review finds no abandoned-attempt code from the replaced paths.

---

## Verification Contract

Run from the main-based port branch. Main has no lint or format script; do not invent one.

| Check | Command or walk | Proves |
|---|---|---|
| Automated suites | `npm test` | All existing suites (including `rateLimiter`, `singleDownloader`, `selectModsModal`, `revisionDiffer`, `conflictDetector`) plus the new suites pass |
| Type check | `npx tsc --noEmit` | Strict TypeScript clean; `npm test` alone does not typecheck |
| Build | `npm run build` | `build.js` produces `dist/` with the updated content bundle and copied `content.css` |
| Loaded extension | Load unpacked `dist/` on a Nexus collection page and run AE1–AE6 walks | Focus visibility, rendered contrast pairs, narrow/reduced-motion behaviour, route teardown |

Per-unit verification is the scenario list in each unit. The manual walks are authoritative for browser-only behaviour (focus rings, inert trapping, hover latching, rendered contrast); happy-dom tests assert structure, state, promises, and storage, since happy-dom has no layout and its `inert` behaviour is unverified.

---

## Definition of Done

- R1–R19 each verified by its unit's scenarios, with AE1–AE6 passing.
- Zero blockers of the kinds named in Success Criteria remain in the collection workspace.
- The diff touches only the files named in U1–U7 plus this plan. Popup, options, manifest, background, `SingleDownloader` and `RateLimiter` public behaviour, storage shapes, and the selection-export format are unchanged, and the collection container's id and class list are preserved verbatim.
- No abandoned-attempt code remains: the superseded counters, loops, handlers, and styles listed in U7 are removed, not left behind.
- Leaving and re-entering a collection page mid-batch, mid-dialog, and mid-wait leaves no orphaned listeners, timers, dialogs, or focus.

---

## Deferred / Open Questions

These entries are review items for the author and do not block implementation.

### From planning research

- **Focus predicate in zero-layout environments** — U1. The local rect-based filter silently empties the focusable list under happy-dom. The implementer must verify a predicate that works in both environments rather than copying the local filter; the manual keyboard walk remains the authority.
- **Resolver classification depth** — KTD4. Only the Cloudflare challenge can be identified as a critical blocker without touching the resolver. If Nexus starts returning identifiable login or suspension responses in the resolver's raw text, extending the classification belongs in follow-up work, not this port.
