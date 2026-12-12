---
title: Collection Workspace Usability - Plan
type: feat
date: 2026-12-12
topic: collection-workspace-uiux
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
deepened: 2026-12-12
---

# Collection Workspace Usability - Plan

## Goal Capsule

- Objective: A Nexus collection user can choose mods, review a batch, start it, monitor and control it, and recover or finish it without a pointer-only step, an unnamed control, or an all-or-nothing recovery choice. This plan covers only the Collection workspace.
- Means: Repair the existing panel and dialogs, add a pre-start review and a plain finished summary, and make running state quiet except for decisions that need the user (KTD1, KTD4).
- Product authority: Direction came from the user in this session. The extension popup and the on-page Instant Download and Archive Unlocker controls are surrounding context, not active scope.
- Execution profile: One pull request containing U1–U6. No split reason applies: no part must ship or deploy ahead of the rest.
- Stop conditions: Stop and return to planning if the loaded extension contradicts the research assumptions this plan rests on — the `registerModal` chokepoint, close-then-open dialog sequencing, or the counter and history behaviour in `downloadQueue` — or if a requirement turns out to need manifest, storage, or settings changes this scope excludes.
- Finishes: The implementer lands U1–U6 and completes the manual loaded-extension verification in the Verification Contract.
- Open blockers: None blocking planning.

---

## Product Contract

### Summary

This plan makes the existing collection workspace completable and readable by pointer and keyboard. The panel stays the spine, a review summary confirms scope before downloading, running state stays quiet unless a decision is needed, and a plain summary closes the batch.

### Problem Frame

The collection workspace has verified dead ends. Choosing mods needs a mouse. Pause and stop controls show only glyphs with no names. Resuming a partly downloaded tier bundles “skip downloaded” and “reset and re-download everything” into one OK/Cancel prompt. Keyboard focus has no visible indicator on collection controls, and essential state can sit only in a scrolling log.

No observed workaround or cost surfaced in dialogue. Repeat work, duplicate downloads, and abandoned batches are therefore assumed costs. The stated audience is all types of collection users, from first install to serial updates, so a fix that only serves mouse users or only serves experts does not meet the goal.

### Key Decisions

- **Own only the Collection workspace** (session-settled: user-directed — chosen over whole extension at once: keep one coherent work unit, with the popup and on-page controls deferred).
- **Mix: repaired panel as the spine, light guidance, quiet running** (session-settled: user-approved — chosen over a full staged wizard alone: guidance without hiding power features or slowing repeat batches). Governs R4, R5, R8, R10, R11.
- **Blockers before polish.** Repairs that unblock a class of users come before visual refinement. Governs R1, R3, R7, R14, R17.
- **Keep the current visual system.** The dark monochrome language stays. Exact values change only where measurement in planning shows a failure. Governs R16, R18.

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers the Collection workspace. The breakdown below is the current understanding, not a committed roadmap.

- Collection workspace — this plan.
  - Extension popup — Can proceed independently of this plan; Shares the settings store and visual language with it; Still to decide whether it gets its own brainstorm.
  - On-page Instant Download and Archive Unlocker controls — Can proceed independently of this plan; Shares status and toast language with it; Still to decide whether they get their own brainstorm.

### Actors

- A1. Collection user — installs or updates a Nexus collection, choosing tiers or specific mods and controlling the batch while it runs.
- A2. Nexus Mods collection page — the host surface the panel and dialogs render on.
- A3. Download destination — Mod Manager (Vortex or MO2) or Browser Direct, chosen for the batch.

### Requirements

**Choosing mods**

- R1. A user can select and deselect mods, including a contiguous range, by pointer and by keyboard. No selection step is pointer-only.
- R2. The modal shows each row’s selected state and the total selected count without relying on colour alone. Selection persists while searching, sorting, and filtering within the modal session.
- R3. Each modal moves focus inside when it opens, contains focus while open, returns focus to its trigger on close, and closes with Escape or a backdrop action without starting downloads or clearing saved history.

**Starting a batch**

- R4. Before downloads start, the user sees a plain review of scope, mod count, total size, and destination.
- R5. Each pre-start view has one primary start action. Secondary paths — tier-only downloads, selection, revision update, import and export, and history clearing — stay reachable and visually subordinate.
- R6. Start and resume choices name the action and its object or count in verb-first labels. No start or recovery decision is presented as OK/Cancel.

**Running a batch**

- R7. Batch state is available as text — status, percent, and completed/total count — and pause, resume, stop, skip-pause, and skip-to controls have visible text or accessible names stating their action.
- R8. Pacing pauses and cooldown waits show the wait and its remaining time outside the log console, with a skip action. Pausing the batch suspends the wait.
- R9. Essential status and failures are announced in a way a screen-reader user can perceive, without moving focus away from the control the user is operating.

