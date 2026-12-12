import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  SelectModsModalComponent,
  SelectionDocument
} from '../../src/content/modules/collections/components/selectModsModal';
import { CollectionModFile } from '../../src/common/types';

const GAME_DOMAIN = 'skyrim';
const COLLECTION_SLUG = 'test-collection';

const makeMod = (fileId: number, fileName: string, modName: string, sizeKb: number, optional: boolean): CollectionModFile => ({
  fileId,
  optional,
  file: {
    fileId,
    name: fileName,
    uri: fileName.toLowerCase().replace(/[^a-z0-9.]+/g, '-'),
    size: sizeKb,
    version: '1.2',
    date: 1700000000000,
    mod: {
      modId: fileId + 500,
      name: modName,
      version: '1.0',
      adult: false,
      game: { id: 1, domainName: GAME_DOMAIN }
    }
  }
});

const MODS: CollectionModFile[] = [
  makeMod(1001, 'Sword Pack.esp', 'Sword Pack', 2048, false),
  makeMod(1002, 'Extra Cloaks.esp', 'Extra Cloaks', 512, true),
  makeMod(1003, 'Bugfix Compilation.esp', 'Bugfix Compilation', 4096, false)
];

const makeModal = (): SelectModsModalComponent => {
  const modal = new SelectModsModalComponent(MODS, vi.fn());
  modal.open();
  return modal;
};

const checkbox = (modal: SelectModsModalComponent, fileId: number): HTMLInputElement => {
  const cb = modal.element.querySelector<HTMLInputElement>(`input[data-file-id="${fileId}"]`);
  expect(cb, `checkbox for file ${fileId}`).not.toBeNull();
  return cb!;
};

const statusOf = (modal: SelectModsModalComponent): HTMLElement =>
  modal.element.querySelector<HTMLElement>('#selectionStatus')!;

const countText = (modal: SelectModsModalComponent): string =>
  modal.element.querySelector<HTMLElement>('#selectedModsCount')!.textContent || '';

const clickButton = (modal: SelectModsModalComponent, selector: string): void => {
  modal.element.querySelector<HTMLButtonElement>(selector)!.click();
};

/** Stub the browser download plumbing so tests can read the exported blob and anchor. */
function captureExportDownload(): { anchors: HTMLAnchorElement[]; blobs: Blob[] } {
  const anchors: HTMLAnchorElement[] = [];
  const blobs: Blob[] = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
    blobs.push(blob as Blob);
    return 'blob:mock-url';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    anchors.push(this);
  });
  return { anchors, blobs };
}

/** Click "Import Selection", then feed `json` to the file picker it opened and run it. */
async function importJson(modal: SelectModsModalComponent, json: string): Promise<void> {
  const createdInputs: HTMLInputElement[] = [];
  const realCreateElement = document.createElement.bind(document);
  const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation(
    (tagName: string, options?: ElementCreationOptions) => {
      const el = realCreateElement(tagName, options);
      if (String(tagName).toLowerCase() === 'input') createdInputs.push(el as HTMLInputElement);
      return el;
    }
  );

  clickButton(modal, '#importSelectionBtn');
  createElementSpy.mockRestore();

  const picker = createdInputs[0];
  expect(picker, 'import opens a file picker').toBeDefined();
  expect(picker.type).toBe('file');
  expect(picker.accept).toBe('.json,application/json');

  const file = new File([json], 'selection.json', { type: 'application/json' });
  Object.defineProperty(picker, 'files', { value: [file], configurable: true });
  // The async change handler always ends in showStatus(), so the status element
  // mutating is the real completion signal — no wall-clock timer needed.
  // (Executor form: tsconfig's ES2022 lib predates Promise.withResolvers typings.)
  const status = statusOf(modal);
  let observer: MutationObserver | undefined;
  const settled = new Promise<void>((resolve) => {
    observer = new MutationObserver(() => resolve());
    observer.observe(status, { childList: true, characterData: true, subtree: true });
  });
  picker.dispatchEvent(new Event('change'));
  await settled;
  observer?.disconnect();
}

