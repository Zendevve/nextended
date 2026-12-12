import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { UpdateRevisionModalComponent } from '../../src/content/modules/collections/components/updateRevisionModal';
import { GraphQLClient } from '../../src/content/modules/graphQLClient';
import {
  CollectionModFile,
  CollectionRevisionData,
  CollectionRevisionMetadata
} from '../../src/common/types';

const DOMAIN = 'skyrim';
const SLUG = 'test-collection';

const makeMod = (
  fileId: number,
  fileName: string,
  modName: string,
  version: string,
  sizeKb = 1024
): CollectionModFile => ({
  fileId,
  optional: false,
  file: {
    fileId,
    name: fileName,
    uri: fileName.toLowerCase().replace(/[^a-z0-9.]+/g, '-'),
    size: sizeKb,
    version,
    date: 1700000000000,
    mod: {
      modId: fileId + 500,
      name: modName,
      version: '1.0',
      adult: false,
      game: { id: 1, domainName: DOMAIN }
    }
  }
});

const revision = (revisionNumber: number): CollectionRevisionMetadata => ({
  id: `rev-${revisionNumber}`,
  revisionNumber,
  revisionStatus: 'published',
  totalSize: revisionNumber * 1048576,
  modCount: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  adultContent: false
});

const REVISIONS = [revision(1), revision(2), revision(3)];

const dataOf = (...mods: CollectionModFile[]): CollectionRevisionData => ({
  externalResources: [],
  modFiles: mods
});

const flushAsync = async (): Promise<void> => {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await Promise.resolve();
};

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const makeModal = async (
  _currentMods: CollectionModFile[] = []
): Promise<{ modal: UpdateRevisionModalComponent; onDownloadDiff: ReturnType<typeof vi.fn> }> => {
  void _currentMods;
  const onDownloadDiff = vi.fn();
  const modal = new UpdateRevisionModalComponent(DOMAIN, SLUG, onDownloadDiff);
  await modal.open();
  return { modal, onDownloadDiff };
};

const setRevisionPair = async (
  modal: UpdateRevisionModalComponent,
  current: string,
  target: string
): Promise<void> => {
  const currentSelect = modal.element.querySelector<HTMLSelectElement>('#currRevSelect')!;
  const targetSelect = modal.element.querySelector<HTMLSelectElement>('#targetRevSelect')!;
  currentSelect.value = current;
  targetSelect.value = target;
  targetSelect.dispatchEvent(new Event('change', { bubbles: true }));
  await flushAsync();
  await flushAsync();
};

const downloadButton = (modal: UpdateRevisionModalComponent): HTMLButtonElement =>
  modal.element.querySelector<HTMLButtonElement>('#confirmUpdateBtn')!;

const retryButton = (modal: UpdateRevisionModalComponent): HTMLButtonElement | undefined =>
  Array.from(modal.element.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
    /retry/i.test(b.textContent || '')
  );