**Recovering and finishing**

- R10. When some mods in a tier are already downloaded, the user chooses explicitly between skipping downloaded mods and starting over, with the count and consequence of each labelled.
- R11. A failed mod download becomes an explicit exception naming the mod, with continue-with-rest and stop-batch actions.
- R12. The finished summary identifies completed, skipped, and failed counts and names failed mods, then offers one clear next action.
- R13. Clearing saved progress is visually distinct from download actions and states that downloaded-history is forgotten before the user confirms.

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
  Panel[Collection panel] --> Review[Review summary]
  Panel --> Modal[Select mods dialog]
  Modal --> Review
  Review --> Run[Running batch status]
  Run --> Exceptions[Wait, failure, or resume choice]
  Exceptions --> Run
  Run --> Finish[Finished summary]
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
  - **Steps:** Resume and failure appear as explicit choices; the finished summary identifies completed, skipped, and failed mods.
  - **Covers R10, R11, R12, R13, R19.**

### Acceptance Examples

- AE1. Keyboard-only selection
  - **Covers R1, R14.**
  - **Given:** A1 uses only a keyboard.
  - **When:** A1 opens Select Mods and selects a contiguous range.
  - **Then:** Row states and the selected count update, focus stays visible throughout, and Download Selected is reachable without a pointer.
- AE2. Resume a partial tier
  - **Covers R6, R10.**
  - **Given:** Some mods in the chosen tier are already downloaded.
  - **When:** A1 starts that tier.
  - **Then:** Two labelled choices appear with counts and consequences: skip downloaded mods, or start over. Neither is labelled OK or Cancel.
- AE3. Failure and finish
  - **Covers R11, R12.**
  - **Given:** One mod fails while a batch is running.
  - **When:** The failure surfaces.
  - **Then:** The workspace names the mod and offers continue-with-rest and stop-batch. At finish, the summary identifies completed, skipped, and failed mods by name.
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

### Success Criteria

- A keyboard-only walkthrough completes choosing, reviewing, starting, pausing, resuming, and finishing, with a visible focus indicator and a named control at every stop (R1, R3, R7, R14).
- A post-change review of the collection workspace finds zero remaining blockers of the kinds named in R1, R7, R14, R15, R16, R17, and R19.
- Every rendered text and control contrast pair in the workspace is measured and passes its WCAG 2.2 AA category (R18).

### Scope Boundaries

**Deferred for later**

- Extension popup redesign.
- On-page Instant Download and Archive Unlocker control redesign.
- A full staged wizard beyond the review and finished summaries in R4 and R12.
- Exact layout, finish, and motion values, which planning settles — with a prototype there if a finish or motion decision becomes expensive to unravel.

**Outside this product’s identity**

- New download destinations, methods, or API changes. This plan improves the existing workspace only.
- A rebrand, new palette, or new typeface. The current visual system stays, per R18 measurement.
- Changes owned by the surrounding popup settings surface.

#### Deferred to Follow-Up Work

- Preview confirmation for Import Downloaded overwriting imported history. Considered and not built: the harm — the wrong folder chosen — is reversible by importing the correct folder again, and no evidence yet shows that recovery failing. Revisit if imports ever come from an ephemeral source.
- Abort plumbing for in-flight downloads, so pause and stop act immediately instead of after the current mod settles.
- A design-token system for the palette, and any automated test harness. This repo has neither today; verification stays manual until one exists.
- Focus, naming, and target-size repairs in the extension popup, which duplicate several gaps fixed here for the collection workspace.

### Dependencies / Assumptions

- The audience is all types of collection users, as stated by the user. No narrower segment is assumed.
- The user surfaced no observed workaround, cost, or smallest version in dialogue. Costs in the Problem Frame are assumptions, and “blockers first” is the inferred smallest version.
- The Nexus collection page surface, download destinations, and collection settings keep their current behaviour. Planning verifies the mount and destination paths before making implementation choices.
- Rendered contrast pairs are unmeasured so far. Planning measures them before setting any value.

### Outstanding Questions

Resolve Before Planning:

- None.

Deferred to Planning:

- None outstanding. The arrangement of the review summary, exception choices, and finished summary is set in U4; the keyboard range operation is set in U2; rendered contrast measurement is set in U6. No prototype is needed in planning: direction was settled by sketch during brainstorming, and finish and motion values follow the criteria in U6 rather than a new feel decision.

### Sources / Research

