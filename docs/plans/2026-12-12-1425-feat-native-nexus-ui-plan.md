---
title: Native Nexus UI - Plan
type: feat
date: 2026-12-12
topic: native-nexus-ui
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Native Nexus UI - Plan

## Goal Capsule

- Objective: A Nexus Mods user encountering any nextended surface — in-page panel and buttons, popup, or settings — experiences one coherent extension that belongs on the page, completes every task by pointer and keyboard, and is never mistaken for Nexus's own controls.
- Means: Camouflage inside Nexus pages on a shared measured token foundation, with the same language carried into extension pages (Key Decisions).
- Product authority: Direction came from the user in this session: whole-extension scope, Nexus-camouflage direction chosen over a harmonized sibling or mixed treatment, smallest-slice judgment left to the agent.
- Stop conditions: Stop and return to planning only when the U1 inventory completes with no stable host token inheritable for any in-page surface, leaving only a static lookalike with an unaccepted maintenance cost; an isolated unstable or unmeasurable token records a static fallback and work continues under R2.
- Finishes: `ce-plan` enriches this file with sequencing and implementation units; manual loaded-extension verification gates the next release.
- Open blockers: None blocking planning.

---

## Product Contract

### Summary

Restyle every extension surface — collection workspace, in-page controls, popup, and settings — into one native-feeling design language measured from Nexus's own rendered UI, carried by a single token foundation both stylesheets share.

### Problem Frame

The extension currently presents as a separate product sitting on Nexus pages. Its workspace styles are a scoped literal system that diverges from the popup stylesheet, its popup branding still says NexusCore at v1.0.0 against a nextended 1.1.0 manifest, and popup inputs remove their focus outline with no replacement anywhere in that stylesheet. A token vocabulary resembling Nexus's exists only as undefined markup utilities in the archived TypeScript tree; on the JS mainline nothing defines it.

No user complaint, workaround, or other observable cost surfaced in dialogue when asked directly, so the cost case here is assumed rather than evidenced: surfaces that look foreign erode trust, harm learnability for first-time users, and force relearning between the popup and the page. That assumption is recorded, not presented as observed evidence.

### Key Decisions

- **JS lineage is the mainline** (session-settled: user-directed — chosen over keeping the TypeScript lineage primary: the user directed local-nextended become the new main with both histories retained). Governs R19.
- **Camouflage, not harmonization** — inside Nexus pages the extension adopts Nexus's own visual language so it reads as built-in; the harmonized-sibling and mixed directions were shown and not chosen. Governs R2, R3.
- **Hybrid token mechanism** — a static measured token foundation first, with runtime inheritance from host tokens only inside Nexus pages where stable tokens exist. Governs R1, R2.
- **Whole extension, one contract** — collection workspace, in-page controls, popup, and settings share the language; the token foundation plus in-page camouflage is the first slice, popup/settings reskin follows within the same plan. Governs R1–R18.
- **Behaviour freeze** — no functionality, settings, destination, or storage changes ride along; this is visual language, interaction polish, and copy only. Governs R19.

```mermaid
flowchart TB
  Tokens[Shared token foundation<br/>measured from Nexus rendered UI] --> Panel[Collection panel and dialogs<br/>in-page]
  Tokens --> InPage[In-page download controls<br/>in-page]
  Tokens --> Popup[Popup and settings<br/>extension pages]
  Host[Nexus host tokens at runtime] -. inherit where stable .-> Panel
  Host -. inherit where stable .-> InPage
```

### Actors

- A1. Extension user — installs or updates collections and downloads single files, by pointer and by keyboard, from first install to serial updates.
- A2. Nexus Mods host page — the surface in-page extension UI renders on, and the visual authority for camouflage.
- A3. Browser extension pages — popup and settings surfaces the browser owns the chrome around.

### Requirements

**Native visual language**

- R1. One token foundation governs surfaces, accent, text, borders, radii, spacing, and type across both the in-page styles and the popup styles, with no per-surface literal divergence.
- R2. In-page surfaces present with Nexus-native surfaces, accent, type, and spacing measured from the rendered host, inheriting host tokens at runtime where they prove stable and falling back to the measured static tokens elsewhere.
- R3. Extension pages use the same token language as in-page surfaces, reading as the extension's own chrome that is visually coherent with it rather than a second design system.
- R4. Exactly one filled primary action per view carries the accent; peer actions stay neutral, and the destructive hue appears only on destructive actions.
- R5. Elevation is carried by layered shadows and structure by borders kept on dividers, inputs, and selected states, so depth and division never depend on decoration alone.