describe('SelectModsModalComponent', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.history.pushState({}, '', `/${GAME_DOMAIN}/collections/${COLLECTION_SLUG}`);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders every collection file as a checkbox row when opened', () => {
    const modal = makeModal();

    expect(document.body.contains(modal.element)).toBe(true);
    const boxes = modal.element.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(boxes.length).toBe(MODS.length);
    expect(countText(modal)).toBe('0 mods selected');
  });

  it('closes on Escape or a backdrop click', () => {
    const backdropModal = makeModal();
    backdropModal.element.click();
    expect(document.body.contains(backdropModal.element)).toBe(false);

    const escapeModal = makeModal();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.body.contains(escapeModal.element)).toBe(false);
  });

  describe('export selection', () => {
    it('downloads JSON describing exactly the checked files', async () => {
      const modal = makeModal();
      checkbox(modal, 1001).checked = true;
      checkbox(modal, 1003).checked = true;

      const { anchors, blobs } = captureExportDownload();
      clickButton(modal, '#exportSelectionBtn');

      expect(blobs.length).toBe(1);
      expect(anchors.length).toBe(1);
      expect(blobs[0].type).toBe('application/json');

      const doc: SelectionDocument = JSON.parse(await blobs[0].text());
      expect(doc.version).toBe(1);
      expect(doc.gameDomain).toBe(GAME_DOMAIN);
      expect(doc.collectionSlug).toBe(COLLECTION_SLUG);
      expect(doc.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
      expect(doc.files.map((f) => f.fileId)).toEqual([1001, 1003]);
      expect(doc.files[0]).toMatchObject({
        modId: 1501,
        modName: 'Sword Pack',
        fileName: 'Sword Pack.esp',
        sizeKb: 2048,
        optional: false
      });
      expect(doc.files[1]).toMatchObject({ modName: 'Bugfix Compilation', sizeKb: 4096, optional: false });

      expect(statusOf(modal).textContent).toContain('Exported 2 selected files');
    });

    it('names the download after game domain, collection slug, and timestamp', () => {
      const modal = makeModal();
      checkbox(modal, 1002).checked = true;

      const { anchors } = captureExportDownload();
      clickButton(modal, '#exportSelectionBtn');

      expect(anchors[0].download).toMatch(
        new RegExp(
          `^nextended-selection_${GAME_DOMAIN}_${COLLECTION_SLUG}_\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2}\\.json$`
        )
      );
    });
  });

  describe('import selection', () => {
    it('round-trips a selection from export into a fresh modal', async () => {
      const source = makeModal();
      checkbox(source, 1001).checked = true;
      checkbox(source, 1002).checked = true;

      const { blobs } = captureExportDownload();
      clickButton(source, '#exportSelectionBtn');
      const exportedJson = await blobs[0].text();

      const target = makeModal();
      checkbox(target, 1003).checked = true; // stale pre-selection is replaced, not merged
      await importJson(target, exportedJson);

      expect(checkbox(target, 1001).checked).toBe(true);
      expect(checkbox(target, 1002).checked).toBe(true);
      expect(checkbox(target, 1003).checked).toBe(false);
      expect(countText(target)).toBe('2 mods selected');
    });

    it('checks only matching entries and ignores ones not in the current collection', async () => {
      const modal = makeModal();
      const foreignDocument = {
        version: 1,
        gameDomain: GAME_DOMAIN,
        collectionSlug: 'some-other-collection',
        exportedAt: '2026-09-21T00:00:00.000Z',
        files: [
          {
            fileId: 1003,
            modId: 1503,
            modName: 'Bugfix Compilation',
            fileName: 'Bugfix Compilation.esp',
            sizeKb: 4096,
            optional: false
          },
          {
            fileId: 9999,
            modId: 9499,
            modName: 'Not In This Collection',
            fileName: 'not-here.esp',
            sizeKb: 1,
            optional: true
          },
          { modName: 'Entry without a numeric fileId' }
        ]
      };

      await importJson(modal, JSON.stringify(foreignDocument));

      expect(checkbox(modal, 1001).checked).toBe(false);
      expect(checkbox(modal, 1002).checked).toBe(false);
      expect(checkbox(modal, 1003).checked).toBe(true);
      expect(countText(modal)).toBe('1 mods selected');

      const status = statusOf(modal);
      expect(status.classList.contains('hidden')).toBe(false);
      expect(status.textContent).toContain('1 file checked');
      expect(status.textContent).toContain('ignored');
    });

    it('shows a visible error for malformed JSON instead of throwing', async () => {
      const modal = makeModal();
      checkbox(modal, 1001).checked = true;

      await importJson(modal, 'definitely not json {{{');

      const status = statusOf(modal);
      expect(status.classList.contains('hidden')).toBe(false);
      expect(status.classList.contains('text-red-400')).toBe(true);
      expect(status.textContent).toContain('Import failed');
      // The in-progress selection is left untouched.
      expect(checkbox(modal, 1001).checked).toBe(true);
      expect(checkbox(modal, 1002).checked).toBe(false);
    });

    it('shows a visible error for JSON that is not a selection document', async () => {
      const modal = makeModal();

      await importJson(modal, JSON.stringify({ hello: 'world' }));
      expect(statusOf(modal).textContent).toContain('Import failed');
      expect(statusOf(modal).classList.contains('hidden')).toBe(false);

      await importJson(modal, '"just a json string"');
      expect(statusOf(modal).textContent).toContain('Import failed');
    });
  });

  describe('selection state, ranges, and focus', () => {
    const flushAsync = async (): Promise<void> => {
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
    };

    const toggleTo = (modal: SelectModsModalComponent, fileId: number, checked: boolean): void => {
      const cb = checkbox(modal, fileId);
      cb.checked = checked;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    };

    // A dispatched click activates the checkbox in the test DOM (toggles, then
    // fires click and change), which mirrors a trusted browser click.
    const shiftClick = (modal: SelectModsModalComponent, fileId: number): void => {
      const cb = checkbox(modal, fileId);
      cb.focus();
      cb.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
    };

    const pressSpace = async (
      modal: SelectModsModalComponent,
      fileId: number,
      shiftKey: boolean
    ): Promise<void> => {
      const cb = checkbox(modal, fileId);
      cb.focus();
      cb.dispatchEvent(
        new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true, shiftKey })
      );
      cb.dispatchEvent(
        new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true, cancelable: true, shiftKey })
      );
      await flushAsync();
    };

    const setSearch = (modal: SelectModsModalComponent, value: string): HTMLInputElement => {
      const input = modal.element.querySelector<HTMLInputElement>('#searchModsInput')!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return input;
    };

    const setSort = (modal: SelectModsModalComponent, value: string): HTMLSelectElement => {
      const select = modal.element.querySelector<HTMLSelectElement>('#sortModsSelect')!;
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return select;
    };

    const sizeText = (modal: SelectModsModalComponent): string =>
      modal.element.querySelector<HTMLElement>('#selectedModsSize')!.textContent || '';

    const makeCustomModal = (
      mods: CollectionModFile[],
      initialSelectedIds?: number[]
    ): { modal: SelectModsModalComponent; onDownloadSelected: ReturnType<typeof vi.fn> } => {
      const onDownloadSelected = vi.fn();
      const modal =
        initialSelectedIds === undefined
          ? new SelectModsModalComponent(mods, onDownloadSelected)
          : new SelectModsModalComponent(mods, onDownloadSelected, initialSelectedIds);
      modal.open();
      return { modal, onDownloadSelected };
    };

    const customMods = (): CollectionModFile[] => [
      makeMod(2001, 'Alpha.esp', 'Alpha', 1024, false),
      makeMod(2002, 'Bravo.esp', 'Bravo', 1024, false),
      makeMod(2003, 'Charlie.esp', 'Charlie', 1024, false),
      makeMod(2004, 'Delta.esp', 'Delta', 1024, false),
      makeMod(2005, 'Echo.esp', 'Echo', 1024, false)
    ];

    it('keeps selection, count, and size while searching and sorting', () => {
      const modal = makeModal();
      toggleTo(modal, 1001, true);
      toggleTo(modal, 1003, true);
      expect(countText(modal)).toBe('2 mods selected');
      expect(sizeText(modal)).toBe('6.00 MB');

      setSearch(modal, 'Sword');
      expect(checkbox(modal, 1001).checked).toBe(true);
      expect(countText(modal)).toBe('2 mods selected');
      expect(sizeText(modal)).toBe('6.00 MB');

      setSearch(modal, '');
      expect(checkbox(modal, 1001).checked).toBe(true);
      expect(checkbox(modal, 1003).checked).toBe(true);

      setSort(modal, 'size_desc');
      expect(checkbox(modal, 1001).checked).toBe(true);
      expect(checkbox(modal, 1003).checked).toBe(true);
      expect(countText(modal)).toBe('2 mods selected');
    });

    it('exports and downloads selections that are currently filtered out of view', () => {
      const { modal, onDownloadSelected } = makeCustomModal(MODS);
      toggleTo(modal, 1001, true);
      toggleTo(modal, 1003, true);
      setSearch(modal, 'Sword');

      const { blobs } = captureExportDownload();
      clickButton(modal, '#exportSelectionBtn');
      return blobs[0].text().then((text) => {
        const doc = JSON.parse(text) as SelectionDocument;
        expect(doc.files.map((f) => f.fileId)).toEqual([1001, 1003]);

        setSearch(modal, 'Sword');
        clickButton(modal, '#confirmDownloadBtn');
        expect(onDownloadSelected).toHaveBeenCalledTimes(1);
        const downloaded = onDownloadSelected.mock.calls[0][0] as CollectionModFile[];
        expect(downloaded.map((m) => m.fileId)).toEqual([1001, 1003]);
      });
    });

    it('selects a contiguous range with Shift+click and restores focus to the anchor row', () => {
      const { modal } = makeCustomModal(customMods());
      toggleTo(modal, 2001, true);

      shiftClick(modal, 2004);
      expect(checkbox(modal, 2001).checked).toBe(true);
      expect(checkbox(modal, 2002).checked).toBe(true);
      expect(checkbox(modal, 2003).checked).toBe(true);
      expect(checkbox(modal, 2004).checked).toBe(true);
      expect(checkbox(modal, 2005).checked).toBe(false);
      expect(countText(modal)).toBe('4 mods selected');
      expect(document.activeElement).toBe(checkbox(modal, 2001));

      // Toggling the endpoint off turns the whole anchored range off.
      shiftClick(modal, 2002);
      expect(checkbox(modal, 2001).checked).toBe(false);
      expect(checkbox(modal, 2002).checked).toBe(false);
      expect(checkbox(modal, 2003).checked).toBe(true);
      expect(checkbox(modal, 2004).checked).toBe(true);
      expect(countText(modal)).toBe('2 mods selected');
      expect(document.activeElement).toBe(checkbox(modal, 2001));
    });

    it('selects a contiguous range by keyboard only, including Shift+Space', async () => {
      const { modal } = makeCustomModal(customMods());

      await pressSpace(modal, 2001, false);
      expect(checkbox(modal, 2001).checked).toBe(true);

      await pressSpace(modal, 2003, true);
      expect(checkbox(modal, 2001).checked).toBe(true);
      expect(checkbox(modal, 2002).checked).toBe(true);
      expect(checkbox(modal, 2003).checked).toBe(true);
      expect(checkbox(modal, 2004).checked).toBe(false);
      expect(checkbox(modal, 2005).checked).toBe(false);
      expect(countText(modal)).toBe('3 mods selected');
      expect(document.activeElement).toBe(checkbox(modal, 2001));
    });

    it('resets the range anchor when the view changes by search', () => {
      const { modal } = makeCustomModal(customMods());
      toggleTo(modal, 2001, true);

      setSearch(modal, 'a');
      setSearch(modal, '');

      shiftClick(modal, 2003);
      expect(checkbox(modal, 2001).checked).toBe(true);
      expect(checkbox(modal, 2002).checked).toBe(false);
      expect(checkbox(modal, 2003).checked).toBe(true);
      expect(countText(modal)).toBe('2 mods selected');
    });

    it('imports into the full selection even when a filter hides matching rows', async () => {
      const modal = makeModal();
      setSearch(modal, 'Sword');

      const doc: SelectionDocument = {
        version: 1,
        gameDomain: GAME_DOMAIN,
        collectionSlug: COLLECTION_SLUG,
        exportedAt: '2026-09-21T00:00:00.000Z',
        files: [1001, 1002, 1003].map((fileId) => {
          const mod = MODS.find((m) => m.fileId === fileId)!;
          return {
            fileId,
            modId: mod.file.mod.modId,
            modName: mod.file.mod.name,
            fileName: mod.file.name,
            sizeKb: mod.file.size,
            optional: mod.optional
          };
        })
      };
      await importJson(modal, JSON.stringify(doc));

      expect(countText(modal)).toBe('3 mods selected');
      expect(statusOf(modal).textContent).toContain('3 files checked');

      setSearch(modal, '');
      expect(checkbox(modal, 1001).checked).toBe(true);
      expect(checkbox(modal, 1002).checked).toBe(true);
      expect(checkbox(modal, 1003).checked).toBe(true);
    });

    it('leaves the full selection untouched when an import is malformed', async () => {
      const modal = makeModal();
      toggleTo(modal, 1001, true);
      setSearch(modal, 'Sword');

      await importJson(modal, 'definitely not json {{{');
      expect(statusOf(modal).textContent).toContain('Import failed');

      setSearch(modal, '');
      expect(checkbox(modal, 1001).checked).toBe(true);
      expect(countText(modal)).toBe('1 mods selected');
    });

    it('labels bulk actions for the shown rows while filtered and keeps off-view selections', () => {
      const modal = makeModal();
      toggleTo(modal, 1002, true);

      setSearch(modal, 'Sword');
      const selectAll = modal.element.querySelector<HTMLButtonElement>('#selectAllBtn')!;
      const deselectAll = modal.element.querySelector<HTMLButtonElement>('#deselectAllBtn')!;
      expect(selectAll.textContent).toMatch(/select all shown/i);
      expect(deselectAll.textContent).toMatch(/deselect all shown/i);

      selectAll.click();
      expect(countText(modal)).toBe('2 mods selected');

      deselectAll.click();
      expect(countText(modal)).toBe('1 mods selected');

      setSearch(modal, '');
      expect(checkbox(modal, 1002).checked).toBe(true);
      expect(checkbox(modal, 1001).checked).toBe(false);
      expect(modal.element.querySelector('#selectAllBtn')!.textContent).toMatch(/select all/i);
      expect(modal.element.querySelector('#selectAllBtn')!.textContent).not.toMatch(/shown/i);
    });

    it('shows an inline empty result with a clear action instead of a blank list', () => {
      const modal = makeModal();
      setSearch(modal, 'no-such-mod-anywhere');

      expect(modal.element.querySelectorAll('input[type="checkbox"]').length).toBe(0);
      expect(modal.element.textContent).toMatch(/no mods match/i);
      const clear = Array.from(modal.element.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        /clear search/i.test(b.textContent || '')
      );
      expect(clear, 'clear-search action').toBeDefined();

      clear!.click();
      const search = modal.element.querySelector<HTMLInputElement>('#searchModsInput')!;
      expect(search.value).toBe('');
      expect(modal.element.querySelectorAll('input[type="checkbox"]').length).toBe(MODS.length);
      expect(document.activeElement).toBe(search);
    });

    it('never moves focus out of the search box while typing or the sort control while sorting', () => {
      const modal = makeModal();
      const search = modal.element.querySelector<HTMLInputElement>('#searchModsInput')!;
      search.focus();
      for (const ch of 'sword') {
        search.value += ch;
        search.dispatchEvent(new Event('input', { bubbles: true }));
        expect(document.activeElement).toBe(search);
      }
      expect(search.value).toBe('sword');
      expect(checkbox(modal, 1001).checked).toBe(false);

      const sort = setSort(modal, 'size_asc');
      sort.focus();
      sort.value = 'size_desc';
      sort.dispatchEvent(new Event('change', { bubbles: true }));
      expect(document.activeElement).toBe(sort);
    });

    it('restores row focus to the same mod, or the nearest remaining row, after a rebuild', () => {
      const modal = makeModal();
      checkbox(modal, 1002).focus();
      setSearch(modal, 'Extra');
      expect(document.activeElement).toBe(checkbox(modal, 1002));

      const other = makeModal();
      checkbox(other, 1003).focus();
      setSearch(other, 'Sword');
      expect(document.activeElement).toBe(checkbox(other, 1001));
    });

    it('starts from caller-provided selected ids when given', () => {
      const { modal } = makeCustomModal(MODS, [1001, 1003]);
      expect(checkbox(modal, 1001).checked).toBe(true);
      expect(checkbox(modal, 1002).checked).toBe(false);
      expect(checkbox(modal, 1003).checked).toBe(true);
      expect(countText(modal)).toBe('2 mods selected');
      expect(sizeText(modal)).toBe('6.00 MB');
    });

    it('gives the search and sort controls accessible names', () => {
      const modal = makeModal();
      const accessibleName = (controlSelector: string, labelFor: string): string => {
        const control = modal.element.querySelector(controlSelector)!;
        return (
          control.getAttribute('aria-label') ||
          modal.element.querySelector(`label[for="${labelFor}"]`)?.textContent ||
          ''
        );
      };
      expect(accessibleName('#searchModsInput', 'searchModsInput')).toMatch(/search/i);
      expect(accessibleName('#sortModsSelect', 'sortModsSelect')).toMatch(/sort/i);
    });

    it('renders mod and file names as text that wraps, with the full name available as a supplement', () => {
      const modPayload = '<img src="x" onerror="alert(1)">';
      const filePayload = '<svg onload="alert(2)">';
      const payloadMods = [
        makeMod(2001, `${filePayload} Alpha.esp`, modPayload, 1024, false),
        makeMod(2002, 'Bravo.esp', 'Bravo', 1024, false)
      ];
      const { modal } = makeCustomModal(payloadMods);
      const row = checkbox(modal, 2001).closest('label')!;
      expect(row.textContent).toContain(modPayload);
      expect(row.textContent).toContain(filePayload);
      expect(row.querySelector('img')).toBeNull();
      expect(row.querySelector('svg')).toBeNull();

      const titled = Array.from(row.querySelectorAll<HTMLSpanElement>('span')).filter(
        (s) => s.getAttribute('title') === modPayload
      );
      expect(titled.length).toBeGreaterThan(0);
      expect(titled[0].className).not.toContain('truncate');
    });
  });
});