- `README.md:7` — the only product description of the Collection Downloader in the repo.
- `modules/collection-downloader.js` — panel, dialogs, progress, logs, and revision-diff behaviour.
- `content/styles.css` — collection panel, modal, progress, and log styles.
- `shared/defaults.js:59` — collection settings and defaults.
- Visual-direction sketch (machine-local, best effort): `C:\Users\zendevve\AppData\Local\Temp\opencode\ce-brainstorm-visual\collection-uiux-20261212-112003\screens\001-collection-direction.html` — the user selected “Mix” there. A missing sketch is not a blocker; these requirements govern any disagreement.
- WCAG 2.2 AA contrast and focus criteria, as applied through the better-accessibility and better-colors lenses during dialogue.

---

## Planning Contract

Product Contract changed: AE5 added — covers existing F2 and R7–R9 with no scope change. No original requirement, decision, or scope boundary changed.

### Key Technical Decisions

- KTD1. **Extend `registerModal` into the single dialog foundation.** (session-settled: user-approved — chosen over migrating both dialogs to native `<dialog>`: the existing chokepoint already owns lifecycle, cleanup, and destroy, and both dialog consumers live in one file.) The extension captures the trigger at open time and re-points menu-opened dialogs to the shell caret, moves focus in, contains it with an inert panel while open, and returns it on close. Every dialog promise never rejects: Escape, backdrop, route change, and destroy all resolve to a safe abort with saved history untouched. Escape closes an open menu before the dialog. Dialogs sequence close-then-open; nothing stacks. The native `<dialog>` alternative was concrete enough to judge without development, the established `registerModal` pattern settles it, and reversal stays inside one file, so this choice did not qualify for a bake-off. The accepted cost is hand-rolled trap, inert, and Escape ordering against host stacking and CSS, in exchange for keeping the existing lifecycle, cleanup, and destroy ownership and avoiding a migration of both consumers’ dismissal and promise semantics. Governs R3, R4, R10, R11, R13.
- KTD2. **Split batch counters and retain the last batch.** (session-settled: user-approved — chosen over deriving counts from `completedCount`: split buckets are the prerequisite for honest resume counts and finish summaries.) The queue records downloaded/handed-off, history-skipped, skip-to-skipped, failed, and halted buckets separately. Tier history clears automatically only when downloaded plus history-skipped accounts for every mod, with no failed, halted, or skip-to-skipped mods. The resume count is the intersection of saved history with the current tier list. “Start over” clears tier history only at the first successful hand-off, never upfront. Terminal kind — clean finish, finish with failures, stopped, or halted — and the last batch’s mods, buckets, failures, and remainder stay on the controller after the queue returns. Reconstructing that state from tier history was rejected because history cannot represent select/revision batches or halted and failed mods it excludes, so retention is in-memory only until the next batch or destroy. The stricter auto-clear deliberately departs from the legacy condition, under which skip-to jumps could clear history for never-downloaded mods; the accepted cost is that history persists and resume may reappear after incomplete batches. Governs R10, R12.
- KTD3. **Partition failures by reason.** (session-settled: user-approved — chosen over a dialog per failure: the first failure asks, then collecting keeps the run quiet, and critical reasons cannot safely continue.) `not-logged-in`, `suspended`, and `cloudflare` results halt the batch with no dialog; the halted mod leads the remainder and the finish summary names the cause and next step. Any other failure opens the exception dialog once; choosing continue collects later failures without reopening it. Browser fallback clicks and Mod Manager dispatches count as handed off, and summary wording says so instead of claiming confirmed downloads. Counting them handed off was chosen over failed or pending because neither path offers a confirmation signal to await; the tradeoff is that history may record a dispatch the manager later rejected, mitigated by wording rather than by withholding the history write. Governs R11, R12.
- KTD4. **Gate every start path at the top of `downloadQueue`.** (session-settled: user-approved — chosen over aborting to the idle panel when a select-path review is cancelled: the user’s selection work survives the review.) All four entry paths pass one review, then the resume choice when the intersection count is above zero. A re-entrancy guard refuses a second start while a batch runs or a decision is pending. Cancelling review on the select path reopens Select Mods with the selection intact; cancelling on other paths aborts to the idle panel. Gating at the queue top was chosen over review at each caller so the four entry paths cannot drift on review, resume, and re-entrancy behaviour. The cancel asymmetry is deliberate: manual per-mod selection is substantial user-built state worth restoring, while other paths hold only transient choices. Governing R-IDs: R4, R5, R6, R10.
- KTD5. **Make the native checkbox the selection source of truth.** Each row carries a native checkbox inside its label. Single toggles mutate in place with no re-render. Shift+click and Shift+Space apply the toggled state across the anchored range, then restore focus to the anchor row. Search, sort, and filter renders preserve `selectedIds` and restore focus to the same row position. A custom roving-tabindex grid widget was rejected because the native checkbox provides Space-toggle, checked state, and screen-reader semantics for free and matches the segmented native-radio precedent. The accepted tradeoff is one Tab stop per row plus custom Shift+Space range handling, in exchange for avoiding a bespoke widget’s focus and keyboard implementation and testing burden. Governs R1, R2.
- KTD6. **Announce transitions from a panel-local live region.** A persistent polite region carries wait start/end, stop, and finish; a persistent assertive region carries critical halt only. Per-mod progress and countdown ticks stay non-live. Toasts remain for non-essential confirmations and never carry essential status, because they auto-dismiss and can be disabled in settings. Governs R9, R19.
- KTD7. **Measure rendered contrast, then change only failing literals.** No token system is introduced. Measurement covers every rendered text and control pair in the workspace before any value changes, and only failing pairs change. Extracting tokens was rejected for this pass because the repo has no custom-property precedent and tokenizing would turn a failing-pair repair into a whole-stylesheet migration across the popup boundary. The accepted tradeoff is repeated literal edits and knowing divergence from the popup stylesheet until the deferred token follow-up. Governs R18.