**Typography and copy**

- R6. One type system applies everywhere: a small named scale with paired size, weight, and line-height, headings descending with level, weights of 400 or heavier below 18px, and tabular numbers for counters, timers, sizes, and other changing values.
- R7. Long names wrap, or truncate only with a keyboard-reachable way to the full value, and long-form text keeps a capped measure with room for translated growth.
- R8. One voice and vocabulary run through every surface: verb-first button labels, errors that name the failure and the next step beside where it broke, empty states that orient and point forward, and one capitalization policy per element type.
- R9. User-visible branding and version copy name nextended at its current version consistently in the popup, the panel header, and status text, with no legacy product name remaining.

**Interaction and accessibility**

- R10. Every flow completes keyboard-only, with native elements preferred over rebuilt widgets, dialogs that trap and return focus, and Escape closing the topmost layer first.
- R11. Every focusable control shows a visible focus indicator meeting 3:1 against adjacent colours, including popup inputs, and focus never lands fully hidden behind sticky chrome.
- R12. Every control announces a name, role, and state; icon-only controls are named by their action, toggles expose pressed state, and essential status announces from live regions that are never inside a hidden subtree.
- R13. Hit areas meet the 24 by 24 CSS-pixel AA baseline and grow toward touch-friendly sizes where density permits, with labels sharing their control's hit target.
- R14. Motion is restrained by frequency: high-frequency interactions are instant or a short opacity/background transition, menus and dialogs enter and exit at size-appropriate durations with shorter exits, and no state is carried by motion alone.
- R15. Text and controls survive 200% resize and 320px reflow without clipping or horizontal scrolling, with critical actions kept in normal flow or stable chrome.

**Layout**

- R16. Grouping is carried by space before lines, controls read as controls distinct from static content, content aligns to a small set of shared edges, and each view keeps one primary action with further secondary actions behind a menu.
- R17. Containers plan for growth: text boxes size by minimum height rather than fixed height, text-bearing flex children can shrink below content size, and fixed-size items do not squash.
- R18. Direction-dependent layout uses logical properties and DOM order matches visual order, so the same surfaces mirror correctly under right-to-left text.

**Preservation and verification**

- R19. Behaviour is frozen: download flows, destinations, settings keys, storage shapes, and configuration documents change not at all, and the do-no-harm commitment (zero visible change to Nexus UI unless a feature is invoked; unresolved clicks yield to native behaviour) still holds on every surface.
- R20. Every rendered text and control pair is measured where it actually renders — on the Nexus host for in-page surfaces, in the extension pages for popup and settings — and passes its WCAG 2.2 AA category, with the measured pairs recorded.
- R21. Manual loaded-extension verification is a release gate: keyboard-only and screen-reader walks, 320px and 200% zoom, reduced motion, hover-incapable pointer, and route-change teardown all pass with recorded results before the next release ships.

### Key Flows

- F1. Encounter and invoke on a Nexus page
  - **Trigger:** A1 opens a mod or collection page on A2.
  - **Actors:** A1, A2
  - **Steps:** Extension controls appear only where the feature is invoked, styled as native page furniture yet attributable to the extension; interacting with anything unresolved yields to Nexus's own behaviour.
  - **Covers R1, R2, R4, R19.**
- F2. Run a collection end to end
  - **Trigger:** A1 starts a collection batch from the panel.
  - **Actors:** A1, A2
  - **Steps:** Choosing, reviewing, starting, pausing, recovering, and finishing all read in the same native language and complete by keyboard alone, with status and waits perceivable as text.
  - **Covers R1, R2, R5, R6, R10, R12, R14.**
- F3. Configure from the extension pages
  - **Trigger:** A1 opens the popup or its settings.
  - **Actors:** A1, A3
  - **Steps:** Modules and settings read in the same language as the in-page surfaces, every field is labelled, focus is visible throughout, and save/reset outcomes announce in place.
  - **Covers R3, R8, R10, R11, R13.**

