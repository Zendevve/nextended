import { CollectionModFile, CollectionRevisionMetadata } from '../../../../common/types';
import { Logger } from '../../../../common/logger';
import { GraphQLClient } from '../../graphQLClient';
import { escapeHtml } from '../utils/escapeHtml';
import { RevisionDiffer } from '../utils/revisionDiffer';
import { openDialog, DialogHandle } from './dialogHost';

export class UpdateRevisionModalComponent {
  element: HTMLElement;
  private domainName: string;
  private collectionSlug: string;
  private currentMods: CollectionModFile[];
  private onDownloadDiff: (modsToDownload: CollectionModFile[]) => void;

  private currentSelect!: HTMLSelectElement;
  private targetSelect!: HTMLSelectElement;
  private diffContainer!: HTMLElement;
  private downloadBtn!: HTMLButtonElement;
  private retryBtn!: HTMLButtonElement;
  private retryRow!: HTMLElement;
  private dialog: DialogHandle<unknown> | null = null;
  private revisions: CollectionRevisionMetadata[] = [];
  private modsToDownload: CollectionModFile[] = [];
  /** Incremented on every comparison request; only the latest request may render. */
  private diffRequestToken = 0;
  private retryAction: 'revisions' | 'diff' | null = null;

  constructor(
    domainName: string,
    collectionSlug: string,
    currentMods: CollectionModFile[],
    onDownloadDiff: (modsToDownload: CollectionModFile[]) => void
  ) {
    this.domainName = domainName;
    this.collectionSlug = collectionSlug;
    this.currentMods = currentMods;
    this.onDownloadDiff = onDownloadDiff;

    this.element = document.createElement('div');
    this.element.className = 'nextended-modal fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4';
    this.renderInitialHTML();
  }

  private renderInitialHTML() {
    this.element.innerHTML = `
      <div class="bg-surface-mid p-4 rounded-lg flex flex-col w-full max-w-3xl text-white nextended-modal-panel nextended-revision-panel" style="max-height: 90vh;">
        <h2 class="font-montserrat font-semibold text-base uppercase mb-3">Update Collection Revision</h2>
        
        <div class="grid grid-cols-2 gap-3 mb-3 nextended-revision-selectors">
          <div>
            <label for="currRevSelect" class="block text-xs uppercase font-semibold mb-1 text-neutral-moderate">Current Revision</label>
            <select id="currRevSelect" class="w-full p-1.5 rounded bg-surface-low border border-neutral-moderate text-white text-sm">
              <option value="">Loading revisions...</option>
            </select>
          </div>
          <div>
            <label for="targetRevSelect" class="block text-xs uppercase font-semibold mb-1 text-neutral-moderate">Target Revision</label>
            <select id="targetRevSelect" class="w-full p-1.5 rounded bg-surface-low border border-neutral-moderate text-white text-sm">
              <option value="">Loading revisions...</option>
            </select>
          </div>
        </div>

        <div class="flex-1 overflow-y-auto border border-neutral-moderate/40 rounded p-3 mb-3 text-xs" id="diffContainer" style="min-height: 120px;">
          <div class="text-neutral-moderate text-center py-4">Select revisions above to compare changes.</div>
        </div>

        <div class="flex justify-end mb-3" id="revisionRetryRow" hidden>
          <button type="button" class="px-3 py-1 bg-surface-low border border-neutral-moderate rounded text-sm hover:text-white" id="retryRevisionBtn" hidden>Retry</button>
        </div>

        <div class="flex justify-end gap-2">
          <button class="px-3 py-1 bg-surface-low border border-neutral-moderate rounded text-sm hover:text-white" id="cancelUpdateBtn">Cancel</button>
          <button class="px-3 py-1 bg-primary-moderate text-white rounded text-sm hover:bg-primary-strong font-semibold" id="confirmUpdateBtn" disabled>Download Updates</button>
        </div>
      </div>
    `;

    this.currentSelect = this.element.querySelector('#currRevSelect') as HTMLSelectElement;
    this.targetSelect = this.element.querySelector('#targetRevSelect') as HTMLSelectElement;
    this.diffContainer = this.element.querySelector('#diffContainer') as HTMLElement;
    this.downloadBtn = this.element.querySelector('#confirmUpdateBtn') as HTMLButtonElement;
    this.retryBtn = this.element.querySelector('#retryRevisionBtn') as HTMLButtonElement;
    this.retryRow = this.element.querySelector('#revisionRetryRow') as HTMLElement;

    this.retryBtn?.addEventListener('click', () => {
      if (this.retryAction === 'revisions') void this.init();
      else if (this.retryAction === 'diff') void this.calculateDiff();
    });

    this.element.querySelector('#cancelUpdateBtn')?.addEventListener('click', () => this.close());
    this.downloadBtn.addEventListener('click', () => {
      this.close();
      this.onDownloadDiff(this.modsToDownload);
    });

    this.currentSelect.addEventListener('change', () => this.calculateDiff());
    this.targetSelect.addEventListener('change', () => this.calculateDiff());
  }