### High-Level Technical Design

```mermaid
flowchart TB
  Panel[Collection panel controls] --> Gate[downloadQueue entry guard]
  Gate --> Review[Review dialog]
  Review -->|cancel, select path| Select[Select Mods dialog]
  Select --> Review
  Review -->|cancel, other paths| Idle[Idle panel]
  Review --> Resume[Resume choice dialog]
  Resume --> Loop[Per-mod loop]
  Select --> Gate
  Loop -->|pacing or cooldown wait| Wait[Progress-area wait display]
  Wait --> Loop
  Loop -->|non-critical failure, first| Exception[Failure exception dialog]
  Exception -->|continue collecting| Loop
  Loop -->|critical failure| Halt[Batch halted]
  Loop --> Finish[Finished summary from retained state]
  Exception -->|stop| Finish
  Halt --> Finish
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
  Waiting --> Downloading: wait ends or is skipped
  Downloading --> FinishedClean: queue completes
  Downloading --> FinishedWithFailures: queue completes with failures
  Downloading --> Stopped: stop action or safe abort
  Downloading --> Halted: critical failure reason
  Stopped --> Downloading: resume remaining
  Halted --> Downloading: resume remaining
  FinishedWithFailures --> Downloading: retry failed
  FinishedClean --> Idle: dismiss
  Stopped --> Idle: dismiss
  Halted --> Idle: dismiss
```

```mermaid
flowchart TB
  Open[Dialog opens, trigger captured] --> FocusIn[Focus moves in, panel inert]
  FocusIn --> Choice{User choice, Escape, backdrop, or destroy}
  Choice -->|explicit choice| Resolve[Resolve that choice]
  Choice -->|dismiss or destroy| ResolveAbort[Resolve safe abort]
  Resolve --> Close[Close, run cleanup]
  ResolveAbort --> Close
  Close --> Return[Focus returns to trigger or re-pointed caret]
```

### Sequencing

1. U1 first, because every later dialog inherits its contract.
2. U2 and U3 next, in either order. Selection focus behaviour and counter correctness are independent, and both feed U4.
3. U4 and U5 after U3, in either order. Decision dialogs and wait display both consume the split counters and terminal model.
4. U6 last, because focus, contrast, motion, and narrow-width styles land on final surfaces. Contrast measurement within U6 still happens before any value changes.

### System-Wide Impact

- Host-page interference: new styles stay inside `.nc-col-panel` and `.nc-modal-backdrop` subtrees and must win against Nexus host CSS without leaking out.
- Router reconciliation: panel mutations from logging, waiting, and summaries must stay reconcile-safe. New mutations must not trigger re-renders merely by existing.
- Shared toast chrome: enlarging the toast close target touches `content/styles.css` rules other modules’ toasts use. Toast logic in `core/logger.js` does not change.
- Settings and history shapes do not change. No manifest, storage, or popup file changes.

### Risks & Dependencies

- Focus can be stranded on hidden or removed nodes at three seams: menu-opened dialogs, range re-renders, and finish hiding the progress controls. U1, U2, and U4 each own one seam and name its focus target.
- The auto-clear condition in KTD2 guards saved history, the only persistent data this work touches. Its buckets must be verified per branch before U4 builds labels on them.
- Nexus host DOM and CSS change without notice. The stop conditions in the Goal Capsule cover contradictions found in the loaded extension.
- No automated tests exist. Verification is manual by necessity, and each unit’s scenarios are the regression net.

---

## Implementation Units

### U1. Dialog foundation and start guard

**Goal:** Every dialog in the workspace opens, traps, dismisses, and closes through one safe contract, and no second batch can start over a pending decision.