### Acceptance Examples

- AE1. Native panel, clear ownership
  - **Covers R1, R2, R19.**
  - **Given:** A1 opens a collection page.
  - **When:** The collection panel renders.
  - **Then:** It is visually indistinguishable in language from the surrounding Nexus UI, while its header still attributes it to nextended.
- AE2. Popup keyboard pass
  - **Covers R10, R11, R12.**
  - **Given:** A1 uses only a keyboard.
  - **When:** A1 opens the popup and tabs through modules and settings.
  - **Then:** Every control shows a visible focus indicator and announces its name and state, and a settings change can be made and confirmed without a pointer.
- AE3. Narrow, zoomed, reduced-motion use
  - **Covers R14, R15, R17.**
  - **Given:** A 320px-wide viewport or 200% zoom, with reduced motion preferred.
  - **When:** A1 uses the panel, dialogs, and popup.
  - **Then:** Essential controls remain reachable, long names remain fully reachable, and every state change is perceivable without motion.
- AE4. Ours versus Nexus's own
  - **Covers R2, R4, R19.**
  - **Given:** A1 is on a mod page with both Nexus download buttons and extension buttons visible.
  - **When:** A1 decides which button sends a download to the browser or mod manager.
  - **Then:** The extension's actions are identifiable as the extension's by label or placement, never mistaken for Nexus's own download flow.
- AE5. Settings task by screen reader
  - **Covers R8, R12.**
  - **Given:** A1 uses a screen reader.
  - **When:** A1 changes a setting in the popup and an error or save outcome occurs.
  - **Then:** The field, its requirement, and the outcome announce in place, and the error states the next step.

### Success Criteria

- A ranked cross-discipline review of the finished surfaces reports zero high-severity triggers (unnamed controls, invisible focus, pointer-only paths, unguarded motion, clipped content at narrow widths, failing contrast pairs, colour-only state, unconfirmed destructive actions, unreachable truncated values, unrecoverable errors).
- Every measured rendered pair passes its WCAG 2.2 AA category, and the pair table is recorded with the release.
- The manual verification walks in R21 pass with recorded results; no release ships on automated checks alone.

### Scope Boundaries

**Deferred for later**

- Store listing, documentation sites, and repository presentation pages.
- New functionality of any kind, including the in-flight abort plumbing deferred by the prior operability plan.
- Automated visual-regression or browser test harnesses; verification stays manual for this release.
- Any reskin of the archived TypeScript tree, which remains frozen reference history.

**Outside this product's identity**

- Restyling Nexus's own controls, pages, or account flows — camouflage applies only to surfaces this extension invokes and owns.
- Adopting a component library, new typeface, or framework migration as a vehicle for the restyle.
- Changing download destinations, settings keys, stored data, or configuration documents.

#### Deferred to Follow-Up Work

- A recurring re-measurement cadence for host tokens after Nexus restyles; planning sets the first inventory and the trigger for revisiting it.
- Mirror/RTL verification beyond logical-property discipline in code, until a right-to-left locale is actually supported.

### Dependencies / Assumptions

- No user evidence of UI pain has surfaced; the case for this work is assumed from known divergence (legacy branding, popup focus removal, split stylesheets), recorded in Problem Frame.
- Nexus rendered values can be measured in a loaded extension session during planning and verification; where the host exposes no stable token, the static measured fallback carries the requirement.
- The audience remains all collection user types, carried from the prior operability plan.
- The JS mainline tree has no automated test harness or build step, so verification is manual by necessity.

### Outstanding Questions

Resolve Before Planning:

- None.

Deferred to Planning:

- The exact inventory of Nexus host tokens and rendered values worth inheriting versus mirroring statically, and the sequencing that puts the token foundation and in-page camouflage first.
- How much popup settings restructuring is in bounds beyond reskinning, labelling, and focus repair.

### Sources / Research

