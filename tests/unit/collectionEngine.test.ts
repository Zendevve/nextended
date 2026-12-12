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

    await engine.startBatchDownload(mods, { source: 'mandatory', historyTier: 'mandatory' });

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

    await engine.startBatchDownload(mods, { source: 'mandatory', historyTier: 'mandatory' });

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

    await engine.startBatchDownload(mods, {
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

    await engine.startBatchDownload(mods, { source: 'select', historyTier: null });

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

    await engine.startBatchDownload(mods, { source: 'mandatory', historyTier: 'mandatory' });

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

    await engine.startBatchDownload(mods, { source: 'mandatory', historyTier: 'mandatory' });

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

    await engine.startBatchDownload(mods, { source: 'mandatory', historyTier: 'mandatory' });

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

    await engine.startBatchDownload(mods, { source: 'mandatory', historyTier: 'mandatory' });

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

    await engine.startBatchDownload(mods, { source: 'select', historyTier: null });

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

    await engine.startBatchDownload(mods, {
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
    expect(release).not.toBeNull();

    await engine.startBatchDownload(mods, { source: 'all', historyTier: 'all' });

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