**Requirements:** Realizes R3 (F1 dialog step) and R14 for the control names in step 4; enables R4, R5, R6, R10, R11, R13 for U4

**Dependencies:** None.

**Files:** `modules/collection-downloader.js`, `content/styles.css`

**Approach:**

1. Extend `registerModal` per KTD1: capture the trigger, re-point menu-opened triggers to the shell caret, move focus to the first focusable element (least destructive action first for destructive confirmations), inert the panel while open, trap Tab and Shift+Tab inside, and return focus on close. Set `role="dialog"` and `aria-modal="true"` on the modal container with `aria-labelledby` pointing at its heading id; existing Select and revision headings gain ids in U2, and every U4 dialog follows the same pattern.
2. Give each dialog a never-rejecting result promise. Explicit choices resolve their value; Escape, backdrop, route change, and `destroy()` resolve the safe abort defined per dialog in U4.
3. Make Escape close an open menu before its dialog, in both the shell menu and the Select Mods Actions menu, and sync `aria-expanded` on both menu buttons.
4. Add descriptive accessible names to the shell caret, import-info button, and both modal close buttons, following the toast close precedent in `core/logger.js`.
5. Add the `downloadQueue` re-entrancy guard per KTD4. While a decision is pending or a batch is running or paused, further start requests change nothing and surface the existing panel status text.

**Patterns to follow:** `registerModal` lifecycle and `openModals` cleanup in `modules/collection-downloader.js`; toast close naming in `core/logger.js`; the shell split-button menu’s toggle and outside-click idiom in the collection module (the exemplar to copy — the modal Actions menu is the divergent one this unit repairs).

**Execution note:** Characterize current dialog open, Escape, backdrop, and destroy behaviour in the loaded extension before changing `registerModal`. No automated tests exist to catch a lifecycle regression.

**Test scenarios (manual — loaded extension, no test file; see Verification Contract):**

- Open Select Mods from the shell menu by keyboard, press Escape, and confirm focus lands on the caret button, not the hidden menu item.
- Open a dialog, Tab through every stop, and confirm focus never reaches the panel behind it; Shift+Tab wraps the same way.
- Open the Actions menu inside Select Mods, press Escape, and confirm only the menu closes; press Escape again and confirm the dialog closes.
- Destroy the panel while a dialog promise is pending, and confirm the queue settles to idle instead of hanging.
- Request a second start while a dialog is pending, and confirm counters, flags, and history are unchanged.

**Verification:** All scenarios pass in the loaded extension by keyboard only. No dialog can hang, reject unhandled, or strand focus on `body`.

### U2. Selection and revision modal operability

**Goal:** Choosing mods and reading a revision diff work completely by keyboard, with visible state and named empty outcomes.

**Requirements:** R1, R2 (F1), R19 (F3 empty/error surfaces), R14 for search and sort control names, R15 for selection state

**Dependencies:** U1.

**Files:** `modules/collection-downloader.js`, `content/styles.css`

**Approach:**

1. Rebuild Select Mods rows per KTD5: a native checkbox inside each row’s label becomes the single toggle path, and the row click handler delegates to it so no double-toggle is possible. Selected styling derives from `:has(input:checked)` on the row, and the JS-toggled selected class is deleted so checkbox and row cannot desync.
2. Range selection takes the anchor action’s toggled state, for Shift+click and Shift+Space alike, mutating rows in place. Before any rebuild, record the active element; restore focus only when a row checkbox held it, to the same mod’s row in the new view or the nearest remaining row when that row was filtered out. Rebuilds from typing in search or changing sort never move focus out of those controls.
3. Show selected state with the checkbox itself plus the existing row styling, keep the count pill as the single count writer, and label bulk actions “Select all shown” style wording while a search or filter is active.
4. Add labelled controls for search and sort using the existing wrapping-label pattern, and an empty-results message with a clear-search action when no row matches.
5. In the revision diff modal, guard `computeDiff` with a latest-request token, name the same-revision and no-differences outcomes in text, and add Retry to load and fetch failures following the manifest-load error pattern.

**Patterns to follow:** Segmented native radios and checked-state styling for row checkboxes; wrapping `<label class="nc-field">` for search and sort; manifest-load error box with Retry for revision failures.

**Test scenarios (manual — loaded extension, no test file; see Verification Contract):**

- Covers AE1. Select a range by keyboard only, including Shift+Space, change search text, and confirm selection, count, and focus position survive the re-render.
- Type a multi-character search term character by character, and confirm focus stays in the search box and every character lands.
- Filter to a subset, run Select All, and confirm the label and count both make the filtered scope obvious.
- Search for text with no matches, and confirm an inline empty message with a clear action appears instead of a blank list.
- Change both revision selectors quickly with a slow fetch in flight, and confirm only the latest result enables Download.
- Load the revision modal with a failing fetch, and confirm a named error with Retry appears.