- Grounding dossier from this brainstorm's scout (machine-local, best effort while it exists): `C:\Users\zendevve\AppData\Local\Temp\opencode\ce-brainstorm\uiux-native-20261212\grounding.md` — a missing dossier is not a blocker; these requirements govern any disagreement.
- Visual probe from this brainstorm (machine-local, best effort while it exists): `C:\Users\zendevve\AppData\Local\Temp\opencode\ce-brainstorm\uiux-native-20261212\screens\001-native-direction.html` — the user selected the camouflage direction from it.
- Prior operability plan and its deferred surfaces: `docs/plans/2026-12-12-1125-feat-collection-workspace-uiux-plan.md` on the mainline.
- Do-no-harm contract binding R19: `docs/adr/0002-do-no-harm-contract.md` in the archived TypeScript tree.
- Review lenses applied by user request during dialogue: better-ui, better-typography, better-colors, better-accessibility, better-layout, better-writing, better-motion, and better-interface.

---

## Planning Contract

Product Contract unchanged.

### Key Technical Decisions

- KTD1. **Scoped semantic token foundation in both stylesheets.** Tokens name roles (surface, accent, text, border, danger, focus ring, radii, spacing, type roles), defined under the existing `.nc-`/`[data-nc-ui]` scoping for extension-owned subtrees and the existing `[data-nc-injected]` roots for injected in-page buttons, and under the popup root on extension pages, never as host-page globals; injected buttons must not gain `data-nc-ui`, which the instant-download click interception excludes. This supersedes the prior workspace plan's no-token decision, which was scoped to the collection workspace alone; whole-extension scope changes that calculus because two literal systems are the divergence being removed. Governs R1, R3.
- KTD2. **Static token wiring first, measured promotion per surface, runtime inheritance where stable.** U1 measures Nexus rendered values (the inventory) while defining wired tokens from each surface's current literals with no rendered-pixel change; U2, U3, and U4 then promote the recorded measured values surface by surface, and in-page token definitions prefer host custom properties only where the U1 inventory proves them stable, via fallback-chained declarations. Chosen over pure runtime inheritance (couples every surface to host internals that can change silently) and over a purely static lookalike applied everywhere at once (drifts on every Nexus restyle and hides which surface caused a change). Governs R2.
- KTD3. **Attribution survives camouflage.** Panel header branding and in-page button labels keep the extension's actions identifiable as its own; Nexus's own controls are never restyled or shadowed. Governs R2, R4, R9, R19.
- KTD4. **Behaviour freeze is auditable, not aspirational.** Settings keys, element ids, storage shapes, destinations, and configuration documents do not change; copy edits change strings only, and popup settings restructuring is limited to grouping, labelling, and focus repair, with one recorded exemption: popup Reset and Clear History gain the two-step confirmation U4 specifies. Governs R19.
- KTD5. **Verification is measurement plus manual walks, recorded as a release gate.** No automated harness is introduced on this tree; rendered pairs are measured and tabulated, and the loaded-extension walks in R21 must pass with recorded results before release. Governs R20, R21.

### High-Level Technical Design

```mermaid
flowchart TB
  Measure[Measure Nexus rendered values<br/>in loaded extension] --> Tokens[Static semantic tokens<br/>both stylesheets]
  Tokens --> Panel[Collection panel and dialogs]
  Tokens --> InPage[In-page instant and archive controls]
  Tokens --> Popup[Popup and settings]
  Host[Stable host tokens<br/>where inventory proves them] -. preferred in-page .-> Panel
  Host -. preferred in-page .-> InPage
  Panel --> Verify[Measured pairs + manual walks<br/>release gate]
  InPage --> Verify
  Popup --> Verify
```

### Sequencing

1. U1 first; every later surface consumes the token foundation and the measurement inventory.
2. U2, U3, and U4 next, in any order after U1; each surface reskins independently against the same tokens.
3. U5 after U2–U4, because final copy lands on finished layouts.
4. U6 last; findings loop back into the owning surface unit's files before the release gate closes.

### System-Wide Impact

- Host-page interference: in-page token definitions stay inside the established `.nc-` and `[data-nc-ui]` subtrees so nothing leaks into Nexus's own styles, and no host element is restyled (R19).
- Do-no-harm contract: camouflage applies only to surfaces this extension invokes and owns; unresolved clicks still yield to native Nexus behaviour.
- Shared toast and banner chrome: restyling them in U3 changes every module's notifications at once, so their strings and live-region behaviour are rechecked in U5/U6.
- Manifest, storage, and settings shapes are untouched (KTD4); the only manifest-adjacent change is none — version already reads 1.1.0 on this tree.

