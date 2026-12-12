import { CollectionModFile } from '../../../../common/types';
import { Logger } from '../../../../common/logger';
import { escapeHtml } from '../utils/escapeHtml';
import { openDialog, DialogHandle } from './dialogHost';

/** A single checked file as serialized into a selection JSON document. */
export interface SelectionFileEntry {
  fileId: number;
  modId: number;
  modName: string;
  fileName: string;
  sizeKb: number;
  optional: boolean;
}

/**
 * Document written by "Export Selection" and read back by "Import Selection".
 * Self-describing so a saved selection stays portable and inspectable.
 */
export interface SelectionDocument {
  version: number;
  gameDomain: string;
  collectionSlug: string;
  exportedAt: string;
  files: SelectionFileEntry[];
}

const SELECTION_VERSION = 1;

export class SelectModsModalComponent {
  element: HTMLElement;
  private mods: CollectionModFile[];
  private onDownloadSelected: (selected: CollectionModFile[]) => void;
  private gameDomain: string;
  private collectionSlug: string;

  private modsListContainer!: HTMLElement;
  private selectedCountEl!: HTMLElement;
  private totalSizeEl!: HTMLElement;
  private searchInput!: HTMLInputElement;
  private sortSelect!: HTMLSelectElement;
  private statusEl!: HTMLElement;
  private selectAllBtn!: HTMLButtonElement;
  private deselectAllBtn!: HTMLButtonElement;
  private emptyStateEl!: HTMLElement;
  private dialog: DialogHandle<unknown> | null = null;

  /** Selected file ids; the single source of truth, independent of which rows are rendered. */
  private selectedIds: Set<number>;
  /** Rows currently rendered, in display order. Range selection applies within this list. */
  private currentView: CollectionModFile[] = [];
  /** File id where the last plain toggle happened; a shifted toggle extends from here. */
  private anchorFileId: number | null = null;
  private pendingClickIntent: { fileId: number; shiftKey: boolean; checkedAfter: boolean | null } | null = null;
  private pendingKeyboardIntent: { fileId: number; shiftKey: boolean; checkedBefore: boolean } | null = null;
  private keyboardAppliedToggle: {
    fileId: number;
    checked: boolean;
    shiftKey: boolean;
    record: object;
  } | null = null;

  constructor(
    mods: CollectionModFile[],
    onDownloadSelected: (selected: CollectionModFile[]) => void,
    initialSelectedIds?: Iterable<number>
  ) {
    this.mods = mods;
    this.onDownloadSelected = onDownloadSelected;
    this.selectedIds = new Set(initialSelectedIds ?? []);
    this.gameDomain = this.deriveGameDomain();
    this.collectionSlug = this.deriveCollectionSlug();

    this.element = document.createElement('div');
    this.element.className = 'nextended-modal fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4';
    this.renderInitialHTML();
  }

  /** Prefer the mod data; collection pages live at /{gameDomain}/collections/{slug}. */
  private deriveGameDomain(): string {
    const fromMod = this.mods[0]?.file.mod.game.domainName;
    if (fromMod) return fromMod;
    const segments = window.location.pathname.split('/').filter(Boolean);
    if (segments.length >= 3 && segments[1] === 'collections') return segments[0];
    return 'unknown-game';
  }

  private deriveCollectionSlug(): string {
    const segments = window.location.pathname.split('/').filter(Boolean);
    if (segments.length >= 3 && segments[1] === 'collections') return segments[2];
    return 'collection';
  }

  private formatSize(kb: number): string {
    const mb = kb / 1024;
    return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(2)} MB`;
  }

  private renderInitialHTML() {
    this.element.innerHTML = `
      <div class="bg-surface-mid p-4 rounded-lg flex flex-col w-full max-w-4xl text-white" style="max-height: 90vh;">
        <div class="flex justify-between items-center mb-3">
          <h2 class="font-montserrat font-semibold text-base uppercase">Select Mods to Download</h2>
          <div class="flex items-center gap-2">
            <span class="px-2 py-1 bg-primary-moderate rounded-full text-xs" id="selectedModsCount">0 mods selected</span>
            <span class="px-2 py-1 bg-surface-low border border-neutral-moderate rounded-full text-xs" id="selectedModsSize">0.00 MB</span>
          </div>
        </div>