  private showFetchError(message: string, action: 'revisions' | 'diff'): void {
    this.modsToDownload = [];
    this.downloadBtn.disabled = true;
    this.retryAction = action;
    this.diffContainer.innerHTML = `<div class="nextended-diff-outcome" role="alert">${escapeHtml(message)}</div>`;
    if (this.retryBtn) this.retryBtn.hidden = false;
    if (this.retryRow) this.retryRow.hidden = false;
  }

  private clearFetchError(): void {
    const wasRetryFocused = this.retryBtn && document.activeElement === this.retryBtn;
    const action = this.retryAction;
    this.retryAction = null;
    if (this.retryBtn) this.retryBtn.hidden = true;
    if (this.retryRow) this.retryRow.hidden = true;
    if (wasRetryFocused) {
      const focusTarget = action === 'diff' ? this.targetSelect : this.currentSelect;
      try {
        focusTarget?.focus({ preventScroll: true });
      } catch {
        focusTarget?.focus();
      }
    }
  }

  async init() {
    this.diffRequestToken += 1;
    this.clearFetchError();
    let fetched: CollectionRevisionMetadata[] | null = null;
    let failed = false;
    try {
      fetched = await GraphQLClient.fetchCollectionRevisions(this.domainName, this.collectionSlug);
    } catch (err) {
      failed = true;
      Logger.error('Failed to load collection revisions:', err);
    }

    if (failed || !fetched) {
      this.revisions = [];
      this.currentSelect.innerHTML = '<option value="">Select current revision</option>';
      this.targetSelect.innerHTML = '<option value="">Select target revision</option>';
      this.showFetchError(
        'Could not load collection revisions. Check your connection and try again.',
        'revisions'
      );
      return;
    }

    this.revisions = fetched;
    this.clearFetchError();
    this.currentSelect.innerHTML = '<option value="">Select current revision</option>';
    this.targetSelect.innerHTML = '<option value="">Select target revision</option>';

    this.revisions.forEach((rev) => {
      const opt = `<option value="${rev.revisionNumber}">Rev ${rev.revisionNumber} (${(rev.totalSize / 1048576).toFixed(1)} MB - ${rev.modCount} mods)</option>`;
      this.currentSelect.insertAdjacentHTML('beforeend', opt);
      this.targetSelect.insertAdjacentHTML('beforeend', opt);
    });
    this.diffContainer.innerHTML =
      '<div class="text-neutral-moderate text-center py-4">Select revisions above to compare changes.</div>';
  }