### Risks & Dependencies

- Host token instability: Nexus may rename or remove custom properties/classes the inventory relies on; KTD2's static fallbacks bound the damage to a visual regression detectible in U6 walks.
- Camouflage overshoot: buttons that match Nexus's own too closely can mislead users about which download is ours; KTD3 attribution is the mitigation and AE4 is its acceptance test.
- No automated harness on this tree: every unit's verification is manual or grep-based, so skipped walks are the main way a regression ships — U6 makes the walks a gate, not an aspiration.
- Brand rename blast radius: legacy naming appears in status strings users may have memorized from screenshots and issues; the rename is intentional per R9 and lands in one sweep (U5) so it is reviewable as one change.

---

## Implementation Units

### U1. Token foundation and host measurement inventory

**Goal:** One measured semantic token system both stylesheets share, with rendered values preserved until surface units change them.

**Requirements:** R1, R6 (scale definition), R20 (measurement groundwork)

**Dependencies:** None.

**Files:** `content/styles.css`, `popup/popup.css`

**Approach:**

1. Inventory Nexus rendered values in a loaded-extension session before encoding any value: page and raised surfaces, accent fill and hover, primary and muted text, borders, radii, font family and sizes, spacing rhythm, and focus treatment on native Nexus buttons. Enumerate the pair inventory — every foreground/background pair and state, including injected-button states — and record each pair's baseline ratio in the U1 commit message while the before state still exists.
2. Define role-named tokens for colour, radius, spacing, and type scale (size/weight/line-height roles) scoped as in KTD1, initially holding each surface's current literal values so this unit changes no rendered pixels.
3. Rewire governed literals in both stylesheets to the tokens, keeping decorative literals (shadows with alpha, spinner geometry) outside the token set.
4. Add tabular-nums to counters, timers, sizes, and progress figures, which is a rendering-mechanics change with no layout breakage risk.
5. Exit rule: adopt host inheritance per token only where measured present and consistent across mod, archive, and collection pages; isolated unstable tokens take static fallbacks and work continues; the Goal Capsule stop condition triggers only when primary surface, accent, or text tokens are unstable or absent across those pages as a group.

**Patterns to follow:** Existing `.nc-` scoping rule at the top of `content/styles.css`; measured-pair method from the prior port's contrast work.

**Execution note:** Measure before encoding. The inventory is execution-time evidence gathered in the loaded extension; if a surface's Nexus values cannot be measured, record it as a static-fallback assumption for U6 rather than guessing.

**Test scenarios:** Test expectation: none -- pure token refactor preserving rendered values; correctness is established by U6's computed-style spot checks and walks.

**Verification:** Both stylesheets reference tokens for every governed role; sampled computed colours, radii, and type sizes match the pre-unit values; no token is defined on a host-page global selector. Token-parity check: every token definition extracted from both stylesheets has the same name in both copies with the same static/fallback value (host variable wrappers allowed only in-page).

### U2. Collection workspace camouflage

**Goal:** The in-page collection panel, its dialogs, progress, logs, and finish summary present in Nexus's visual language while every operability behaviour from the prior work keeps working unchanged.

**Requirements:** R2, R4, R5, R6, R7, R10, R12, R14, R15, R16, R17, R18 (F2)

**Dependencies:** U1.

**Files:** `content/styles.css`, `modules/collection-downloader.js`

**Approach:**

1. Apply the U1 tokens, preferring proven host tokens in-page per KTD2, to panel chrome, segmented destination control, split button, menu, progress, logs, summary, and all dialogs (select, revision, review, resume, failure, clear).
2. Apply the type scale roles to headings, meta, row names, and counts; keep text-bearing flex children shrinkable and long names wrapped with full values reachable.
3. Align motion to size-based durations with shorter exits, keeping the existing hover gating, reduced-motion neutralization, focus-visible block, and live regions outside any subtree that gets hidden.
4. Keep exactly one filled primary per view (the split-button main action in idle, the dialog primary in dialogs) with peers neutral.
5. Convert direction-dependent physical properties to logical properties in touched rules and keep DOM/visual order aligned, extending existing rules to token values without restructuring their selectors.