describe('UpdateRevisionModalComponent', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a named error with retry when loading revisions fails, instead of a bare placeholder', async () => {
    vi.spyOn(GraphQLClient, 'fetchCollectionRevisions').mockResolvedValue(null);

    const { modal } = await makeModal();
    expect(modal.element.textContent).toMatch(/could not load/i);
    expect(modal.element.textContent).toMatch(/revisions/i);
    const retry = retryButton(modal);
    expect(retry, 'retry action for a failed revision load').toBeDefined();
    expect(retry!.hidden).toBe(false);
    expect(downloadButton(modal).disabled).toBe(true);
    expect(modal.element.querySelector('#currRevSelect')!.textContent).not.toContain('Rev 1');
  });

  it('shows the same named load error when the revisions request rejects', async () => {
    vi.spyOn(GraphQLClient, 'fetchCollectionRevisions').mockRejectedValue(new Error('network down'));

    const { modal } = await makeModal();
    expect(modal.element.textContent).toMatch(/could not load/i);
    expect(retryButton(modal)?.hidden).toBe(false);
  });

  it('recovers through retry after a failed revision load', async () => {
    const fetchRevisions = vi
      .spyOn(GraphQLClient, 'fetchCollectionRevisions')
      .mockResolvedValueOnce(null)
      .mockResolvedValue(REVISIONS);

    const { modal } = await makeModal();
    const retry = retryButton(modal)!;
    expect(retry).toBeDefined();
    retry.click();
    await flushAsync();
    await flushAsync();

    expect(fetchRevisions).toHaveBeenCalledTimes(2);
    expect(modal.element.querySelector('#currRevSelect')!.textContent).toContain('Rev 1');
    expect(modal.element.textContent).not.toMatch(/could not load/i);
    const retryAfter = retryButton(modal);
    expect(retryAfter === undefined || retryAfter.hidden).toBe(true);
  });

  it('shows a named fetch error with retry and does not present current mods as fetched data', async () => {
    vi.spyOn(GraphQLClient, 'fetchCollectionRevisions').mockResolvedValue(REVISIONS);
    const base = makeMod(3001, 'Base.esp', 'Base Mod', '1.0');
    const currentOnly = makeMod(3009, 'Current Only.esp', 'Current Only Mod', '1.0');
    vi.spyOn(GraphQLClient, 'fetchCollectionMods').mockImplementation((_slug: string, rev: number | null | undefined) => {
      if (rev === 2) return Promise.resolve(null);
      return Promise.resolve(dataOf(base));
    });

    const { modal } = await makeModal([base, currentOnly]);
    await setRevisionPair(modal, '1', '2');

    expect(modal.element.textContent).toMatch(/could not fetch|failed to fetch/i);
    expect(retryButton(modal)?.hidden).toBe(false);
    expect(downloadButton(modal).disabled).toBe(true);
    expect(modal.element.textContent).not.toContain('Current Only Mod');
  });

  it('names the same-revision choice instead of fetching a meaningless comparison', async () => {
    vi.spyOn(GraphQLClient, 'fetchCollectionRevisions').mockResolvedValue(REVISIONS);
    const base = makeMod(3001, 'Base.esp', 'Base Mod', '1.0');
    vi.spyOn(GraphQLClient, 'fetchCollectionMods').mockResolvedValue(dataOf(base));

    const { modal } = await makeModal([base]);
    await setRevisionPair(modal, '1', '1');

    expect(modal.element.textContent).toMatch(/same revision/i);
    expect(downloadButton(modal).disabled).toBe(true);
  });

  it('names the no-differences outcome when two revisions contain the same files', async () => {
    vi.spyOn(GraphQLClient, 'fetchCollectionRevisions').mockResolvedValue(REVISIONS);
    const base = makeMod(3001, 'Base.esp', 'Base Mod', '1.0');
    vi.spyOn(GraphQLClient, 'fetchCollectionMods').mockResolvedValue(dataOf(base));

    const { modal } = await makeModal([base]);
    await setRevisionPair(modal, '1', '2');

    expect(modal.element.textContent).toMatch(/no differences/i);
    expect(downloadButton(modal).disabled).toBe(true);
  });

  it('ignores a stale diff response so it cannot overwrite the latest result or its downloads', async () => {
    vi.spyOn(GraphQLClient, 'fetchCollectionRevisions').mockResolvedValue(REVISIONS);
    const base = makeMod(3001, 'Base.esp', 'Base Mod', '1.0');
    const staleAdded = makeMod(3002, 'Stale.esp', 'Stale Added Mod', '1.0');
    const latestAdded = makeMod(3003, 'Latest.esp', 'Latest Added Mod', '1.0');
    const staleFetch = deferred<CollectionRevisionData | null>();

    vi.spyOn(GraphQLClient, 'fetchCollectionMods').mockImplementation((_slug: string, rev: number | null | undefined) => {
      if (rev === 2) return staleFetch.promise;
      if (rev === 3) return Promise.resolve(dataOf(base, latestAdded));
      return Promise.resolve(dataOf(base));
    });

    const { modal, onDownloadDiff } = await makeModal([base]);
    await setRevisionPair(modal, '1', '2');
    expect(downloadButton(modal).disabled).toBe(true);

    await setRevisionPair(modal, '1', '3');
    expect(modal.element.textContent).toContain('Latest Added Mod');
    expect(downloadButton(modal).disabled).toBe(false);

    staleFetch.resolve(dataOf(base, staleAdded));
    await flushAsync();
    await flushAsync();

    expect(modal.element.textContent).toContain('Latest Added Mod');
    expect(modal.element.textContent).not.toContain('Stale Added Mod');
    expect(downloadButton(modal).disabled).toBe(false);

    downloadButton(modal).click();
    expect(onDownloadDiff).toHaveBeenCalledTimes(1);
    const downloaded = onDownloadDiff.mock.calls[0][0] as CollectionModFile[];
    expect(downloaded.map((m) => m.fileId)).toEqual([3003]);
  });

  it('does not let a stale diff response enable download after the latest comparison found nothing', async () => {
    vi.spyOn(GraphQLClient, 'fetchCollectionRevisions').mockResolvedValue(REVISIONS);
    const base = makeMod(3001, 'Base.esp', 'Base Mod', '1.0');
    const staleAdded = makeMod(3002, 'Stale.esp', 'Stale Added Mod', '1.0');
    const staleFetch = deferred<CollectionRevisionData | null>();

    vi.spyOn(GraphQLClient, 'fetchCollectionMods').mockImplementation((_slug: string, rev: number | null | undefined) => {
      if (rev === 2) return staleFetch.promise;
      return Promise.resolve(dataOf(base));
    });

    const { modal } = await makeModal([base]);
    await setRevisionPair(modal, '1', '2');
    await setRevisionPair(modal, '1', '3');
    expect(modal.element.textContent).toMatch(/no differences/i);
    expect(downloadButton(modal).disabled).toBe(true);

    staleFetch.resolve(dataOf(base, staleAdded));
    await flushAsync();
    await flushAsync();

    expect(modal.element.textContent).not.toContain('Stale Added Mod');
    expect(downloadButton(modal).disabled).toBe(true);
  });

  it('renders a successful diff with added, updated, and removed names and enables download', async () => {
    vi.spyOn(GraphQLClient, 'fetchCollectionRevisions').mockResolvedValue(REVISIONS);
    const keptOld = makeMod(3001, 'Kept.esp', 'Kept Mod', '1.0');
    const removed = makeMod(3002, 'Removed.esp', 'Removed Mod', '1.0');
    const keptNew = makeMod(3001, 'Kept.esp', 'Kept Mod', '2.0');
    const added = makeMod(3003, 'Added.esp', 'Added Mod', '1.0');
    vi.spyOn(GraphQLClient, 'fetchCollectionMods').mockImplementation((_slug: string, rev: number | null | undefined) => {
      return Promise.resolve(rev === 2 ? dataOf(keptNew, added) : dataOf(keptOld, removed));
    });

    const { modal, onDownloadDiff } = await makeModal([keptOld, removed]);
    await setRevisionPair(modal, '1', '2');

    expect(modal.element.textContent).toContain('Added (1)');
    expect(modal.element.textContent).toContain('Added Mod');
    expect(modal.element.textContent).toContain('Updated (1)');
    expect(modal.element.textContent).toContain('Removed (1)');
    expect(modal.element.textContent).toContain('Removed Mod');
    expect(downloadButton(modal).disabled).toBe(false);

    downloadButton(modal).click();
    const downloaded = onDownloadDiff.mock.calls[0][0] as CollectionModFile[];
    expect(new Set(downloaded.map((m) => m.fileId))).toEqual(new Set([3001, 3003]));
  });

  it('recovers through retry after a failed diff fetch', async () => {
    vi.spyOn(GraphQLClient, 'fetchCollectionRevisions').mockResolvedValue(REVISIONS);
    const base = makeMod(3001, 'Base.esp', 'Base Mod', '1.0');
    const added = makeMod(3003, 'Added.esp', 'Added Mod', '1.0');
    let failedOnce = false;
    vi.spyOn(GraphQLClient, 'fetchCollectionMods').mockImplementation((_slug: string, rev: number | null | undefined) => {
      if (rev === 2 && !failedOnce) {
        failedOnce = true;
        return Promise.resolve(null);
      }
      return Promise.resolve(rev === 2 ? dataOf(base, added) : dataOf(base));
    });

    const { modal } = await makeModal([base]);
    await setRevisionPair(modal, '1', '2');
    expect(downloadButton(modal).disabled).toBe(true);

    const retry = retryButton(modal)!;
    expect(retry.hidden).toBe(false);
    retry.click();
    await flushAsync();
    await flushAsync();

    expect(modal.element.textContent).toContain('Added Mod');
    expect(downloadButton(modal).disabled).toBe(false);
  });

  it('renders diff names as wrapping text with the full name available as a supplement', async () => {
    vi.spyOn(GraphQLClient, 'fetchCollectionRevisions').mockResolvedValue(REVISIONS);
    const payload = '<img src="x" onerror="alert(1)">';
    const base = makeMod(3001, 'Base.esp', 'Base Mod', '1.0');
    const payloadMod = makeMod(3004, 'Payload.esp', payload, '1.0');
    vi.spyOn(GraphQLClient, 'fetchCollectionMods').mockImplementation((_slug: string, rev: number | null | undefined) => {
      return Promise.resolve(rev === 2 ? dataOf(base, payloadMod) : dataOf(base));
    });

    const { modal } = await makeModal([base]);
    await setRevisionPair(modal, '1', '2');

    expect(modal.element.textContent).toContain(payload);
    const diff = modal.element.querySelector('#diffContainer')!;
    expect(diff.querySelector('img')).toBeNull();
    const titled = Array.from(diff.querySelectorAll<HTMLElement>('[title]')).filter(
      (el) => el.getAttribute('title') === payload
    );
    expect(titled.length).toBeGreaterThan(0);
    expect(titled[0].className).not.toContain('truncate');
  });
});
