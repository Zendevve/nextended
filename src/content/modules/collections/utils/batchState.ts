import { CollectionModFile, DownloadHistoryStore } from '../../../../common/types';

export type BatchSource =
  | 'all'
  | 'mandatory'
  | 'optional'
  | 'select'
  | 'revision'
  | 'resume-remaining'
  | 'retry-failed';

export type HistoryTier = 'all' | 'mandatory' | 'optional';

export type BatchTerminalKind = 'clean' | 'with-failures' | 'stopped' | 'halted';

/**
 * Outcome of a start request, returned to the toolbar that owns the
 * Select Mods dialog. A select-path review cancel asks the toolbar to
 * reopen that dialog with the selection intact; a teardown-disposed
 * abort suppresses reopening and focus return entirely.
 */
export type StartOutcome =
  | { kind: 'completed' }
  | { kind: 'aborted' }
  | { kind: 'disposed' }
  | { kind: 'reopen-select'; selectedIds: Set<number> };

export interface StartBatchOptions {
  source: BatchSource;
  historyTier: HistoryTier | null;
  selectedIds?: Set<number>;
  carriedBuckets?: BatchBuckets;
  fullScopeMods?: CollectionModFile[];
  indexOffset?: number;
  startOverPending?: boolean;
}

export interface BatchBuckets {
  handedOff: number;
  historySkipped: number;
  skipToSkipped: number;
  failed: number;
  halted: number;
}

export function emptyBuckets(): BatchBuckets {
  return { handedOff: 0, historySkipped: 0, skipToSkipped: 0, failed: 0, halted: 0 };
}

export function bucketTotal(buckets: BatchBuckets): number {
  return buckets.handedOff + buckets.historySkipped + buckets.skipToSkipped + buckets.failed + buckets.halted;
}

/**
 * Enumerated from the download resolver's actual error returns: it produces a
 * Cloudflare-challenge error, or a single generic resolution failure message.
 * Only the challenge is critical; everything else is an ordinary failure.
 */
export const CRITICAL_RESOLUTION_ERRORS: ReadonlySet<string> = new Set(['cloudflare-challenge']);

export function isCriticalResolutionError(error: string | null | undefined): boolean {
  return !!error && CRITICAL_RESOLUTION_ERRORS.has(error);
}

export interface TerminalDerivationInput {
  haltedMod: CollectionModFile | null;
  failures: CollectionModFile[];
  notAttempted: CollectionModFile[];
}

export function deriveTerminalKind(input: TerminalDerivationInput): BatchTerminalKind {
  if (input.haltedMod) return 'halted';
  if (input.notAttempted.length > 0) return 'stopped';
  if (input.failures.length > 0) return 'with-failures';
  return 'clean';
}

export function buildRemainder(args: {
  terminalKind: BatchTerminalKind;
  haltedMod: CollectionModFile | null;
  failures: CollectionModFile[];
  notAttempted: CollectionModFile[];
}): CollectionModFile[] {
  switch (args.terminalKind) {
    case 'halted':
      return [...(args.haltedMod ? [args.haltedMod] : []), ...args.failures, ...args.notAttempted];
    case 'stopped':
      return [...args.failures, ...args.notAttempted];
    default:
      return [];
  }
}

export function buildRetryMods(args: {
  terminalKind: BatchTerminalKind;
  failures: CollectionModFile[];
}): CollectionModFile[] {
  return args.terminalKind === 'with-failures' ? [...args.failures] : [];
}

export function resolveTerminal(input: TerminalDerivationInput): {
  terminalKind: BatchTerminalKind;
  remainder: CollectionModFile[];
  retryMods: CollectionModFile[];
} {
  const terminalKind = deriveTerminalKind(input);
  return {
    terminalKind,
    remainder: buildRemainder({ terminalKind, ...input }),
    retryMods: buildRetryMods({ terminalKind, failures: input.failures })
  };
}

/**
 * Continuation adjustment: mods being retried were previously counted as
 * failed (or the single halted mod), so those counts are dropped and the
 * mods are recounted as the continuation attempts them. Handed-off, history-
 * skipped, and skip-to-skipped counts carry over unchanged.
 */
export function adjustCarriedBuckets(carried: BatchBuckets): BatchBuckets {
  return { ...carried, failed: 0, halted: 0 };
}

export function historyIntersectionCount(mods: CollectionModFile[], historyIds: readonly number[]): number {
  if (mods.length === 0 || historyIds.length === 0) return 0;
  const saved = new Set(historyIds);
  return mods.filter((mod) => saved.has(mod.fileId)).length;
}

export function shouldAutoClearHistory(args: {
  historyTier: HistoryTier | null;
  buckets: BatchBuckets;
  fullScopeCount: number;
}): boolean {
  if (!args.historyTier) return false;
  const { buckets } = args;
  return (
    buckets.handedOff + buckets.historySkipped === args.fullScopeCount &&
    buckets.failed === 0 &&
    buckets.halted === 0 &&
    buckets.skipToSkipped === 0
  );
}

/**
 * Ensure the per-collection tier buckets exist on the history store and
 * return that collection's record, so every writer shares one shape.
 */
export function ensureHistoryTiers(
  history: DownloadHistoryStore,
  domainName: string,
  collectionSlug: string
): Record<HistoryTier, number[]> {
  history[domainName] ??= {};
  const domainHistory = history[domainName]!;
  domainHistory[collectionSlug] ??= { all: [], mandatory: [], optional: [] };
  return domainHistory[collectionSlug]!;
}

export interface BatchTerminalRecord {
  /** Full original scope of the batch. */
  mods: CollectionModFile[];
  historyTier: HistoryTier | null;
  source: BatchSource;
  buckets: BatchBuckets;
  failures: CollectionModFile[];
  haltedMod: CollectionModFile | null;
  haltedReason: string | null;
  indexOffset: number;
  /** True only when a start-over was requested and no hand-off consumed it. */
  startOverPending: boolean;
  destinationLabel: string;
  remainder: CollectionModFile[];
  retryMods: CollectionModFile[];
  terminalKind: BatchTerminalKind;
}