**Verification:** AE1’s selection half passes keyboard-only; AE1 fully closes after U6. No selection step requires a pointer, and no async outcome renders as silence.

### U3. Batch state core: counters, terminal states, retention

**Goal:** The queue records exactly what happened to every mod, so resume counts, history clearing, and summaries report the truth.

**Requirements:** R10, R12 (F3; enables AE2 and AE3 presentation in U4)

**Dependencies:** U1.

**Files:** `modules/collection-downloader.js`

**Approach:**

1. Split completion accounting per KTD2 into downloaded/handed-off, history-skipped, skip-to-skipped, failed, and halted buckets, incremented at the existing branch points in the loop.
2. Re-derive the automatic history-clear condition from the new buckets per KTD2, and keep tier-history writes for handed-off mods unchanged.
3. Compute the resume count as the intersection of saved tier history with the current tier list. A zero intersection proceeds without a resume dialog.
4. Implement start-over as a pending flag that clears tier history immediately before the first successful hand-off appends to it.
5. Record terminal kind (clean, with-failures, stopped, halted) and retain the last batch’s mods, tier, buckets, failures, halted mod and reason, original index offset, and remainder on the controller after return. Remainder order is defined here for U4: stopped batches resume with failed mods first, then not-attempted mods; halted batches resume with the halted mod first, then failed mods, then not-attempted mods. With-failures batches retry the failed bucket only.
6. Name each terminal kind’s next action and focus target for U4 to consume: clean finish to the primary Download button, with-failures to Retry failed, stopped or halted to Resume remaining.

**Patterns to follow:** Existing history read and write shape in `downloadQueue`; existing per-mod branch structure, with counters changed in place rather than a loop rewrite.

**Execution note:** Verify bucket counts against the log on a small collection before U4 builds any label on them. A miscount here corrupts saved history, not just display.

**Test scenarios (manual — loaded extension, no test file; see Verification Contract):**

- Run a tier batch with some mods already in history, and confirm history-skipped increments only for intersection members.
- Skip-to past several mods, finish the batch, and confirm history is not cleared and the remainder is reported as not downloaded.
- Start over after a confirmed choice and halt before any hand-off, and confirm prior tier history is still intact.
- Stop a select-path batch mid-way after a failure, and confirm the retained remainder orders failed mods first, then not-attempted mods.
- Complete a tier fully by downloads plus history skips, and confirm automatic history clearing still fires.

**Verification:** Counts reconcile with the log line for every mod branch. No history clear happens for a tier with failed, halted, or skip-to-skipped mods.

### U4. Review, resume, failure decisions, and finish

**Goal:** Every start passes one review, resume and failure choices are explicit and safe, and every ending lands on a truthful summary with one clear next action.

**Requirements:** R4, R5, R6, R10, R11, R12, R13 (F1 and F3)

**Dependencies:** U1, U2, U3.

**Files:** `modules/collection-downloader.js`, `content/styles.css`

**Approach:**

1. At the top of `downloadQueue`, after the empty guard and before progress shows, open the review dialog per KTD4 with scope, count, total size, and destination. Thread an explicit source (all, mandatory, optional, select, revision, resume-remaining, retry-failed) from every call site; select calls also pass their selected-ids set, used only for the cancel reopen in step 2. When progress first shows, move focus to the Pause/Resume button so keyboard focus never lands on the hidden Download trigger or `body`. Sum the `downloadQueue` mods argument — not the full collection total shown in the header — with the existing size formatting, and take destination from the queue’s existing method derivation. Empty batches show inline panel status text and open no dialog.
2. Cancel behaviour per KTD4: select-path cancels reopen Select Mods with its selection passed back in; all other cancels abort to the idle panel with focus on the Download button.
3. For tier paths with a positive intersection count, open the resume dialog with both choices labelled with count and consequence per R6 and R10. Dismissal aborts with history untouched.
4. In the loop, apply KTD3: critical reasons halt with no dialog; the first non-critical failure opens the exception dialog naming the escaped mod name, offering continue-collecting and stop-batch; dismissal stops safely. Later failures collect silently while collect-only stands.
5. At the finish seam, render the R12 summary in-panel from retained state: completed/handed-off wording per destination, history-skipped, skip-to-skipped, failed names, halted mod with cause and next step, and remaining count. The primary next action follows KTD2’s per-terminal mapping, and focus lands on it. The summary renders in place of the progress area with a subordinate Dismiss button after the primary action; dismissing clears the summary and returns focus to the Download button, and starting any new batch clears it as progress shows. Resume remaining and Retry failed bypass the review and resume dialogs — the summary already presented their scope — and re-enter the loop directly under the KTD4 guard with their retained subsets, prior bucket counts, original tier or null scope, and index offset, using the panel’s current destination setting. The automatic history clear then evaluates against the full original tier and retained buckets, never the partial call alone.
6. Route Clear Saved Progress through a confirmation dialog naming the forgotten-history consequence, using the existing danger styling, before the existing delete runs.

