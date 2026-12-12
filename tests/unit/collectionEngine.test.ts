import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CollectionEngine } from '../../src/content/modules/collections/collectionEngine';
import { ProgressBarComponent, ProgressBarStatus } from '../../src/content/modules/collections/components/progressBar';
import { GraphQLClient } from '../../src/content/modules/graphQLClient';
import { SingleDownloader } from '../../src/content/modules/singleDownloader';
import { RateLimiter } from '../../src/content/modules/rateLimiter';
import { StorageManager } from '../../src/common/storage';
import { CollectionModFile, DownloadHistoryStore } from '../../src/common/types';

const DOMAIN = 'skyrim';
const SLUG = 'test-collection';

const makeMod = (fileId: number, optional = false): CollectionModFile => ({
  fileId,
  optional,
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
      game: { id: 1, domainName: DOMAIN }
    }
  }
});

const urlFor = (fileId: string) => ({ url: `https://cdn.example/${fileId}.zip` });
const genericFailure = { url: null, error: 'Could not resolve download link' };
const criticalFailure = { url: null, error: 'cloudflare-challenge' };

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function seedHistory(partial: { all?: number[]; mandatory?: number[]; optional?: number[] }): DownloadHistoryStore {
  const store: DownloadHistoryStore = {
    [DOMAIN]: { [SLUG]: { all: partial.all ?? [], mandatory: partial.mandatory ?? [], optional: partial.optional ?? [] } }
  };
  return store;
}

async function makeEngine(mods: CollectionModFile[]): Promise<CollectionEngine> {
  vi.spyOn(GraphQLClient, 'fetchCollectionMods').mockResolvedValue({
    externalResources: [],
    modFiles: mods
  } as never);
  const engine = new CollectionEngine(DOMAIN, SLUG, 1);
  document.body.appendChild(engine.element);
  await engine.init();
  await flush();
  return engine;
}

/**
 * Start a batch and drive any gate dialogs a user would answer: Skip at
 * the resume choice, Start at review, Continue at the failure exception.
 */
async function startAndSettle(
  engine: CollectionEngine,
  mods: CollectionModFile[],
  options: Parameters<CollectionEngine['startBatchDownload']>[1]
): Promise<Awaited<ReturnType<CollectionEngine['startBatchDownload']>>> {
  const promise = engine.startBatchDownload(mods, options);
  let settled = false;
  void promise.then(() => {
    settled = true;
  });
  for (let i = 0; i < 100 && !settled; i++) {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const btn =
      document.querySelector<HTMLElement>('#nd-resume-skip') ??
      document.querySelector<HTMLElement>('#nd-review-start') ??
      document.querySelector<HTMLElement>('#nd-failure-continue');
    btn?.click();
  }
  return promise;
}

const progressBarOf = (engine: CollectionEngine) =>
  (engine as unknown as { progressBar: ProgressBarComponent }).progressBar;

const progressTextOf = (engine: CollectionEngine) =>
  engine.element.querySelector('#progressBarTextRight')?.textContent ?? '';

const logTextOf = (engine: CollectionEngine) => engine.element.textContent ?? '';

const bucketOf = async (tier: 'all' | 'mandatory' | 'optional') => {
  const history = await StorageManager.getHistory();
  return history[DOMAIN]?.[SLUG]?.[tier] ?? [];
};

beforeEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
  (globalThis as unknown as { chrome?: unknown }).chrome = { runtime: { sendMessage: vi.fn() } };
  vi.spyOn(RateLimiter, 'registerDownload').mockResolvedValue({ requiresCooldown: false, waitTimeSec: 0 });
  vi.spyOn(RateLimiter, 'calculateFilePause').mockReturnValue(0);
});