**Patterns to follow:** Existing workspace focus, hover-gating, reduced-motion, and narrow-width rules in `content/styles.css` — extend them to token values rather than replacing their structure.

**Test scenarios:**

- Covers AE1. Open a collection page in the loaded extension and confirm the panel's surfaces, accent, type, and radii match the surrounding Nexus UI while the header still attributes it to the extension.
- Covers AE3. At 320px width and 200% zoom with reduced motion, tab through panel and dialogs and confirm no essential control is clipped and long mod names remain fully reachable.
- Regression: run a keyboard-only batch through review, resume choice, a failure exception, pause/resume, and finish, and confirm focus behaviour, announcements, and bucket counts match the pre-unit behaviour.

**Verification:** F2 walk passes by keyboard alone; workspace rendered pairs are recorded for U6; no settings, storage, or flow behaviour changed in the diff.

### U3. In-page controls camouflage

**Goal:** Instant Download buttons, Archive Unlocker buttons, toasts, and the error banner read as native Nexus furniture while remaining identifiable as extension actions.

**Requirements:** R2, R4, R8, R12, R13, R14, R19 (F1)

**Dependencies:** U1.

**Files:** `modules/instant-download.js`, `modules/archive-unlocker.js`, `core/logger.js`, `content/styles.css`, `content/bootstrap.js`

**Approach:**

1. Restyle injected buttons and forced mod-manager buttons with the token foundation and host-button language proven in U1, preserving the existing click-yield rule for anything the extension cannot fully resolve.
2. Pair every button state (waiting, downloading, error) with its text label — colour never carries state alone — and keep error surfaces naming the recovery step beside the failure.
3. Restyle toasts and the standalone error banner to the same tokens, with close controls meeting the hit-area baseline and notifications that announce without stealing focus.
4. Govern injected buttons through the existing `[data-nc-injected]` roots per KTD1 (never by adding `data-nc-ui`, which the click interception excludes); instant-button state colours read token variables with measured literal fallbacks, and the shadow-DOM slow-download button is the sole documented literal exception, contrast-checked in U6 against Nexus button backgrounds.

**Patterns to follow:** Existing respect-native-button handling in the archive unlocker; toast live-region pattern in `core/logger.js`.

**Test scenarios:**

- Covers AE4. On a mod page with Nexus's own buttons visible, confirm the extension's buttons are identifiable as extension actions by label while matching the page's button language.
- Drive an instant download through waiting, downloading, and a forced error, and confirm each state is perceivable by text as well as colour, with the error naming its next step.
- Confirm an unresolved click on a native Nexus control still yields to Nexus behaviour unchanged.

**Verification:** F1 walk passes on mod and archive pages in the loaded extension; no click interception behaviour changed.

### U4. Popup and settings reskin with focus repair

**Goal:** The popup and its settings read in the same token language as the in-page surfaces, with visible focus and complete keyboard operation.

**Requirements:** R3, R6, R7, R8, R10, R11, R12, R13, R15, R16, R17, R18 (F3)

**Dependencies:** U1.

**Files:** `popup/popup.html`, `popup/popup.css`, `popup/popup.js`

**Approach:**

1. Apply the token foundation to topbar, cards, chips, switches, rows, and actions; group settings with space-first grouping and one primary action per view.
2. Remove the popup inputs' outline removal and add a scoped `:focus-visible` ring meeting R11, including on switches, chips, tabs, and number/text inputs.
3. Remove the `tablist` role from the popup tab navigation; keep the two buttons as mutually exclusive toggles with `aria-pressed` updated on switch and `aria-controls` pointing at their panels, activated by native Enter/Space with no arrow-key tab pattern.
4. Bound settings restructuring to grouping, labelling, and focus repair per KTD4 — same settings, same keys, same storage — converting direction-dependent physical properties to logical properties in touched rules.
5. Make Reset and Clear History two-step controls (the KTD4 exemption): first activation relabels the button to its confirm form and announces it through the save indicator, second activation performs the action, and Escape or activating another control disarms it.
6. Popup auto-save views carry no accent-filled primary: utility actions stay neutral and Reset keeps the danger hue as text/border only (planning interpretation of R4 for auto-save views).