  private async calculateDiff() {
    const token = ++this.diffRequestToken;
    const currNum = Number.parseInt(this.currentSelect.value, 10);
    const targetNum = Number.parseInt(this.targetSelect.value, 10);

    if (!currNum || !targetNum) {
      this.modsToDownload = [];
      this.downloadBtn.disabled = true;
      this.clearFetchError();
      this.diffContainer.innerHTML =
        '<div class="text-neutral-moderate text-center py-4">Select revisions above to compare changes.</div>';
      return;
    }

    if (currNum === targetNum) {
      this.modsToDownload = [];
      this.downloadBtn.disabled = true;
      this.clearFetchError();
      this.diffContainer.innerHTML =
        '<div class="nextended-diff-outcome">Same revision selected: choose a different target revision to compare.</div>';
      return;
    }

    this.modsToDownload = [];
    this.downloadBtn.disabled = true;
    this.clearFetchError();
    this.diffContainer.innerHTML = '<div class="text-center py-4">Fetching revisions and comparing...</div>';

    let currData: Awaited<ReturnType<typeof GraphQLClient.fetchCollectionMods>>;
    let targetData: Awaited<ReturnType<typeof GraphQLClient.fetchCollectionMods>>;
    try {
      [currData, targetData] = await Promise.all([
        GraphQLClient.fetchCollectionMods(this.collectionSlug, currNum),
        GraphQLClient.fetchCollectionMods(this.collectionSlug, targetNum)
      ]);
    } catch (err) {
      if (token !== this.diffRequestToken) return;
      Logger.error('Failed to fetch revisions for comparison:', err);
      this.showFetchError(
        'Could not fetch revisions to compare. Check your connection and try again.',
        'diff'
      );
      return;
    }

    if (token !== this.diffRequestToken) return;

    if (!currData || !targetData || !Array.isArray(currData.modFiles) || !Array.isArray(targetData.modFiles)) {
      this.showFetchError(
        'Could not fetch revisions to compare. Check your connection and try again.',
        'diff'
      );
      return;
    }

    const diff = RevisionDiffer.diff(currData.modFiles, targetData.modFiles);
    this.modsToDownload = [...diff.added, ...diff.updated];

    const entry = (prefix: string, mod: CollectionModFile): string =>
      `<div class="nextended-diff-entry" title="${escapeHtml(mod.file.mod.name)}">${prefix} ${escapeHtml(mod.file.mod.name)}</div>`;
    const hasNoDifferences =
      diff.added.length === 0 && diff.updated.length === 0 && diff.removed.length === 0;
    const notice = hasNoDifferences
      ? '<div class="nextended-diff-outcome mb-3">No differences between these revisions.</div>'
      : this.modsToDownload.length === 0
        ? '<div class="nextended-diff-outcome mb-3">No added or updated mods to download.</div>'
        : '';

    this.diffContainer.innerHTML = `
      ${notice}
      <div class="grid grid-cols-3 gap-3">
        <div>
          <h3 class="font-semibold text-green-500 uppercase mb-1">Added (${diff.added.length})</h3>
          <div class="flex flex-col gap-1 max-h-48 overflow-y-auto">
            ${diff.added.map((m) => entry('+', m)).join('') || '<span class="text-neutral-moderate">None</span>'}
          </div>
        </div>
        <div>
          <h3 class="font-semibold text-sky-400 uppercase mb-1">Updated (${diff.updated.length})</h3>
          <div class="flex flex-col gap-1 max-h-48 overflow-y-auto">
            ${diff.updated.map((m) => entry('~', m)).join('') || '<span class="text-neutral-moderate">None</span>'}
          </div>
        </div>
        <div>
          <h3 class="font-semibold text-red-400 uppercase mb-1">Removed (${diff.removed.length})</h3>
          <div class="flex flex-col gap-1 max-h-48 overflow-y-auto">
            ${diff.removed.map((m) => entry('-', m)).join('') || '<span class="text-neutral-moderate">None</span>'}
          </div>
        </div>
      </div>
    `;

    const orderedMods = [...diff.added, ...diff.updated, ...diff.removed];
    this.diffContainer.querySelectorAll<HTMLElement>('.nextended-diff-entry').forEach((el, index) => {
      const mod = orderedMods[index];
      if (mod) el.title = mod.file.mod.name;
    });

    this.downloadBtn.disabled = this.modsToDownload.length === 0;
  }

  async open(trigger?: HTMLElement | null) {
    if (this.dialog && !this.dialog.closed) return;
    const dialogEl = this.element.firstElementChild as HTMLElement | null;
    this.dialog = openDialog<unknown>({
      backdrop: this.element,
      dialog: dialogEl,
      inertTarget: document.querySelector('#nextended-collection-container') as HTMLElement | null,
      trigger: trigger ?? null,
      fallbackTrigger: trigger ?? null,
      initialFocus: '#currRevSelect',
      abortValue: 'abort',
      onClose: () => {
        this.dialog = null;
      }
    });
    await this.init();
  }

  close() {
    if (this.dialog && !this.dialog.closed) {
      this.dialog.close();
    } else {
      this.element.remove();
    }
  }
}