afterEach(() => {
  vi.restoreAllMocks();
  delete (globalThis as unknown as { chrome?: unknown }).chrome;
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('CollectionEngine batch buckets and terminal record', () => {
  it('splits history-skipped from handed-off mods in a tier run', async () => {
    const mods = [makeMod(1), makeMod(2), makeMod(3), makeMod(4)];
    await StorageManager.setHistory(seedHistory({ mandatory: [1, 2] }));
    vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('x'));
    const engine = await makeEngine(mods);

    await startAndSettle(engine, mods, { source: 'mandatory', historyTier: 'mandatory' });

    const record = engine.lastBatch;
    expect(record).not.toBeNull();
    expect(record!.buckets).toEqual({ handedOff: 2, historySkipped: 2, skipToSkipped: 0, failed: 0, halted: 0 });
    expect(record!.terminalKind).toBe('clean');
    expect(record!.source).toBe('mandatory');
    expect(record!.historyTier).toBe('mandatory');
    expect(logTextOf(engine)).toContain('Already downloaded: Mod 1.esp');
    expect(progressTextOf(engine)).toBe('4/4');
    // Hand-offs plus history skips account for the full scope: bucket clears.
    expect(await bucketOf('mandatory')).toEqual([]);
  });

  it('counts skip-to jumps separately and keeps those mods out of remainder and retry', async () => {
    const mods = [makeMod(1), makeMod(2), makeMod(3), makeMod(4)];
    await StorageManager.setHistory(seedHistory({}));
    vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('x'));
    const engine = await makeEngine(mods);
    const bar = progressBarOf(engine);
    bar.skipTo = true;
    bar.skipToIndex = 3;

    await startAndSettle(engine, mods, { source: 'mandatory', historyTier: 'mandatory' });

    const record = engine.lastBatch!;
    expect(record.buckets).toEqual({ handedOff: 2, historySkipped: 0, skipToSkipped: 2, failed: 0, halted: 0 });
    expect(record.remainder).toEqual([]);
    expect(record.retryMods).toEqual([]);
    expect(logTextOf(engine)).toContain('Skipping: Mod 1.esp');
    expect(progressTextOf(engine)).toBe('4/4');
    // No auto-clear: only the two handed-off ids were recorded.
    expect(await bucketOf('mandatory')).toEqual([3, 4]);
  });

  it('halts on a critical resolution error before any hand-off and keeps prior history intact', async () => {
    const mods = [makeMod(1), makeMod(2), makeMod(3)];
    await StorageManager.setHistory(seedHistory({ mandatory: [1, 2] }));
    vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(criticalFailure);
    const engine = await makeEngine(mods);

    await startAndSettle(engine, mods, {
      source: 'mandatory',
      historyTier: 'mandatory',
      startOverPending: true
    });

    const record = engine.lastBatch!;
    expect(record.terminalKind).toBe('halted');
    expect(record.buckets).toEqual({ handedOff: 0, historySkipped: 0, skipToSkipped: 0, failed: 0, halted: 1 });
    expect(record.haltedMod?.fileId).toBe(1);
    expect(record.haltedReason).toBe('cloudflare-challenge');
    expect(record.remainder.map((m) => m.fileId)).toEqual([1, 2, 3]);
    expect(record.retryMods).toEqual([]);
    expect(record.startOverPending).toBe(true);
    // Start-over clears only at the first successful hand-off, which never happened.
    expect(await bucketOf('mandatory')).toEqual([1, 2]);
  });

  it('collects a generic failure, then orders remainder as failures then not-attempted when stopped in flight', async () => {
    const mods = [makeMod(1), makeMod(2), makeMod(3)];
    await StorageManager.setHistory(seedHistory({ all: [9] }));
    const engine = await makeEngine(mods);
    const bar = progressBarOf(engine);
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl');
    resolveSpy.mockResolvedValueOnce(genericFailure);
    resolveSpy.mockImplementationOnce(async () => {
      bar.setStatus(ProgressBarStatus.STOPPED);
      return urlFor('2');
    });
    resolveSpy.mockResolvedValue(urlFor('x'));

    await startAndSettle(engine, mods, { source: 'select', historyTier: null });

    const record = engine.lastBatch!;
    expect(record.terminalKind).toBe('stopped');
    expect(record.buckets).toEqual({ handedOff: 0, historySkipped: 0, skipToSkipped: 0, failed: 1, halted: 0 });
    expect(record.remainder.map((m) => m.fileId)).toEqual([1, 2, 3]);
    expect(record.retryMods).toEqual([]);
    // Select runs carry no history tier: nothing was written.
    expect(await bucketOf('all')).toEqual([9]);
  });

  it('does not dispatch a mod resolved while stopped and leads the remainder with it', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({}));
    const engine = await makeEngine(mods);
    const bar = progressBarOf(engine);
    vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockImplementation(async () => {
      bar.setStatus(ProgressBarStatus.STOPPED);
      return urlFor('1');
    });

    await startAndSettle(engine, mods, { source: 'mandatory', historyTier: 'mandatory' });

    const record = engine.lastBatch!;
    expect(record.terminalKind).toBe('stopped');
    expect(record.buckets.handedOff).toBe(0);
    expect(record.remainder.map((m) => m.fileId)).toEqual([1, 2]);
    expect(await bucketOf('mandatory')).toEqual([]);
    expect(progressTextOf(engine)).toBe('0/2');
  });

  it('auto-clears a fully handed-off tier bucket', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({}));
    vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('x'));
    const engine = await makeEngine(mods);

    await startAndSettle(engine, mods, { source: 'mandatory', historyTier: 'mandatory' });

    expect(engine.lastBatch!.terminalKind).toBe('clean');
    expect(engine.lastBatch!.buckets.handedOff).toBe(2);
    expect(await bucketOf('mandatory')).toEqual([]);
  });

  it('does not auto-clear when one mod failed, and offers it as the retry set', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({}));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl');
    resolveSpy.mockResolvedValueOnce(genericFailure);
    resolveSpy.mockResolvedValue(urlFor('x'));
    const engine = await makeEngine(mods);

    await startAndSettle(engine, mods, { source: 'mandatory', historyTier: 'mandatory' });

    const record = engine.lastBatch!;
    expect(record.terminalKind).toBe('with-failures');
    expect(record.buckets).toEqual({ handedOff: 1, historySkipped: 0, skipToSkipped: 0, failed: 1, halted: 0 });
    expect(record.retryMods.map((m) => m.fileId)).toEqual([1]);
    expect(record.remainder).toEqual([]);
    expect(record.failures.map((m) => m.fileId)).toEqual([1]);
    expect(await bucketOf('mandatory')).toEqual([2]);
  });

  it('halts mid-batch on a critical error with the halted mod leading the remainder', async () => {
    const mods = [makeMod(1), makeMod(2), makeMod(3)];
    await StorageManager.setHistory(seedHistory({}));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl');
    resolveSpy.mockResolvedValueOnce(urlFor('1'));
    resolveSpy.mockResolvedValueOnce(criticalFailure);
    const engine = await makeEngine(mods);

    await startAndSettle(engine, mods, { source: 'mandatory', historyTier: 'mandatory' });

    const record = engine.lastBatch!;
    expect(record.terminalKind).toBe('halted');
    expect(record.buckets).toEqual({ handedOff: 1, historySkipped: 0, skipToSkipped: 0, failed: 0, halted: 1 });
    expect(record.haltedMod?.fileId).toBe(2);
    expect(record.remainder.map((m) => m.fileId)).toEqual([2, 3]);
    expect(await bucketOf('mandatory')).toEqual([1]);
  });

  it('select runs neither skip against nor write to history', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({ all: [1] }));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('x'));
    const engine = await makeEngine(mods);

    await startAndSettle(engine, mods, { source: 'select', historyTier: null });

    const record = engine.lastBatch!;
    expect(record.buckets).toEqual({ handedOff: 2, historySkipped: 0, skipToSkipped: 0, failed: 0, halted: 0 });
    expect(record.historyTier).toBeNull();
    expect(resolveSpy).toHaveBeenCalledTimes(2);
    expect(await bucketOf('all')).toEqual([1]);
  });

  it('start-over clears the tier bucket at the first hand-off and ignores prior history skips', async () => {
    const mods = [makeMod(1), makeMod(2), makeMod(3)];
    await StorageManager.setHistory(seedHistory({ mandatory: [1, 999] }));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl');
    resolveSpy.mockResolvedValueOnce(urlFor('1'));
    resolveSpy.mockResolvedValueOnce(urlFor('2'));
    resolveSpy.mockResolvedValueOnce(genericFailure);
    const engine = await makeEngine(mods);

    await startAndSettle(engine, mods, {
      source: 'mandatory',
      historyTier: 'mandatory',
      startOverPending: true
    });

    const record = engine.lastBatch!;
    expect(record.buckets).toEqual({ handedOff: 2, historySkipped: 0, skipToSkipped: 0, failed: 1, halted: 0 });
    // A failure blocks auto-clear, so the bucket shows the cleared-then-appended state.
    expect(await bucketOf('mandatory')).toEqual([1, 2]);
    // The pending flag was consumed by the first successful hand-off.
    expect(record.startOverPending).toBe(false);
  });

  it('resume-remaining carries prior buckets against the full scope', async () => {
    const all = [makeMod(1), makeMod(2), makeMod(3), makeMod(4)];
    const remaining = [all[2], all[3]];
    await StorageManager.setHistory(seedHistory({ mandatory: [1, 2] }));
    vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('x'));
    const engine = await makeEngine(all);

    await engine.startBatchDownload(remaining, {
      source: 'resume-remaining',
      historyTier: 'mandatory',
      fullScopeMods: all,
      indexOffset: 2,
      carriedBuckets: { handedOff: 2, historySkipped: 0, skipToSkipped: 0, failed: 1, halted: 1 }
    });

    const record = engine.lastBatch!;
    expect(record.mods.map((m) => m.fileId)).toEqual([1, 2, 3, 4]);
    expect(record.indexOffset).toBe(2);
    expect(record.source).toBe('resume-remaining');
    expect(record.buckets).toEqual({ handedOff: 4, historySkipped: 0, skipToSkipped: 0, failed: 0, halted: 0 });
    expect(logTextOf(engine)).toContain('[3/4]');
    expect(logTextOf(engine)).toContain('[4/4]');
    expect(progressTextOf(engine)).toBe('4/4');
    // Carried plus current hand-offs account for the full scope: bucket clears.
    expect(await bucketOf('mandatory')).toEqual([]);
  });

  it('refuses a second start while a batch is active and changes nothing', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({}));
    const engine = await makeEngine(mods);
    let release: ((value: { url: string }) => void) | null = null;
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl');
    resolveSpy.mockImplementationOnce(
      () =>
        new Promise<{ url: string }>((resolve) => {
          release = resolve;
        })
    );
    resolveSpy.mockResolvedValue(urlFor('x'));

    const first = engine.startBatchDownload(mods, { source: 'all', historyTier: 'all' });
    await flush();
    document.querySelector<HTMLElement>('#nd-review-start')?.click();
    await flush();
    expect(release).not.toBeNull();

    await startAndSettle(engine, mods, { source: 'all', historyTier: 'all' });

    const statusLine = engine.element.querySelector('.nextended-panel-status');
    expect(statusLine?.textContent).toBe('Finish or stop the current batch first');
    expect((statusLine as HTMLElement | null)?.hidden).toBe(false);
    expect(engine.lastBatch).toBeNull();

    release!({ url: 'https://cdn.example/1.zip' });
    await first;

    expect(engine.lastBatch!.buckets).toEqual({
      handedOff: 2,
      historySkipped: 0,
      skipToSkipped: 0,
      failed: 0,
      halted: 0
    });
  });
});

