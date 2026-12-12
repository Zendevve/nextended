# Changelog

All notable changes to the Nextended project will be documented in this file.

## [1.1.0] - 2026-12-12

Collection workspace operability release. The mainline is now the
formerly snapshot-lineage tree, with the full previous main history
retained in its ancestry.

### Added

- Keyboard-operable collection workspace: dialogs trap and return focus,
  select-mods range selection by Shift+click and Shift+Space, and every
  control carries an accessible name with a visible focus indicator.
- Pre-start review of scope, mod count, total size, and destination for
  every new batch, with verb-first labelled actions throughout.
- Explicit resume choices for partly downloaded tiers (skip handed-off
  mods or start over, with counts) and a first-failure exception dialog
  (continue collecting or stop the batch); critical blockers halt with a
  named cause.
- Split batch counters (handed off, history-skipped, skip-to-skipped,
  failed, halted) with terminal state retained after the batch ends, a
  finish summary naming failed mods, and Resume remaining / Retry failed
  continuations from that summary.
- Wait controls and live announcements: pacing and cooldown waits show
  remaining time outside the log, suspend under pause, and announce
  transitions to assistive technology.
- Guided clear-history confirmation, measured-contrast styles, visible
  focus, reduced-motion and narrow-width support.

### Changed

- Mainline history: the snapshot lineage is now the mainline, merged
  with the full prior main history retained as ancestry. No behaviour
  from the collection workspace changes beyond the operability work
  above; download destinations and settings are unchanged.