**Patterns to follow:** Close-then-open sequencing from the Select Mods start path; `.nc-modal` markup and footer button classes; `NC.DOM.escapeHtml` discipline for every mod name rendered into markup.

**Test scenarios (manual — loaded extension, no test file; see Verification Contract):**

- Covers AE2. Start a partly downloaded tier and confirm both resume choices carry counts, neither is labelled OK or Cancel, and dismissal leaves history untouched.
- Covers AE3. Fail one mod mid-batch, confirm the exception names it and offers continue and stop; continue, fail another, and confirm no second dialog opens; confirm the summary names both failures.
- Trigger a critical reason, and confirm the batch halts with no dialog, the summary names the cause and next step, and the halted mod leads Resume remaining.
- Cancel review from the select path, and confirm Select Mods reopens with the same selection and count. Cancel review from the revision path, and confirm the batch aborts to the idle panel instead.
- Confirm review and any resume choice by keyboard, and confirm visible focus lands on the Pause/Resume button as progress shows.
- Resume a stopped batch whose remainder excludes skip-to-skipped mods, complete it, and confirm tier history is not cleared.
- Start a batch, stop it mid-way, and confirm the summary offers Resume remaining and focus lands on it.
- Open Clear Saved Progress, dismiss the confirmation, and confirm history is unchanged; confirm it, and confirm the tier history is gone.

**Verification:** AE2 and AE3 pass. No ending relabels a stopped or halted batch as finished, and no dismissal path deletes history.

### U5. Waits, controls, and announcements while running

**Goal:** Running state is readable outside the log, waits behave under pause and skip, and assistive technology hears transitions once.

**Requirements:** R7, R8, R9 (F2), R19 for essential status outside the log (F3)

**Dependencies:** U3.

**Files:** `modules/collection-downloader.js`, `content/styles.css`

**Approach:**

1. Fix `waitWithControls` pause accounting first: accumulate remaining time across pauses so resume preserves the wait. All other wait display builds on the fixed accounting.
2. Model the two sequential waits explicitly, cooldown and pacing, each with its own label, remaining time in the progress toolbar, and a skip control naming the active wait. Skip affects only the current wait, and the control is inactive outside any wait so no stale flag arms the next wait. Combined states follow one rule: skipping a wait or jumping with Skip To never changes pause state (the existing auto-resume-on-skip handlers are removed); stopping during a wait ends the wait and stops to the summary; and Skip To applied while paused records the jump, stays paused, and applies it on resume.
3. State in the status text that pause and stop requested during a download take effect after the current mod settles. No abort plumbing is added.
4. Name the pause/resume and stop controls with visible text or accessible names synced in `setQueueStatus`, including pressed state where the control toggles.
5. Add a scoped visually-hidden utility class (never `display:none`, which would silence the regions) and the panel-local live regions per KTD6, then announce only transitions: wait start and end, stop, critical halt, and finish. Per-mod progress and countdown ticks stay non-live.
6. Label the Skip-To index input with an accessible name (“Skip to mod number”). Invalid entries keep the existing bounds-checked behaviour: nothing is skipped and no new validation surface is added.

**Patterns to follow:** The one-row countdown update idiom inside `waitWithControls`, moved to a persistent progress-area element; `setQueueStatus` as the single status writer; `syncConfigToUI`’s active-element guard for re-renders.

**Test scenarios (manual — loaded extension, no test file; see Verification Contract):**

- Covers AE5. Start a cooldown, pause the batch for longer than the cooldown, resume, and confirm the remaining wait is preserved, not collapsed.
- Press Skip Pause with no wait active, start the next mod, and confirm its wait still runs in full.
- During cooldown, confirm the skip control names the cooldown; skip it, and confirm the pacing wait still runs.
- Pause during a download, and confirm status says it takes effect after the current mod, then applies.
- With a screen reader or the accessibility tree, confirm wait start, halt, and finish announce once each, and no per-mod or per-tick announcements occur.
- Tab to the Skip-To input in the progress toolbar, and confirm it announces the name “Skip to mod number”; enter an out-of-range index and confirm nothing is skipped.

**Verification:** R8’s suspend-under-pause behaviour holds by measurement against the clock. Announcements occur only on transitions.