describe('CollectionEngine review gate, decisions, and finish summary', () => {
  const summaryOf = (engine: CollectionEngine) =>
    engine.element.querySelector<HTMLElement>('.nextended-finish-summary')!;

  const primaryOf = (engine: CollectionEngine) =>
    engine.element.querySelector<HTMLButtonElement>('[data-summary-primary]')!;

  async function waitForDialog(selector: string): Promise<HTMLElement> {
    for (let i = 0; i < 50; i++) {
      const el = document.querySelector<HTMLElement>(selector);
      if (el) return el;
      await flush();
    }
    throw new Error(`dialog control ${selector} never appeared`);
  }

  it('aborts at review cancel on a tier path with focus back on Download All and nothing dispatched', async () => {
    const mods = [makeMod(1)];
    await StorageManager.setHistory(seedHistory({}));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('1'));
    const engine = await makeEngine(mods);

    const promise = engine.startBatchDownload(mods, { source: 'mandatory', historyTier: 'mandatory' });
    await waitForDialog('#nd-review-start');
    document.querySelector<HTMLElement>('[data-choice="abort"]')!.click();
    const outcome = await promise;

    expect(outcome).toEqual({ kind: 'aborted' });
    expect(resolveSpy).not.toHaveBeenCalled();
    expect(engine.lastBatch).toBeNull();
    expect(document.activeElement?.id).toBe('mainDownloadBtn');
  });

  it('returns reopen-select with the selection intact when review is cancelled on the select path', async () => {
    const mods = [makeMod(2), makeMod(3)];
    await StorageManager.setHistory(seedHistory({}));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('x'));
    const engine = await makeEngine(mods);

    const promise = engine.startBatchDownload(mods, {
      source: 'select',
      historyTier: null,
      selectedIds: new Set([2, 3])
    });
    await waitForDialog('#nd-review-start');
    document.querySelector<HTMLElement>('[data-choice="abort"]')!.click();
    const outcome = await promise;

    expect(outcome.kind).toBe('reopen-select');
    if (outcome.kind === 'reopen-select') {
      expect(outcome.selectedIds).toEqual(new Set([2, 3]));
    }
    expect(resolveSpy).not.toHaveBeenCalled();
  });

  it('honours Start over at the resume choice and re-downloads the counted mod', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({ mandatory: [1] }));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('x'));
    const engine = await makeEngine(mods);

    const promise = engine.startBatchDownload(mods, { source: 'mandatory', historyTier: 'mandatory' });
    (await waitForDialog('#nd-review-start')).click();
    const skipBtn = await waitForDialog('#nd-resume-skip');
    expect(document.activeElement?.id).toBe('nd-resume-skip');
    document.querySelector<HTMLElement>('#nd-resume-startover')!.click();
    const outcome = await promise;

    expect(outcome).toEqual({ kind: 'completed' });
    expect(engine.lastBatch!.buckets).toEqual({
      handedOff: 2,
      historySkipped: 0,
      skipToSkipped: 0,
      failed: 0,
      halted: 0
    });
    expect(resolveSpy).toHaveBeenCalledTimes(2);
    expect(await bucketOf('mandatory')).toEqual([]);
  });

  it('leaves history untouched when the resume dialog is dismissed', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({ mandatory: [1] }));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('x'));
    const engine = await makeEngine(mods);

    const promise = engine.startBatchDownload(mods, { source: 'mandatory', historyTier: 'mandatory' });
    (await waitForDialog('#nd-review-start')).click();
    await waitForDialog('#nd-resume-skip');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const outcome = await promise;

    expect(outcome).toEqual({ kind: 'aborted' });
    expect(resolveSpy).not.toHaveBeenCalled();
    expect(await bucketOf('mandatory')).toEqual([1]);
    expect(engine.lastBatch).toBeNull();
  });

  it('collects later failures silently after Continue and names them in the summary', async () => {
    const mods = [makeMod(1), makeMod(2), makeMod(3)];
    await StorageManager.setHistory(seedHistory({}));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl');
    resolveSpy.mockResolvedValueOnce(genericFailure);
    resolveSpy.mockResolvedValueOnce(genericFailure);
    resolveSpy.mockResolvedValue(urlFor('3'));
    const engine = await makeEngine(mods);

    const promise = engine.startBatchDownload(mods, { source: 'select', historyTier: null });
    (await waitForDialog('#nd-review-start')).click();
    (await waitForDialog('#nd-failure-continue')).click();
    const outcome = await promise;

    expect(outcome).toEqual({ kind: 'completed' });
    expect(document.querySelector('#nd-failure-continue')).toBeNull();
    const summary = summaryOf(engine);
    expect(summary.hidden).toBe(false);
    expect(summary.textContent).toContain('Batch finished with failures');
    expect(summary.textContent).toContain('Failed:');
    expect(summary.textContent).toContain('Mod 1');
    expect(summary.textContent).toContain('Mod 2');
    expect(primaryOf(engine).textContent).toContain('Retry failed (2)');
    expect(document.activeElement).toBe(primaryOf(engine));
  });

  it('stops the batch from the failure exception and offers Resume remaining', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({}));
    vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(genericFailure);
    const engine = await makeEngine(mods);

    const promise = engine.startBatchDownload(mods, { source: 'mandatory', historyTier: 'mandatory' });
    (await waitForDialog('#nd-review-start')).click();
    (await waitForDialog('#nd-failure-stop')).click();
    await promise;

    const record = engine.lastBatch!;
    expect(record.terminalKind).toBe('stopped');
    expect(record.failures.map((m) => m.fileId)).toEqual([1]);
    expect(record.remainder.map((m) => m.fileId)).toEqual([1, 2]);
    expect(primaryOf(engine).textContent).toContain('Resume remaining (2)');
    expect(summaryOf(engine).textContent).toContain('Batch stopped');
  });

  it('halts on a critical blocker with no dialog and a named cause in the summary', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({}));
    vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(criticalFailure);
    const engine = await makeEngine(mods);

    const promise = engine.startBatchDownload(mods, { source: 'mandatory', historyTier: 'mandatory' });
    (await waitForDialog('#nd-review-start')).click();
    await promise;

    expect(document.querySelector('#nd-failure-continue')).toBeNull();
    expect(summaryOf(engine).textContent).toContain('Batch halted');
    expect(summaryOf(engine).textContent).toContain('Cloudflare');
    expect(engine.element.querySelector('#progressBarTextCenter')?.textContent).toBe('Halted');
  });

  it('settles to disposed with no reopen when teardown happens during review', async () => {
    const mods = [makeMod(1)];
    await StorageManager.setHistory(seedHistory({}));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('1'));
    const engine = await makeEngine(mods);

    const promise = engine.startBatchDownload(mods, {
      source: 'select',
      historyTier: null,
      selectedIds: new Set([1])
    });
    await waitForDialog('#nd-review-start');

    engine.dispose();
    const outcome = await promise;

    expect(outcome).toEqual({ kind: 'disposed' });
    expect(document.querySelector('#nd-review-start')).toBeNull();
    expect(resolveSpy).not.toHaveBeenCalled();
  });

  it('refuses an empty start on the panel status line with no dialog', async () => {
    const engine = await makeEngine([makeMod(1)]);

    const outcome = await engine.startBatchDownload([], { source: 'mandatory', historyTier: 'mandatory' });

    expect(outcome).toEqual({ kind: 'aborted' });
    expect(document.querySelector('#nd-review-start')).toBeNull();
    expect(engine.element.querySelector('.nextended-panel-status')?.textContent).toContain(
      'No mods selected'
    );
  });

  it('dismisses a clean summary back to Download All focus', async () => {
    const mods = [makeMod(1)];
    await StorageManager.setHistory(seedHistory({}));
    vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('1'));
    const engine = await makeEngine(mods);

    await startAndSettle(engine, mods, { source: 'mandatory', historyTier: 'mandatory' });
    expect(summaryOf(engine).hidden).toBe(false);
    expect(primaryOf(engine).textContent).toBe('Dismiss');

    primaryOf(engine).click();

    expect(summaryOf(engine).hidden).toBe(true);
    expect(document.activeElement?.id).toBe('mainDownloadBtn');
  });

  it('retries failed mods from the summary without another review', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({}));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl');
    resolveSpy.mockResolvedValueOnce(genericFailure);
    resolveSpy.mockResolvedValue(urlFor('x'));
    const engine = await makeEngine(mods);

    const promise = engine.startBatchDownload(mods, { source: 'mandatory', historyTier: 'mandatory' });
    (await waitForDialog('#nd-review-start')).click();
    (await waitForDialog('#nd-failure-continue')).click();
    await promise;
    expect(engine.lastBatch!.terminalKind).toBe('with-failures');

    primaryOf(engine).click();
    for (let i = 0; i < 50 && engine.lastBatch?.terminalKind !== 'clean'; i++) {
      await flush();
    }

    expect(engine.lastBatch!.terminalKind).toBe('clean');
    expect(engine.lastBatch!.buckets.handedOff).toBe(2);
    expect(resolveSpy).toHaveBeenCalledTimes(3);
  });

  it('offers a Retry when the initial collection fetch fails and recovers through it', async () => {
    const mods = [makeMod(1)];
    const fetchSpy = vi.spyOn(GraphQLClient, 'fetchCollectionMods');
    fetchSpy.mockResolvedValueOnce(null as never);
    fetchSpy.mockResolvedValue({ externalResources: [], modFiles: mods } as never);
    const engine = new CollectionEngine(DOMAIN, SLUG, 1);
    document.body.appendChild(engine.element);

    await engine.init();

    const retry = engine.element.querySelector<HTMLElement>('#collectionRetryBtn');
    expect(retry).not.toBeNull();
    expect(engine.element.textContent).toContain('Failed to fetch mods');

    retry!.click();
    await flush();

    expect(engine.element.querySelector('#mainDownloadBtn')).not.toBeNull();
  });
});