        <div class="flex gap-2 mb-3 nextended-select-controls">
          <label for="searchModsInput" class="nextended-select-control-label">Search mods</label>
          <input type="search" id="searchModsInput" aria-label="Search mods" placeholder="Search mods..." class="p-1 rounded bg-surface-low border border-neutral-moderate text-white flex-1 text-sm">
          <label for="sortModsSelect" class="nextended-select-control-label">Sort mods</label>
          <select id="sortModsSelect" aria-label="Sort mods" class="p-1 rounded bg-surface-low border border-neutral-moderate text-white text-sm">
            <option value="name_asc">Mod Name (A-Z)</option>
            <option value="name_desc">Mod Name (Z-A)</option>
            <option value="size_desc">Size (Largest)</option>
            <option value="size_asc">Size (Smallest)</option>
          </select>
        </div>

        <div class="flex flex-wrap items-center gap-2 mb-3">
          <button class="px-2 py-1 bg-surface-low border border-neutral-moderate rounded text-xs hover:text-white" id="selectAllBtn">Select All</button>
          <button class="px-2 py-1 bg-surface-low border border-neutral-moderate rounded text-xs hover:text-white" id="deselectAllBtn">Deselect All</button>
          <span class="flex-1"></span>
          <button class="px-2 py-1 bg-surface-low border border-neutral-moderate rounded text-xs hover:text-white" id="importSelectionBtn">Import Selection</button>
          <button class="px-2 py-1 bg-surface-low border border-neutral-moderate rounded text-xs hover:text-white" id="exportSelectionBtn">Export Selection</button>
        </div>

        <div class="flex-1 overflow-y-auto border border-neutral-moderate/40 rounded p-2 flex flex-col gap-1 mb-3" id="modsListContainer">
        </div>

        <div class="nextended-select-empty" id="noModsResults" role="status" hidden>
          <span>No mods match your search.</span>
          <button type="button" class="px-2 py-1 bg-surface-low border border-neutral-moderate rounded text-xs hover:text-white" id="clearSearchBtn">Clear search</button>
        </div>

        <div class="hidden text-xs mb-3" id="selectionStatus" role="status"></div>

