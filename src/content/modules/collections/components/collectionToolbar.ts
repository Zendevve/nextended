import { CollectionModFile, DownloadMethod } from '../../../../common/types';
import { StorageManager } from '../../../../common/storage';
import { SelectModsModalComponent } from './selectModsModal';
import { FileMatcher } from '../utils/fileMatcher';
import { UpdateRevisionModalComponent } from './updateRevisionModal';
import { StartBatchOptions, StartOutcome } from '../utils/batchState';
import { openClearHistoryDialog } from './decisionDialogs';
import { Logger } from '../../../../common/logger';

export type StartDownloadHandler = (
  mods: CollectionModFile[],
  options: StartBatchOptions
) => Promise<StartOutcome>;

export class CollectionToolbarComponent {
  element: HTMLElement;
  private domainName: string;
  private collectionSlug: string;
  private mods: { all: CollectionModFile[]; mandatory: CollectionModFile[]; optional: CollectionModFile[] };
  private onStartDownload: StartDownloadHandler;

  private allBtn!: HTMLButtonElement;
  private mainCountSpan!: HTMLElement;
  private menuBtn!: HTMLButtonElement;
  private menuDropdown!: HTMLElement;
  private radioVortex!: HTMLInputElement;
  private radioBrowser!: HTMLInputElement;
  private importBtn!: HTMLButtonElement;
  private statusEl!: HTMLElement;

  private onDocumentClick = (e: MouseEvent) => {
    const wrap = this.menuBtn?.parentElement;
    if (wrap && !wrap.contains(e.target as Node)) this.setMenuOpen(false);
  };