describe('ProgressBarComponent halted status', () => {
  it('exposes a halted status with label and accessors mirroring stopped', () => {
    const bar = new ProgressBarComponent();
    bar.setStatus(ProgressBarStatus.HALTED);
    expect(bar.isHalted()).toBe(true);
    expect(bar.isStopped()).toBe(false);
    expect(bar.isPaused()).toBe(false);
    expect(bar.element.querySelector('#progressBarTextCenter')?.textContent).toBe('Halted');

    bar.setStatus(ProgressBarStatus.PAUSED);
    expect(bar.isPaused()).toBe(true);
    expect(bar.isHalted()).toBe(false);
  });
});

describe('CollectionEngine waits under pause and skip', () => {
  const waitTextOf = (engine: CollectionEngine) =>
    engine.element.querySelector<HTMLElement>('#waitStatus')!;

  /** Drive microtasks and the review dialog until the resolver is first reached under fake timers. */
  async function driveToFirstDispatch(engine: CollectionEngine, resolveSpy: { mock: { calls: unknown[] } }): Promise<void> {
    for (let i = 0; i < 60; i++) {
      await Promise.resolve();
      document.querySelector<HTMLElement>('#nd-review-start')?.click();
      if (resolveSpy.mock.calls.length > 0) break;
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(resolveSpy.mock.calls.length).toBeGreaterThan(0);
    void engine;
  }

  async function waitForWaitText(engine: CollectionEngine): Promise<string> {
    for (let i = 0; i < 60; i++) {
      const el = waitTextOf(engine);
      if (!el.hidden && el.textContent) return el.textContent;
      await vi.advanceTimersByTimeAsync(200);
    }
    throw new Error('wait status never appeared');
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('preserves remaining pacing time across a pause longer than the wait', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({}));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('x'));
    vi.spyOn(RateLimiter, 'calculateFilePause').mockReturnValue(3);
    const engine = await makeEngine(mods);
    const bar = progressBarOf(engine);

    vi.useFakeTimers();
    const promise = engine.startBatchDownload(mods, { source: 'select', historyTier: null });
    await driveToFirstDispatch(engine, resolveSpy);
    await waitForWaitText(engine);
    expect(engine.element.querySelector('[data-live-polite]')?.textContent).toBe('Pacing pause started.');

    bar.setStatus(ProgressBarStatus.PAUSED);
    await vi.advanceTimersByTimeAsync(10000);
    expect(resolveSpy).toHaveBeenCalledTimes(1);
    expect(waitTextOf(engine).textContent).toContain('(paused)');
    expect(waitTextOf(engine).textContent).toContain('3s');

    bar.setStatus(ProgressBarStatus.DOWNLOADING);
    await vi.advanceTimersByTimeAsync(3000);
    const outcome = await promise;
    expect(outcome).toEqual({ kind: 'completed' });
    expect(engine.lastBatch!.buckets.handedOff).toBe(2);
  });

  it('names and skips only the active wait, then inactivates the skip control', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({}));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('x'));
    vi.spyOn(RateLimiter, 'calculateFilePause').mockReturnValue(30);
    const engine = await makeEngine(mods);

    vi.useFakeTimers();
    const promise = engine.startBatchDownload(mods, { source: 'select', historyTier: null });
    await driveToFirstDispatch(engine, resolveSpy);
    await waitForWaitText(engine);

    const skip = engine.element.querySelector<HTMLButtonElement>('#skipNextBtn')!;
    expect(skip.textContent).toContain('Skip pacing pause');
    expect(skip.disabled).toBe(false);

    skip.click();
    await vi.advanceTimersByTimeAsync(1000);
    const outcome = await promise;

    expect(outcome).toEqual({ kind: 'completed' });
    expect(resolveSpy).toHaveBeenCalledTimes(2);
    expect(skip.disabled).toBe(true);
    expect(skip.getAttribute('aria-disabled')).toBe('true');
  });

  it('does not let a stale skip press arm the next wait', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({}));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('x'));
    vi.spyOn(RateLimiter, 'calculateFilePause').mockReturnValue(2);
    const engine = await makeEngine(mods);
    progressBarOf(engine).skipPause = true;

    vi.useFakeTimers();
    const promise = engine.startBatchDownload(mods, { source: 'select', historyTier: null });
    await driveToFirstDispatch(engine, resolveSpy);
    await waitForWaitText(engine);

    await vi.advanceTimersByTimeAsync(1000);
    expect(resolveSpy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2000);
    const outcome = await promise;
    expect(outcome).toEqual({ kind: 'completed' });
    expect(resolveSpy).toHaveBeenCalledTimes(2);
  });

  it('suspends a cooldown wait during pause and resumes its remaining time', async () => {
    const mods = [makeMod(1), makeMod(2)];
    await StorageManager.setHistory(seedHistory({}));
    const resolveSpy = vi.spyOn(SingleDownloader, 'resolveDownloadUrl').mockResolvedValue(urlFor('x'));
    vi.spyOn(RateLimiter, 'registerDownload')
      .mockResolvedValueOnce({ requiresCooldown: true, waitTimeSec: 30 })
      .mockResolvedValue({ requiresCooldown: false, waitTimeSec: 0 });
    const engine = await makeEngine(mods);
    const bar = progressBarOf(engine);

    vi.useFakeTimers();
    const promise = engine.startBatchDownload(mods, { source: 'select', historyTier: null });
    for (let i = 0; i < 60 && !document.querySelector('#nd-review-start'); i++) {
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(0);
    }
    document.querySelector<HTMLElement>('#nd-review-start')?.click();
    const waitNow = await waitForWaitText(engine);
    expect(waitNow).toContain('Rate-limit cooldown');
    expect(engine.element.querySelector('#skipNextBtn')?.textContent).toContain('Skip cooldown');
    expect(
      (engine.element.querySelector('#skipNextBtn') as HTMLButtonElement | null)?.disabled
    ).toBe(true);
    expect(resolveSpy).not.toHaveBeenCalled();

    bar.setStatus(ProgressBarStatus.PAUSED);
    await vi.advanceTimersByTimeAsync(60000);
    expect(resolveSpy).not.toHaveBeenCalled();
    expect(waitTextOf(engine).textContent).toContain('(paused)');

    bar.setStatus(ProgressBarStatus.DOWNLOADING);
    await vi.advanceTimersByTimeAsync(30000);
    const outcome = await promise;
    expect(outcome).toEqual({ kind: 'completed' });
    expect(resolveSpy).toHaveBeenCalledTimes(2);
  });
});
