import { describe, it, expect } from 'vitest';
import {
  emptyBuckets,
  bucketTotal,
  isCriticalResolutionError,
  CRITICAL_RESOLUTION_ERRORS,
  deriveTerminalKind,
  buildRemainder,
  buildRetryMods,
  resolveTerminal,
  adjustCarriedBuckets,
  historyIntersectionCount,
  shouldAutoClearHistory,
  BatchBuckets
} from '../../src/content/modules/collections/utils/batchState';
import { CollectionModFile } from '../../src/common/types';

const makeMod = (fileId: number): CollectionModFile => ({
  fileId,
  optional: false,
  file: {
    fileId,
    name: `Mod ${fileId}.esp`,
    uri: `mod-${fileId}.esp`,
    size: 1024,
    version: '1.0',
    date: 1700000000000,
    mod: {
      modId: fileId + 500,
      name: `Mod ${fileId}`,
      version: '1.0',
      adult: false,
      game: { id: 1, domainName: 'skyrim' }
    }
  }
});

const m1 = makeMod(1);
const m2 = makeMod(2);
const m3 = makeMod(3);
const m4 = makeMod(4);

describe('batchState buckets', () => {
  it('emptyBuckets starts every counter at zero and returns a fresh object', () => {
    const a = emptyBuckets();
    const b = emptyBuckets();
    expect(a).toEqual({ handedOff: 0, historySkipped: 0, skipToSkipped: 0, failed: 0, halted: 0 });
    a.handedOff = 5;
    expect(b.handedOff).toBe(0);
    expect(bucketTotal(b)).toBe(0);
  });

  it('bucketTotal sums every bucket', () => {
    const buckets: BatchBuckets = { handedOff: 2, historySkipped: 1, skipToSkipped: 3, failed: 1, halted: 1 };
    expect(bucketTotal(buckets)).toBe(8);
  });
});

describe('critical resolution errors', () => {
  // Enumerated from the resolver's actual error returns: 'cloudflare-challenge'
  // plus one generic 'Could not resolve download link' message.
  it('treats only the cloudflare challenge as critical', () => {
    expect([...CRITICAL_RESOLUTION_ERRORS]).toEqual(['cloudflare-challenge']);
    expect(isCriticalResolutionError('cloudflare-challenge')).toBe(true);
    expect(isCriticalResolutionError('Could not resolve download link')).toBe(false);
    expect(isCriticalResolutionError(null)).toBe(false);
    expect(isCriticalResolutionError(undefined)).toBe(false);
    expect(isCriticalResolutionError('')).toBe(false);
  });
});

describe('terminal kind derivation', () => {
  it('halted wins over stopped and failures', () => {
    expect(deriveTerminalKind({ haltedMod: m2, failures: [m1], notAttempted: [m3] })).toBe('halted');
  });

  it('stopped wins over with-failures when mods were not attempted', () => {
    expect(deriveTerminalKind({ haltedMod: null, failures: [m1], notAttempted: [m2, m3] })).toBe('stopped');
  });

  it('with-failures when the queue completed but failures were collected', () => {
    expect(deriveTerminalKind({ haltedMod: null, failures: [m1], notAttempted: [] })).toBe('with-failures');
  });

  it('clean when nothing halted, failed, or was left unattempted', () => {
    expect(deriveTerminalKind({ haltedMod: null, failures: [], notAttempted: [] })).toBe('clean');
  });
});

describe('remainder and retry ordering', () => {
  it('halted remainder leads with the halted mod, then failures, then not-attempted', () => {
    expect(buildRemainder({ terminalKind: 'halted', haltedMod: m2, failures: [m1], notAttempted: [m3, m4] })).toEqual([
      m2,
      m1,
      m3,
      m4
    ]);
    expect(buildRetryMods({ terminalKind: 'halted', failures: [m1] })).toEqual([]);
  });

  it('stopped remainder puts failures first, then not-attempted', () => {
    expect(buildRemainder({ terminalKind: 'stopped', haltedMod: null, failures: [m1], notAttempted: [m2, m3] })).toEqual([
      m1,
      m2,
      m3
    ]);
    expect(buildRetryMods({ terminalKind: 'stopped', failures: [m1] })).toEqual([]);
  });

  it('with-failures offers the failures as retry mods and no remainder', () => {
    expect(buildRemainder({ terminalKind: 'with-failures', haltedMod: null, failures: [m1, m2], notAttempted: [] })).toEqual(
      []
    );
    expect(buildRetryMods({ terminalKind: 'with-failures', failures: [m1, m2] })).toEqual([m1, m2]);
  });

  it('clean has neither remainder nor retry mods', () => {
    expect(resolveTerminal({ haltedMod: null, failures: [], notAttempted: [] })).toEqual({
      terminalKind: 'clean',
      remainder: [],
      retryMods: []
    });
  });

  it('skip-to-skipped mods are in neither remainder nor retry set', () => {
    // m1 was jumped over by skip-to, m2 failed, queue completed.
    const result = resolveTerminal({ haltedMod: null, failures: [m2], notAttempted: [] });
    expect(result.terminalKind).toBe('with-failures');
    expect(result.remainder).not.toContain(m1);
    expect(result.retryMods).not.toContain(m1);
  });
});

describe('carried buckets for continuations', () => {
  it('adjustment drops prior failed and halted counts that are being retried', () => {
    const carried: BatchBuckets = { handedOff: 2, historySkipped: 1, skipToSkipped: 1, failed: 3, halted: 1 };
    const adjusted = adjustCarriedBuckets(carried);
    expect(adjusted).toEqual({ handedOff: 2, historySkipped: 1, skipToSkipped: 1, failed: 0, halted: 0 });
    // Input is not mutated.
    expect(carried).toEqual({ handedOff: 2, historySkipped: 1, skipToSkipped: 1, failed: 3, halted: 1 });
  });
});

describe('history intersection count', () => {
  it('counts only mods whose file id is already saved', () => {
    expect(historyIntersectionCount([m1, m2, m3], [2, 3, 99])).toBe(2);
    expect(historyIntersectionCount([m1, m2], [])).toBe(0);
    expect(historyIntersectionCount([], [1])).toBe(0);
  });
});

describe('strict auto-clear predicate', () => {
  const base: BatchBuckets = { handedOff: 2, historySkipped: 2, skipToSkipped: 0, failed: 0, halted: 0 };

  it('fires only when hand-offs plus history skips account for the full scope', () => {
    expect(shouldAutoClearHistory({ historyTier: 'mandatory', buckets: base, fullScopeCount: 4 })).toBe(true);
    expect(shouldAutoClearHistory({ historyTier: 'mandatory', buckets: { ...base, handedOff: 1 }, fullScopeCount: 4 })).toBe(
      false
    );
  });

  it('never fires with failures, a halt, or skip-to skips', () => {
    expect(
      shouldAutoClearHistory({ historyTier: 'mandatory', buckets: { ...base, failed: 1, handedOff: 1 }, fullScopeCount: 4 })
    ).toBe(false);
    expect(
      shouldAutoClearHistory({ historyTier: 'mandatory', buckets: { ...base, halted: 1, handedOff: 1 }, fullScopeCount: 4 })
    ).toBe(false);
    expect(
      shouldAutoClearHistory({
        historyTier: 'mandatory',
        buckets: { ...base, skipToSkipped: 1, handedOff: 1 },
        fullScopeCount: 4
      })
    ).toBe(false);
  });

  it('never fires for runs without a history tier', () => {
    expect(shouldAutoClearHistory({ historyTier: null, buckets: base, fullScopeCount: 4 })).toBe(false);
  });
});