### U6. Focus, contrast, motion, and narrow-width styles

**Goal:** The finished surfaces stay visible, legible, and reachable at narrow widths, under zoom, and under reduced motion.

**Requirements:** R14, R15, R16, R17, R18, R19 (F2 via R15, R17, R18; F3 via the R19 sweep; cross-cutting via R14 and R16; final portion of AE1)

**Dependencies:** U1, U2, U4, U5.

**Files:** `content/styles.css`, `modules/collection-downloader.js`

**Approach:**

1. Measure every rendered text and control contrast pair in the workspace per KTD7, including pairs over the progress fill and backdrop blur. Change only failing literals, recording each changed pair and its measured result in the commit description.
2. Add a scoped `:focus-visible` block for buttons, menu items, segmented options, rows, and toggles, preferring the browser ring with offset, or a verified 2px literal value scoped to the workspace where a custom ring is required. Restore visible focus for inputs alongside their border change.
3. Bring sub-24px targets to at least 24 by 24 CSS pixels: logs toggle, in-log Copy button, and the shared toast close rule.
4. Pair colour-only state with text or icons: selected rows, and any status tinting added by earlier units.
5. First media queries in the stylesheet: wrap hover styles in `(hover: hover)`, neutralise non-essential animation and transition under `prefers-reduced-motion` while keeping the spinner’s adjacent text, and add narrow-width rules so modal table and diff grids stack or wrap with `min-width: 0` and full names reachable, the split button shrinks, and dialog padding fits a 320px viewport.
6. Add `overscroll-behavior: contain` to modal, table, and log scrollers. The visually-hidden utility arrives with U5, its first consumer.
7. Sweep load, empty, and error surfaces for R19 text and next steps, including the empty-queue status from U4.

**Patterns to follow:** Existing `.nc-` scoping and BEM-ish naming; modifier classes for state; no new stylesheet and no popup changes.

**Execution note:** Measurement before any value change. Research previewed likely failures in the dim greys from declared hex; rendered pairs on the host page are the evidence that counts.

**Test scenarios (manual — loaded extension, no test file; see Verification Contract):**

- Covers AE4. At 320px width and at 200% zoom, tab through panel and both modals and confirm no essential control is clipped or unreachable, and long names are fully reachable.
- With reduced motion preferred, confirm no slide, scale, or blur motion runs, the spinner degrades to its text, and all state remains perceivable.
- With a hover-incapable pointer, tap a button and confirm no hover style latches as a stuck selected state.
- Measure and list every rendered contrast pair, and confirm each passes its WCAG 2.2 AA category after changes.
- Scroll each dialog and log region to its end, and confirm the page behind does not scroll.

**Verification:** AE4 passes. Every measured pair passes R18, and focus is visible at every keyboard stop in the workspace.

---

## Verification Contract

This repo has no automated tests, lint, build, or CI commands. Nothing in `manifest.json` or elsewhere defines a test entry point, and this plan adds none. Verification is manual, in the loaded unpacked extension on a Nexus collection page, plus contrast measurement of rendered pairs. Research previewed candidate failing pairs from declared hex values; rendered measurement on the host page is the R18 evidence.

Per-unit verification is the scenario list in each unit. Global verification additionally requires the Success Criteria walks: a keyboard-only pass from choosing to finishing, a reduced-motion and narrow-width pass, and a destroy-mid-dialog pass confirming no hang and no leaked listeners on route change.

---

## Definition of Done

- R1–R19 each verified by its unit’s scenarios, with AE1–AE5 passing.
- Zero blockers of the kinds named in Success Criteria remain in the collection workspace.
- The diff touches only `modules/collection-downloader.js` and `content/styles.css`, plus this plan. Popup, manifest, storage, settings, and history shapes are unchanged.
- No abandoned-attempt code remains: superseded handlers, counters, and styles from the old paths are removed, not left behind.
- Leaving and re-entering a collection page mid-batch, mid-dialog, and mid-wait leaves no orphaned listeners, timers, or focus.

---

## Deferred / Open Questions

These entries are review items left for the author and do not block implementation.

### From 2026-12-12 review

- **Failure rule wording hides when no dialog appears** — Product Contract R11 — Failed mod exception; Planning Contract KTD3 — Partition failures by reason (P2, coherence, confidence 75)

  A reader following the failed-mod rule literally expects a continue/stop dialog for every failure, including login, suspension, and verification blocks that halt with no dialog and later failures collected silently after choosing continue. The failure-and-finish example needs the same partition and its finish sentence aligned to counts plus failed names.

  Change: State the partition where the universal failure wording sits now, so the first ordinary failure asks, critical blocks halt to a named-cause summary, and later failures are collected and named at finish.