**Patterns to follow:** Workspace `:focus-visible` block in `content/styles.css` as the ring precedent (values to tokens); existing wrapping-label pattern for chips and switches.

**Test scenarios:**

- Covers AE2. Tab through the popup modules and settings by keyboard only and confirm a visible focus indicator and a correct name and state at every stop.
- Covers AE5. Change a setting with a screen reader active and confirm the field, its requirement, and the save outcome announce in place.
- At 320px-equivalent popup width, confirm no control is clipped, long settings labels wrap without clipping controls, and the actions bar remains reachable.
- Click Reset once and confirm it only arms (relabelled confirm form, announced) with settings intact; press Escape and confirm it disarms; click Reset twice and confirm the reset then happens.

**Verification:** F3 walk passes keyboard-only; no settings key, id, or storage shape appears changed in the diff.

### U5. Copy, branding, and vocabulary sweep

**Goal:** Every user-visible string reads in one voice and current branding, with errors that state the fix and legacy names gone.

**Requirements:** R8, R9

**Dependencies:** U2, U3, U4.

**Files:** `popup/popup.html`, `popup/popup.js`, `modules/collection-downloader.js`, `modules/instant-download.js`, `modules/archive-unlocker.js`, `core/logger.js`, `core/resolver.js`, `shared/defaults.js`

**Approach:**

1. Sweep the string inventory from grounding: sentence-case button and label text (headings keep title case), verb-first actions, typographic punctuation in rendered copy, and no exclamation or apology in errors.
2. Replace legacy product naming with nextended in the popup brand, panel header, status text, and error prefixes; derive the version constant from the manifest at runtime (one derivation point in `shared/defaults.js`, with the current static version as its fallback) and source the popup footer from it, so stale static strings cannot diverge.
3. Rewrite error and empty-state strings to name the failure and the next step at the point of failure; build count-bearing strings as whole messages rather than fragments.
4. Rewrite the resolver's human-facing error strings at their source in `core/resolver.js`, keeping machine-readable codes such as `cloudflare-challenge` byte-identical.

**Patterns to follow:** Existing next-step error strings in the workspace dialogs as the voice precedent.

**Test scenarios:**

- Grep the tree for the legacy product name and for stale version strings in user-visible surfaces and confirm zero hits outside internal identifiers and comments.
- Trigger one error per surface (popup import, workspace fetch, instant failure) and confirm each names its next step beside the failure.
- Read every button label aloud against its action and confirm verb-first, sentence-case consistency.

**Verification:** String inventory re-read clean; AE5's error-copy half holds in the U6 walks.

### U6. Verification gate and release record

**Goal:** The finished surfaces pass measured and manual verification, with results recorded for the release.

**Requirements:** R20, R21, and the Success Criteria (integration across U1–U5)

**Dependencies:** U1, U2, U3, U4, U5.

**Files:** `content/styles.css`, `popup/popup.css`, `modules/collection-downloader.js`, `modules/instant-download.js`, `modules/archive-unlocker.js`, `popup/popup.html`, `popup/popup.js`, `core/logger.js` (fixes only, if walks or review require them)

**Approach:**

1. Measure every pair in the U1 inventory where it renders (host page for in-page surfaces, extension pages for popup/settings) and record the final ratios with the release notes against that inventory; fix failing pairs in the owning surface's files, landing token-level fixes in both stylesheet copies before the gate passes.
2. Run the manual walks: keyboard-only end-to-end collection flow, popup keyboard and screen-reader passes, 320px and 200% zoom, reduced motion, hover-incapable pointer, and route-change teardown, recording pass/fail per walk.
3. Run a ranked cross-discipline review (accessibility, layout, writing, typography, colours, polish, motion) and close every high-severity trigger in the owning unit's files before the gate passes.
4. Audit behaviour parity: settings keys, storage shapes, destinations, and click-yield behaviour unchanged in the full diff, and confirm direction-dependent properties are logical in both stylesheets by inspection.

**Patterns to follow:** Prior port's contrast-measurement method and walk list, extended to the popup and in-page surfaces it did not cover.

**Test scenarios:**