        <div class="flex justify-end gap-2">
          <button class="px-3 py-1 bg-surface-low border border-neutral-moderate rounded text-sm hover:text-white" id="cancelModalBtn">Cancel</button>
          <button class="px-3 py-1 bg-primary-moderate text-white rounded text-sm hover:bg-primary-strong font-semibold" id="confirmDownloadBtn">Download Selected</button>
        </div>
      </div>
    `;

    this.modsListContainer = this.element.querySelector('#modsListContainer') as HTMLElement;
    this.selectedCountEl = this.element.querySelector('#selectedModsCount') as HTMLElement;
    this.totalSizeEl = this.element.querySelector('#selectedModsSize') as HTMLElement;
    this.searchInput = this.element.querySelector('#searchModsInput') as HTMLInputElement;
    this.sortSelect = this.element.querySelector('#sortModsSelect') as HTMLSelectElement;
    this.statusEl = this.element.querySelector('#selectionStatus') as HTMLElement;
    this.selectAllBtn = this.element.querySelector('#selectAllBtn') as HTMLButtonElement;
    this.deselectAllBtn = this.element.querySelector('#deselectAllBtn') as HTMLButtonElement;
    this.emptyStateEl = this.element.querySelector('#noModsResults') as HTMLElement;

    this.searchInput.addEventListener('input', () => this.filterAndSort());
    this.sortSelect.addEventListener('change', () => this.filterAndSort());

    this.element.querySelector('#clearSearchBtn')?.addEventListener('click', () => {
      this.searchInput.value = '';
      this.filterAndSort();
      this.searchInput.focus();
    });

    this.modsListContainer.addEventListener('click', (event) => this.onRowClick(event));
    this.modsListContainer.addEventListener('change', (event) => this.onRowChange(event));
    this.modsListContainer.addEventListener('keydown', (event) => this.onRowKeyDown(event));
    this.modsListContainer.addEventListener('keyup', (event) => this.onRowKeyUp(event));
    this.modsListContainer.addEventListener('focusout', (event) => this.onRowFocusOut(event));

    this.selectAllBtn?.addEventListener('click', () => {
      for (const mod of this.currentView) {
        this.selectedIds.add(mod.fileId);
        const cb = this.checkboxFor(mod.fileId);
        if (cb) cb.checked = true;
      }
      this.updateSelectedCount();
    });

    this.deselectAllBtn?.addEventListener('click', () => {
      for (const mod of this.currentView) {
        this.selectedIds.delete(mod.fileId);
        const cb = this.checkboxFor(mod.fileId);
        if (cb) cb.checked = false;
      }
      this.updateSelectedCount();
    });

    this.element.querySelector('#exportSelectionBtn')?.addEventListener('click', () => this.exportSelection());
    this.element.querySelector('#importSelectionBtn')?.addEventListener('click', () => this.importSelection());

    this.element.querySelector('#cancelModalBtn')?.addEventListener('click', () => this.close());
    this.element.querySelector('#confirmDownloadBtn')?.addEventListener('click', () => {
      const selectedMods = this.getSelectedMods();
      this.close();
      this.onDownloadSelected(selectedMods);
    });

    this.filterAndSort();
  }

  private filterAndSort() {
    // Adopt any rendered checkbox state into the set before the rows are rebuilt,
    // so state set on the visible rows is never lost by a re-render.
    this.syncVisibleDomToSet();
    // A new view starts a fresh range anchor.
    this.anchorFileId = null;
    this.pendingClickIntent = null;
    this.pendingKeyboardIntent = null;

    const q = this.searchInput.value.toLowerCase();
    const filtered = this.mods.filter(
      (m) => m.file.mod.name.toLowerCase().includes(q) || m.file.name.toLowerCase().includes(q)
    );

    const sort = this.sortSelect.value;
    if (sort === 'name_asc') filtered.sort((a, b) => a.file.mod.name.localeCompare(b.file.mod.name));
    if (sort === 'name_desc') filtered.sort((a, b) => b.file.mod.name.localeCompare(a.file.mod.name));
    if (sort === 'size_desc') filtered.sort((a, b) => b.file.size - a.file.size);
    if (sort === 'size_asc') filtered.sort((a, b) => a.file.size - b.file.size);

    this.renderModList(filtered);
  }

  private checkboxFor(fileId: number): HTMLInputElement | null {
    return this.modsListContainer.querySelector<HTMLInputElement>(`input[data-file-id="${fileId}"]`);
  }

  private syncVisibleDomToSet(): void {
    this.modsListContainer
      .querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
      .forEach((cb) => {
        const fileId = Number.parseInt(cb.dataset.fileId || '0', 10);
        if (!fileId) return;
        if (cb.checked) this.selectedIds.add(fileId);
        else this.selectedIds.delete(fileId);
      });
  }

  private updateBulkActionLabels(): void {
    const filtered = this.searchInput.value !== '';
    if (this.selectAllBtn) this.selectAllBtn.textContent = filtered ? 'Select all shown' : 'Select All';
    if (this.deselectAllBtn) this.deselectAllBtn.textContent = filtered ? 'Deselect all shown' : 'Deselect All';
  }

  private focusCheckbox(fileId: number): void {
    const cb = this.checkboxFor(fileId);
    if (!cb) return;
    try {
      cb.focus({ preventScroll: true });
    } catch {
      cb.focus();
    }
  }

  private captureFocusedRow(): { fileId: number; index: number } | null {
    const active = document.activeElement;
    if (!(active instanceof HTMLInputElement) || !this.modsListContainer.contains(active)) return null;
    const fileId = Number.parseInt(active.dataset.fileId || '0', 10);
    if (!fileId) return null;
    const boxes = Array.from(
      this.modsListContainer.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
    );
    const index = boxes.indexOf(active);
    return index >= 0 ? { fileId, index } : null;
  }

  private restoreFocusedRow(captured: { fileId: number; index: number } | null): void {
    if (!captured) return;
    if (this.currentView.some((m) => m.fileId === captured.fileId)) {
      this.focusCheckbox(captured.fileId);
      return;
    }
    if (this.currentView.length === 0) {
      const clearBtn = this.element.querySelector<HTMLButtonElement>('#clearSearchBtn');
      if (clearBtn) clearBtn.focus();
      return;
    }
    const nearest = this.currentView[Math.min(captured.index, this.currentView.length - 1)];
    this.focusCheckbox(nearest.fileId);
  }

  private renderModList(mods: CollectionModFile[]) {
    const focusedRow = this.captureFocusedRow();
    this.currentView = mods;
    this.modsListContainer.innerHTML = '';
    mods.forEach((mod, idx) => {
      const row = document.createElement('label');
      row.className =
        'nextended-select-row flex items-center gap-2 p-1.5 hover:bg-surface-low rounded cursor-pointer text-xs select-none border-b border-neutral-moderate/20';
      row.innerHTML = `
        <input type="checkbox" data-file-id="${mod.fileId}" class="accent-primary-moderate nextended-select-checkbox">
        <span class="text-neutral-moderate w-8">#${idx + 1}</span>
        <span class="font-semibold flex-1 nextended-select-row-name" title="${escapeHtml(mod.file.mod.name)}">${escapeHtml(mod.file.mod.name)}</span>
        <span class="text-neutral-moderate flex-1 nextended-select-row-name" title="${escapeHtml(mod.file.name)}">${escapeHtml(mod.file.name)}</span>
        <span class="w-16 text-right">${this.formatSize(mod.file.size)}</span>
        <span class="px-1.5 py-0.5 rounded text-[10px] ${mod.optional ? 'bg-surface-low border border-neutral-moderate' : 'bg-primary-moderate text-white'}">${mod.optional ? 'OPT' : 'REQ'}</span>
      `;
      const cb = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (cb) cb.checked = this.selectedIds.has(mod.fileId);
      const nameSpans = row.querySelectorAll<HTMLSpanElement>('.nextended-select-row-name');
      if (nameSpans[0]) nameSpans[0].title = mod.file.mod.name;
      if (nameSpans[1]) nameSpans[1].title = mod.file.name;
      this.modsListContainer.appendChild(row);
    });
    if (this.emptyStateEl) this.emptyStateEl.hidden = mods.length !== 0;
    this.updateBulkActionLabels();
    this.updateSelectedCount();
    this.restoreFocusedRow(focusedRow);
  }

  private resolveRowCheckbox(target: EventTarget | null): HTMLInputElement | null {
    if (!(target instanceof HTMLElement)) return null;
    if (target instanceof HTMLInputElement && target.type === 'checkbox') return target;
    const label = target.closest('label');
    return label?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? null;
  }

  private onRowClick(event: MouseEvent): void {
    const cb = this.resolveRowCheckbox(event.target);
    if (!cb) return;
    const fileId = Number.parseInt(cb.dataset.fileId || '0', 10);
    if (!fileId) return;
    if (!(event.target instanceof HTMLInputElement)) {
      // A click on the row label is forwarded to its checkbox next; remember the
      // modifier there so the forwarded click does not lose it.
      this.pendingClickIntent = { fileId, shiftKey: event.shiftKey, checkedAfter: null };
      return;
    }
    let shiftKey = event.shiftKey;
    if (this.pendingClickIntent?.fileId === fileId && this.pendingClickIntent.checkedAfter === null) {
      shiftKey = shiftKey || this.pendingClickIntent.shiftKey;
    }
    if (this.pendingKeyboardIntent?.fileId === fileId) {
      shiftKey = shiftKey || this.pendingKeyboardIntent.shiftKey;
    }
    this.pendingClickIntent = { fileId, shiftKey, checkedAfter: cb.checked };
  }

  private onRowChange(event: Event): void {
    const cb = this.resolveRowCheckbox(event.target);
    if (!cb || !(event.target instanceof HTMLInputElement)) return;
    const fileId = Number.parseInt(cb.dataset.fileId || '0', 10);
    if (!fileId) return;

    const applied = this.keyboardAppliedToggle;
    if (applied && applied.fileId === fileId) {
      this.keyboardAppliedToggle = null;
      this.pendingClickIntent = null;
      if (this.pendingKeyboardIntent?.fileId === fileId) this.pendingKeyboardIntent = null;
      cb.checked = applied.checked;
      this.applyToggle(fileId, applied.checked, applied.shiftKey);
      return;
    }

    this.syncVisibleDomToSet();

    let shiftKey = (event as MouseEvent).shiftKey || false;
    if (this.pendingClickIntent?.fileId === fileId) {
      const intent = this.pendingClickIntent;
      if (intent.checkedAfter === null || intent.checkedAfter === cb.checked) {
        shiftKey = shiftKey || intent.shiftKey;
      }
      this.pendingClickIntent = null;
    }
    if (this.pendingKeyboardIntent?.fileId === fileId) {
      shiftKey = shiftKey || this.pendingKeyboardIntent.shiftKey;
      this.pendingKeyboardIntent = null;
    }
    this.applyToggle(fileId, cb.checked, shiftKey);
  }

  private onRowKeyDown(event: KeyboardEvent): void {
    if (event.key !== ' ' && event.key !== 'Spacebar') return;
    const cb = this.resolveRowCheckbox(event.target);
    if (!cb || !(event.target instanceof HTMLInputElement) || event.repeat) return;
    const fileId = Number.parseInt(cb.dataset.fileId || '0', 10);
    if (!fileId) return;
    this.pendingKeyboardIntent = { fileId, shiftKey: event.shiftKey, checkedBefore: cb.checked };
  }

  private onRowKeyUp(event: KeyboardEvent): void {
    if (event.key !== ' ' && event.key !== 'Spacebar') return;
    const cb = this.resolveRowCheckbox(event.target);
    if (!cb || !(event.target instanceof HTMLInputElement)) return;
    const fileId = Number.parseInt(cb.dataset.fileId || '0', 10);
    if (!fileId) return;
    const intent = this.pendingKeyboardIntent;
    if (!intent || intent.fileId !== fileId) return;
    // Space activates a checkbox on keyup. Applying the toggle here and
    // preventing the default activation keeps keyboard toggles single.
    event.preventDefault();
    this.pendingKeyboardIntent = null;
    this.pendingClickIntent = null;
    const checked = !intent.checkedBefore;
    cb.checked = checked;
    const record: object = {};
    this.keyboardAppliedToggle = { fileId, checked, shiftKey: intent.shiftKey, record };
    setTimeout(() => {
      if (this.keyboardAppliedToggle?.record === record) this.keyboardAppliedToggle = null;
    }, 0);
    this.applyToggle(fileId, checked, intent.shiftKey);
  }

  private onRowFocusOut(event: FocusEvent): void {
    const cb = this.resolveRowCheckbox(event.target);
    if (!cb) return;
    const fileId = Number.parseInt(cb.dataset.fileId || '0', 10);
    if (this.pendingKeyboardIntent?.fileId === fileId) this.pendingKeyboardIntent = null;
  }

  /** Apply one checkbox toggle to the set. A shifted toggle extends from the anchor across the current view. */
  private applyToggle(fileId: number, checked: boolean, shiftKey: boolean): void {
    const endpointIndex = this.currentView.findIndex((m) => m.fileId === fileId);
    const anchorIndex =
      this.anchorFileId === null ? -1 : this.currentView.findIndex((m) => m.fileId === this.anchorFileId);

    if (shiftKey && endpointIndex >= 0 && anchorIndex >= 0) {
      const from = Math.min(anchorIndex, endpointIndex);
      const to = Math.max(anchorIndex, endpointIndex);
      for (const mod of this.currentView.slice(from, to + 1)) {
        if (checked) this.selectedIds.add(mod.fileId);
        else this.selectedIds.delete(mod.fileId);
        const cb = this.checkboxFor(mod.fileId);
        if (cb) cb.checked = checked;
      }
      this.updateSelectedCount();
      if (this.anchorFileId !== null) this.focusCheckbox(this.anchorFileId);
      return;
    }

    this.anchorFileId = fileId;
    if (checked) this.selectedIds.add(fileId);
    else this.selectedIds.delete(fileId);
    this.updateSelectedCount();
  }

  private getSelectedMods(): CollectionModFile[] {
    this.syncVisibleDomToSet();
    return this.mods.filter((m) => this.selectedIds.has(m.fileId));
  }

  private updateSelectedCount() {
    let count = 0;
    let totalKb = 0;
    for (const mod of this.mods) {
      if (!this.selectedIds.has(mod.fileId)) continue;
      count += 1;
      totalKb += mod.file.size;
    }
    this.selectedCountEl.textContent = `${count} mods selected`;
    this.totalSizeEl.textContent = this.formatSize(totalKb);
  }

  private buildExportFileName(): string {
    const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
    return `nextended-selection_${this.gameDomain}_${this.collectionSlug}_${timestamp}.json`;
  }

  private exportSelection(): void {
    const document_: SelectionDocument = {
      version: SELECTION_VERSION,
      gameDomain: this.gameDomain,
      collectionSlug: this.collectionSlug,
      exportedAt: new Date().toISOString(),
      files: this.getSelectedMods().map((m) => ({
        fileId: m.fileId,
        modId: m.file.mod.modId,
        modName: m.file.mod.name,
        fileName: m.file.name,
        sizeKb: m.file.size,
        optional: m.optional
      }))
    };

    const blob = new Blob([JSON.stringify(document_, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = this.buildExportFileName();
    anchor.click();
    URL.revokeObjectURL(url);

    const fileName = anchor.download;
    this.showStatus(`Exported ${document_.files.length} selected ${document_.files.length === 1 ? 'file' : 'files'} to ${fileName}.`, 'info');
    Logger.info(
      `Selection export: ${document_.files.length} ${document_.files.length === 1 ? 'file' : 'files'} (${this.gameDomain}/${this.collectionSlug})`
    );
  }

  private importSelection(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        this.applySelection(this.parseSelectionEntries(await file.text()));
      } catch (err) {
        this.showStatus('Import failed: the file is not a valid nextended selection export.', 'error');
        Logger.error('Selection import failed:', err);
      }
    });
    input.click();
  }

  /** Accepts any parsed JSON with a `files` array; entries without a numeric fileId are ignored. */
  private parseSelectionEntries(text: string): SelectionFileEntry[] {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error('selection document is not a JSON object');
    }
    const files = (parsed as { files?: unknown }).files;
    if (!Array.isArray(files)) {
      throw new Error('selection document has no files array');
    }
    return files.filter(
      (entry): entry is SelectionFileEntry =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as { fileId?: unknown }).fileId === 'number'
    );
  }

  /** The imported selection replaces the current one; entries outside this collection are ignored. */
  private applySelection(entries: SelectionFileEntry[]): void {
    const wantedIds = new Set(entries.map((entry) => entry.fileId));
    const matchedIds = new Set(this.mods.filter((m) => wantedIds.has(m.fileId)).map((m) => m.fileId));

    this.selectedIds = matchedIds;
    this.anchorFileId = null;
    this.pendingClickIntent = null;
    this.pendingKeyboardIntent = null;
    this.renderModList(this.currentView);

    const matched = matchedIds.size;
    const ignored = entries.length - matched;
    const ignoredNote =
      ignored > 0 ? ` (${ignored} ${ignored === 1 ? 'entry' : 'entries'} not in this collection ignored)` : '';
    this.showStatus(`Imported selection: ${matched} ${matched === 1 ? 'file' : 'files'} checked${ignoredNote}.`, 'info');
    Logger.info(`Selection import: ${matched}/${entries.length} entries matched (${this.gameDomain}/${this.collectionSlug})`);
  }

  private showStatus(message: string, kind: 'info' | 'error'): void {
    this.statusEl.textContent = message;
    this.statusEl.classList.remove('hidden', 'text-red-400', 'text-neutral-moderate');
    this.statusEl.classList.add(kind === 'error' ? 'text-red-400' : 'text-neutral-moderate');
  }

  open(trigger?: HTMLElement | null): Promise<unknown> {
    if (this.dialog && !this.dialog.closed) return this.dialog.promise;
    const dialogEl = this.element.firstElementChild as HTMLElement | null;
    const handle = openDialog<unknown>({
      backdrop: this.element,
      dialog: dialogEl,
      inertTarget: document.querySelector('#nextended-collection-container') as HTMLElement | null,
      trigger: trigger ?? null,
      fallbackTrigger: trigger ?? null,
      initialFocus: '#searchModsInput',
      abortValue: 'abort',
      onClose: () => {
        this.dialog = null;
      }
    });
    this.dialog = handle;
    return handle.promise;
  }

  close() {
    if (this.dialog && !this.dialog.closed) {
      this.dialog.close();
    } else {
      this.element.remove();
    }
  }
}