  private onDocumentKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.isMenuOpen()) {
      this.setMenuOpen(false);
      this.menuBtn.focus();
    }
  };

  private onMenuFocusOut = (e: FocusEvent) => {
    const wrap = this.menuBtn?.parentElement;
    const next = e.relatedTarget as Node | null;
    if (wrap && (!next || !wrap.contains(next))) this.setMenuOpen(false);
  };

  constructor(
    domainName: string,
    collectionSlug: string,
    mods: { all: CollectionModFile[]; mandatory: CollectionModFile[]; optional: CollectionModFile[] },
    onStartDownload: StartDownloadHandler
  ) {
    this.domainName = domainName;
    this.collectionSlug = collectionSlug;
    this.mods = mods;
    this.onStartDownload = onStartDownload;

    this.element = document.createElement('div');
    this.element.className = 'nextended-toolbar flex flex-col gap-3 w-full';
    this.renderInitialHTML();
  }

  private renderInitialHTML() {
    this.element.innerHTML = `
      <div class="flex flex-col sm:flex-row gap-3 justify-between items-center text-xs text-white">
        <div class="flex gap-4 items-center">
          <label class="flex items-center gap-1.5 cursor-pointer">
            <input type="radio" name="nextendedDownloadMethod" value="0" class="accent-primary-moderate" id="radioVortex">
            <span>Send to Vortex (NXM)</span>
          </label>
          <label class="flex items-center gap-1.5 cursor-pointer">
            <input type="radio" name="nextendedDownloadMethod" value="1" class="accent-primary-moderate" id="radioBrowser">
            <span>Download via Browser</span>
          </label>
        </div>
        <div>
          <button id="importDownloadedBtn" class="px-2.5 py-1.5 bg-surface-mid border border-neutral-moderate rounded text-xs hover:text-white uppercase font-semibold">
            Import Local Mod Files
          </button>
        </div>
      </div>

      <div class="flex w-full relative">
        <button class="w-full font-montserrat font-semibold text-sm uppercase flex justify-between items-center px-3 py-2 cursor-pointer bg-primary-moderate text-white hover:bg-primary-subdued rounded-l" id="mainDownloadBtn">
          <span>Download All Mods</span>
          <span class="px-2 py-0.5 bg-surface-low rounded-full text-xs" id="mainModsCount">${this.mods.all.length} mods</span>
        </button>
        <div class="relative">
          <button class="font-montserrat font-semibold text-sm uppercase px-3 py-2 cursor-pointer bg-primary-moderate text-white hover:bg-primary-subdued rounded-r border-l border-primary-strong flex items-center justify-center h-full" id="moreOptionsBtn" aria-label="More collection download options" aria-expanded="false" aria-controls="moreOptionsMenu">
            ▼
          </button>
          <div class="absolute top-full right-0 mt-1 z-20 min-w-56 bg-surface-low border border-stroke-subdued rounded shadow-lg nextended-menu-closed flex flex-col py-1 text-xs text-white" id="moreOptionsMenu">
            <button class="px-3 py-2 text-left hover:bg-surface-mid flex justify-between items-center" id="btnMandatory">
              <span>Mandatory Only</span>
              <span class="px-1.5 py-0.5 bg-primary-moderate rounded text-[10px]">${this.mods.mandatory.length}</span>
            </button>
            <button class="px-3 py-2 text-left hover:bg-surface-mid flex justify-between items-center" id="btnOptional">
              <span>Optional Only</span>
              <span class="px-1.5 py-0.5 bg-primary-moderate rounded text-[10px]">${this.mods.optional.length}</span>
            </button>
            <button class="px-3 py-2 text-left hover:bg-surface-mid" id="btnSelectModal">
              Select Specific Mods...
            </button>
            <button class="px-3 py-2 text-left hover:bg-surface-mid" id="btnUpdateDiffModal">
              Update Collection Revision...
            </button>
            <button class="px-3 py-2 text-left hover:bg-surface-mid flex justify-between items-center nextended-danger-item" id="btnClearHistory">
              <span>Clear Saved Progress...</span>
            </button>
          </div>
        </div>
      </div>
      <div class="nextended-panel-status" role="status" hidden></div>
    `;

    this.allBtn = this.element.querySelector('#mainDownloadBtn') as HTMLButtonElement;
    this.mainCountSpan = this.element.querySelector('#mainModsCount') as HTMLElement;
    this.menuBtn = this.element.querySelector('#moreOptionsBtn') as HTMLButtonElement;
    this.menuDropdown = this.element.querySelector('#moreOptionsMenu') as HTMLElement;
    this.radioVortex = this.element.querySelector('#radioVortex') as HTMLInputElement;
    this.radioBrowser = this.element.querySelector('#radioBrowser') as HTMLInputElement;
    this.importBtn = this.element.querySelector('#importDownloadedBtn') as HTMLButtonElement;
    this.statusEl = this.element.querySelector('.nextended-panel-status') as HTMLElement;

    this.bindEvents();
  }

  private async bindEvents() {
    const config = await StorageManager.getConfig();
    if (config.downloadMethod === DownloadMethod.BROWSER) {
      this.radioBrowser.checked = true;
    } else {
      this.radioVortex.checked = true;
    }

    this.radioVortex.addEventListener('change', async () => {
      await StorageManager.setConfig({ downloadMethod: DownloadMethod.VORTEX });
    });
    this.radioBrowser.addEventListener('change', async () => {
      await StorageManager.setConfig({ downloadMethod: DownloadMethod.BROWSER });
    });

    this.menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setMenuOpen(!this.isMenuOpen());
    });

    document.addEventListener('click', this.onDocumentClick);
    window.addEventListener('keydown', this.onDocumentKeyDown);
    this.menuBtn.parentElement?.addEventListener('focusout', this.onMenuFocusOut);

    this.allBtn.addEventListener('click', () => {
      void this.onStartDownload(this.mods.all, { source: 'all', historyTier: 'all' });
    });

    this.element.querySelector('#btnMandatory')?.addEventListener('click', () => {
      this.setMenuOpen(false);
      void this.onStartDownload(this.mods.mandatory, { source: 'mandatory', historyTier: 'mandatory' });
    });

    this.element.querySelector('#btnOptional')?.addEventListener('click', () => {
      this.setMenuOpen(false);
      void this.onStartDownload(this.mods.optional, { source: 'optional', historyTier: 'optional' });
    });

    this.element.querySelector('#btnSelectModal')?.addEventListener('click', () => {
      this.setMenuOpen(false);
      this.openSelectModal();
    });

    this.element.querySelector('#btnUpdateDiffModal')?.addEventListener('click', () => {
      this.setMenuOpen(false);
      const modal = new UpdateRevisionModalComponent(
        this.domainName,
        this.collectionSlug,
        this.mods.all,
        (modsToDownload) => {
          void this.onStartDownload(modsToDownload, { source: 'revision', historyTier: null });
        }
      );
      modal.open(this.menuBtn);
    });

    this.element.querySelector('#btnClearHistory')?.addEventListener('click', async () => {
      this.setMenuOpen(false);
      const container = this.element.closest('#nextended-collection-container') as HTMLElement | null;
      const choice = await openClearHistoryDialog({
        inertTarget: container,
        trigger: this.menuBtn,
        fallbackTrigger: this.menuBtn
      });
      if (choice !== 'clear') return;
      try {
        const history = await StorageManager.getHistory();
        const domainHistory = history[this.domainName];
        if (domainHistory && domainHistory[this.collectionSlug]) {
          delete domainHistory[this.collectionSlug];
          await StorageManager.setHistory(history);
        }
        this.setStatus('Saved progress cleared for this collection');
        Logger.info('Cleared saved download history for this collection.');
      } catch (err) {
        Logger.error('Failed to clear saved download history:', err);
        this.setStatus('Saved progress could not be cleared — try again');
      }
    });

    this.importBtn.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.addEventListener('change', async () => {
        if (!input.files || input.files.length === 0) return;
        const uploadedFiles = Array.from(input.files);
        const { matchedMods, unmatchedFileNames } = FileMatcher.matchFiles(uploadedFiles, this.mods.all);

        const history = await StorageManager.getHistory();
        history[this.domainName] ??= {};
        history[this.domainName][this.collectionSlug] ??= { all: [], mandatory: [], optional: [] };

        const matchedIds = matchedMods.map((m) => m.fileId);
        history[this.domainName][this.collectionSlug].all = [
          ...new Set([...history[this.domainName][this.collectionSlug].all, ...matchedIds])
        ];

        await StorageManager.setHistory(history);

        const lines = [`[nextended] Successfully matched and marked ${matchedMods.length} mods as downloaded.`];
        if (matchedMods.length > 0) {
          lines.push(`Matched (${matchedMods.length}): ${matchedMods.map((m) => m.file.name).join(', ')}`);
        }
        if (unmatchedFileNames.length > 0) {
          lines.push(`Unmatched files (${unmatchedFileNames.length}): ${unmatchedFileNames.join(', ')}`);
        }
        alert(lines.join('\n'));
      });
      input.click();
    });
  }

  private isMenuOpen(): boolean {
    return !this.menuDropdown.classList.contains('nextended-menu-closed');
  }

  private setMenuOpen(open: boolean): void {
    this.menuDropdown.classList.toggle('nextended-menu-closed', !open);
    this.menuDropdown.classList.remove('hidden');
    this.menuBtn.setAttribute('aria-expanded', String(open));
  }

  /** Panel-visible polite status for outcomes that must not live only in the log. */
  setStatus(message: string): void {
    if (!this.statusEl) return;
    this.statusEl.textContent = message;
    this.statusEl.hidden = !message;
  }

  dispose(): void {
    document.removeEventListener('click', this.onDocumentClick);
    window.removeEventListener('keydown', this.onDocumentKeyDown);
    this.menuBtn?.parentElement?.removeEventListener('focusout', this.onMenuFocusOut);
  }

  private openSelectModal(initialSelectedIds?: Iterable<number>): void {
    const modal = new SelectModsModalComponent(
      this.mods.all,
      (selected) => {
        const selectedIds = new Set(selected.map((m) => m.fileId));
        void this.onStartDownload(selected, { source: 'select', historyTier: null, selectedIds }).then(
          (outcome) => {
            if (outcome.kind === 'reopen-select') this.openSelectModal(outcome.selectedIds);
          }
        );
      },
      initialSelectedIds
    );
    modal.open(this.menuBtn);
  }

  /** The primary download button, for focus return from engine dialogs. */
  mainDownloadButton(): HTMLElement {
    return this.allBtn;
  }

  focusMainDownload(): void {
    try {
      this.allBtn.focus({ preventScroll: true });
    } catch {
      this.allBtn.focus();
    }
  }

  updateMods(mods: { all: CollectionModFile[]; mandatory: CollectionModFile[]; optional: CollectionModFile[] }) {
    this.mods = mods;
    this.mainCountSpan.textContent = `${mods.all.length} mods`;
  }
}