- Covers AE1, AE2, AE3, AE4, AE5. Execute each acceptance example in the loaded extension and record the observed result per example.
- Measure and list every rendered pair and confirm each passes its category after any fix.
- Change route mid-dialog and mid-batch and confirm no orphaned dialog, listener, or focus remains on the next page.

**Verification:** Zero high-severity review triggers, every pair passes, every walk recorded passing — or the release does not ship (R21).

---

## Verification Contract

This tree has no automated test suite, build step, or CI. Verification is manual by necessity and is the release gate, not a courtesy pass.

| Check | How | Proves |
|---|---|---|
| Syntax | `node --check` on every touched `.js` file | No syntax regressions in shipped scripts |
| Legacy-string gate | Grep user-visible surfaces for legacy product name and stale version strings | R9 |
| Contrast | Computed final ratios for every pair in the U1 inventory, recorded with the release; token-parity check (same `--nc-*` names and static values in both stylesheets, host wrappers in-page only) | R1, R20 |
| Loaded-extension walks | AE1–AE5 plus route-teardown walk, recorded per walk | R10–R15, R21, Success Criteria |

Per-unit scenarios above are the detailed form of these checks. Behaviour parity (R19) is verified by diff audit in U6: no settings key, storage shape, destination, or click-handling change outside the listed files' presentation and copy.

---

## Definition of Done

- R1–R21 each verified by its unit's scenarios, with AE1–AE5 passing in the loaded extension.
- Zero high-severity triggers remain in the ranked review, and every measured pair passes its AA category.
- Diff touches only the files named in U1–U6 plus this plan; settings keys, storage shapes, destinations, manifest structure, and click-yield behaviour are unchanged.
- No abandoned literals remain: governed roles read from the token foundation in both stylesheets, and no user-visible surface carries the legacy product name or a stale version.
- Leaving and re-entering a Nexus page mid-dialog or mid-batch leaves no orphaned listeners, timers, dialogs, or focus.

---

## Verification Record (U6, partial — manual gate open)

Recorded 2026-12-12 on branch `feat/native-nexus-ui`. Code-based checks all pass; loaded-extension manual walks were **not** executed (no browser/Nexus session in the execution environment), so the R21 release gate remains **open** and this branch must not ship as a release until AE1–AE5 and the route-teardown walk are run in a loaded extension and recorded.

### Performed

- Syntax: `node --check` clean on all 12 manifest-listed scripts.
- Token parity: 66 `--nc-*` tokens, identical names and values in both stylesheets; no undefined `var()` references; no hex literals remain in rule bodies; CSS brace balance clean. (Post-record review wired the spacing scale into margin/padding/gap declarations, added `--nc-radius-2xs`, and removed the unused `--nc-success`/`--nc-info` pair; pixel values unchanged.)
- Legacy-string gate: zero hits for the legacy product name or stale versions on user-visible surfaces (internal `root.NexusCore` identifiers excluded).
- Logical properties: no physical direction-dependent properties remain in either stylesheet (switch-knob transform carries an explicit RTL flip rule).
- Behaviour parity (diff audit vs `c9e3bbd`): touches only U1–U6 files plus this plan; settings keys, `data-path` bindings, storage keys/shapes, destinations, and manifest structure unchanged; click-interception exclusion and native-click yield rule byte-unchanged. Sole behaviour exemption: popup Reset/Clear History two-step confirmation (KTD4).
- Contrast (computed from final token values, WCAG ratios): all 17 inventoried text pairs pass AA — weakest is disabled text at 5.78 (raised from 4.04 by the U6 token fix, landed in both stylesheet copies); state colours measure 6.94 (waiting), 6.54 (downloading), 7.85 (error) on the raised surface; focus ring measures ≥18:1 against every surface (requirement 3:1). Host-button backgrounds on live Nexus pages still need on-page confirmation in the walks.

### Not performed (release gate)

- AE1 native panel walk, AE2 popup keyboard pass, AE3 narrow/zoom/reduced-motion walk, AE4 ours-vs-Nexus identification, AE5 screen-reader settings task, hover-incapable and route-change teardown walks.
- Ranked cross-discipline review of the rendered (not just coded) surfaces.
- Host-token runtime inheritance: no stable Nexus custom-property names were proven in a live session, so all tokens carry static fallbacks per the KTD2 exit rule; re-measure during the walks and adopt per token where stable.
