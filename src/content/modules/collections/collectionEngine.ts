import { CollectionModFile, DownloadMethod, ExtensionConfig } from '../../../common/types';
import { StorageManager } from '../../../common/storage';
import { SingleDownloader } from '../singleDownloader';
import { RateLimiter } from '../rateLimiter';
import { GraphQLClient } from '../graphQLClient';
import { ProgressBarComponent, ProgressBarStatus, WaitKind } from './components/progressBar';
import { LogConsoleComponent, LogType } from './components/logConsole';
import { CollectionToolbarComponent } from './components/collectionToolbar';
import { closeAllDialogs } from './components/dialogHost';
import {
  BatchBuckets,
  BatchSource,
  BatchTerminalKind,
  BatchTerminalRecord,
  HistoryTier,
  StartBatchOptions,
  StartOutcome,
  adjustCarriedBuckets,
  bucketTotal,
  emptyBuckets,
  ensureHistoryTiers,
  historyIntersectionCount,
  isCriticalResolutionError,
  resolveTerminal,
  shouldAutoClearHistory
} from './utils/batchState';
import { openFailureDialog, openResumeDialog, openReviewDialog } from './components/decisionDialogs';
import { FinishSummaryComponent } from './components/finishSummary';
import { formatSize } from './utils/formatSize';
import { escapeHtml } from './utils/escapeHtml';
import { modDisplayName } from './utils/modDisplayName';

const SCOPE_LABELS: Partial<Record<BatchSource, string>> = {
  all: 'All mods in this collection',
  mandatory: 'Mandatory mods only',
  optional: 'Optional mods only',
  select: 'Selected mods',
  revision: 'Updated and added mods from the revision update'
};

const TERMINAL_PRESENTATION: Record<
  BatchTerminalKind,
  { status: ProgressBarStatus; message: string; assertive: boolean; logMessage: string }
> = {
  clean: {
    status: ProgressBarStatus.FINISHED,
    message: 'Batch finished.',
    assertive: false,
    logMessage: 'Bulk Run finished.'
  },
  'with-failures': {
    status: ProgressBarStatus.FINISHED,
    message: 'Batch finished with failures.',
    assertive: false,
    logMessage: 'Bulk Run finished.'
  },
  stopped: {
    status: ProgressBarStatus.STOPPED,
    message: 'Batch stopped.',
    assertive: false,
    logMessage: 'Batch stopped.'
  },
  halted: {
    status: ProgressBarStatus.HALTED,
    message: 'Batch halted.',
    assertive: true,
    logMessage: 'Batch halted.'
  }
};

export class CollectionEngine {
  element: HTMLElement;
  domainName: string;
  collectionSlug: string;
  revisionNumber: number | null;

  mods: {
    all: CollectionModFile[];
    mandatory: CollectionModFile[];
    optional: CollectionModFile[];
  } = { all: [], mandatory: [], optional: [] };

  private toolbar!: CollectionToolbarComponent;
  private progressBar!: ProgressBarComponent;
  private console!: LogConsoleComponent;
  private summary!: FinishSummaryComponent;
  private disposedFlag = false;
  private batchActive = false;

  /** Retained record of the most recent batch (in memory only). */
  lastBatch: BatchTerminalRecord | null = null;

  /** True once the router has torn this engine down; loop and dialog code must stop. */
  get disposed(): boolean {
    return this.disposedFlag;
  }

  constructor(domainName: string, collectionSlug: string, revisionNumber: number | null = null) {
    this.domainName = domainName;
    this.collectionSlug = collectionSlug;
    this.revisionNumber = revisionNumber;

    this.element = document.createElement('div');
    this.element.id = 'nextended-collection-container';
    this.element.className = 'bg-surface-low w-full space-y-3 rounded-lg p-4 mt-4 text-white';

    this.progressBar = new ProgressBarComponent(this.element);
    this.console = new LogConsoleComponent();
    this.summary = new FinishSummaryComponent();
  }

  /**
   * Route teardown: settle every open dialog to its abort value without
   * restoring focus, and detach toolbar document listeners. The disposed
   * flag is set first so aborted decision flows cannot reopen dialogs,
   * return focus, or dispatch further mods on the next page.
   */
  dispose() {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    closeAllDialogs({ suppressFocusRestore: true });
    this.toolbar?.dispose();
  }

  async init() {
    this.element.innerHTML = `
      <div class="w-full text-center py-2 text-xs font-semibold text-neutral-moderate uppercase tracking-wider">
        Fetching Collection Details via Nexus GraphQL...
      </div>
    `;

    const data = await GraphQLClient.fetchCollectionMods(this.collectionSlug, this.revisionNumber);
    if (!data || !data.modFiles || data.modFiles.length === 0) {
      this.element.innerHTML = `
        <div class="w-full text-center py-2 text-xs font-semibold text-red-400 uppercase tracking-wider">
          Failed to fetch mods for collection "${escapeHtml(this.collectionSlug)}".
        </div>
        <div class="w-full text-center pb-2">
          <button type="button" class="nextended-btn nextended-btn--primary" id="collectionRetryBtn">Retry</button>
        </div>
      `;
      this.element.querySelector('#collectionRetryBtn')?.addEventListener('click', () => {
        if (this.disposed) return;
        void this.init();
      });
      return;
    }

    const sorted = data.modFiles.sort((a, b) => a.file.mod.name.localeCompare(b.file.mod.name));
    const mandatory = sorted.filter((m) => !m.optional);
    const optional = sorted.filter((m) => m.optional);

    this.mods = {
      all: [...mandatory, ...optional],
      mandatory,
      optional
    };

    this.toolbar = new CollectionToolbarComponent(
      this.domainName,
      this.collectionSlug,
      this.mods,
      (modsToDownload, options) => this.startBatchDownload(modsToDownload, options)
    );

    this.element.innerHTML = '';
    this.progressBar.mountLiveRegions();
    this.element.appendChild(this.toolbar.element);
    this.element.appendChild(this.progressBar.element);
    this.element.appendChild(this.summary.element);
    this.element.appendChild(this.console.element);
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  }

  /**
   * One labelled wait (cooldown or pacing pause). Remaining time is
   * wall-clock based and suspends while paused; skipping ends only this
   * wait; a skip-to jump ends a pacing wait (the jump then applies at the
   * next iteration) but never a cooldown. Stop, dispose, and skip all
   * terminate promptly via the 200ms poll. Start and end announce once.
   */
  private async waitWithControls(
    totalSeconds: number,
    kind: WaitKind
  ): Promise<void> {
    if (totalSeconds <= 0) return;
    this.progressBar.skipPause = false;
    const label = kind === 'cooldown' ? 'Cooldown' : 'Pacing pause';
    this.progressBar.announcePolite(`${label} started.`);
    this.progressBar.setWait(kind, totalSeconds);
    let remainingMs = totalSeconds * 1000;
    let lastTick = Date.now();
    let lastWholeSecond = totalSeconds;
    try {
      while (remainingMs > 0) {
        if (this.disposed || this.progressBar.isStopped()) break;
        if (kind === 'pacing pause' && this.progressBar.skipPause) {
          this.progressBar.skipPause = false;
          break;
        }
        if (kind === 'pacing pause' && this.progressBar.skipTo) break;
        if (this.progressBar.isPaused()) {
          lastTick = Date.now();
          const wholeSeconds = Math.ceil(remainingMs / 1000);
          if (wholeSeconds !== lastWholeSecond) {
            lastWholeSecond = wholeSeconds;
            this.progressBar.setWait(kind, wholeSeconds);
          }
          await this.delay(200);
          continue;
        }
        await this.delay(200);
        const now = Date.now();
        remainingMs -= now - lastTick;
        lastTick = now;
        const wholeSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
        if (wholeSeconds !== lastWholeSecond) {
          lastWholeSecond = wholeSeconds;
          this.progressBar.setWait(kind, wholeSeconds);
        }
      }
    } finally {
      this.progressBar.skipPause = false;
      this.progressBar.setWait(null);
      this.progressBar.announcePolite(`${label} ended.`);
    }
  }

  async startBatchDownload(
    mods: CollectionModFile[],
    options: StartBatchOptions
  ): Promise<StartOutcome> {
    if (this.batchActive) {
      this.toolbar?.setStatus('Finish or stop the current batch first');
      return { kind: 'aborted' };
    }
    if (this.disposed) {
      return { kind: 'disposed' };
    }
    if (!mods.length) {
      this.toolbar?.setStatus('No mods selected to download. Nothing was started.');
      this.console.log('No mods selected to download. Nothing was started.', LogType.INFO);
      return { kind: 'aborted' };
    }
    this.batchActive = true;
    try {
      return await this.runBatch(mods, options);
    } finally {
      this.batchActive = false;
    }
  }

  private dialogContext(trigger?: HTMLElement | null) {
    return {
      inertTarget: this.element,
      trigger: trigger ?? null,
      fallbackTrigger: this.toolbar?.mainDownloadButton() ?? null
    };
  }

  private continueFromSummary(
    subset: CollectionModFile[] | undefined,
    sourceName: 'resume-remaining' | 'retry-failed'
  ): void {
    const batch = this.lastBatch;
    if (!batch || !subset?.length) return;
    void this.startBatchDownload([...subset], {
      source: sourceName,
      historyTier: batch.historyTier,
      carriedBuckets: { ...batch.buckets },
      fullScopeMods: [...batch.mods],
      indexOffset: bucketTotal(adjustCarriedBuckets(batch.buckets)),
      startOverPending: batch.startOverPending
    });
  }

  private async runBatch(
    mods: CollectionModFile[],
    options: StartBatchOptions
  ): Promise<StartOutcome> {
    const { source, historyTier } = options;
    const isContinuation = source === 'resume-remaining' || source === 'retry-failed';
    const fullScopeMods = options.fullScopeMods ?? mods;
    const fullScopeCount = fullScopeMods.length;
    const indexOffset =
      options.indexOffset ??
      (mods.length > 0 ? Math.max(0, fullScopeMods.findIndex((m) => m.fileId === mods[0].fileId)) : 0);
    const buckets: BatchBuckets = options.carriedBuckets
      ? isContinuation
        ? adjustCarriedBuckets(options.carriedBuckets)
        : { ...options.carriedBuckets }
      : emptyBuckets();
    const startOverRequested = options.startOverPending ?? false;
    let startOverPending = startOverRequested;
    // Once start-over is chosen (here or at the resume dialog) history
    // skipping stays disabled for the whole run, even after the pending
    // flag is consumed by the first successful hand-off.
    let historySkipEnabled = !startOverPending;

    const config = await StorageManager.getConfig();
    const history = await StorageManager.getHistory();

    const destinationLabel =
      config.downloadMethod === DownloadMethod.VORTEX
        ? 'Vortex hand-off'
        : config.externalDownloader.enabled
          ? `External downloader (${config.externalDownloader.mode})`
          : 'Browser Download';

    const alreadyDownloaded: number[] =
      historyTier !== null ? history[this.domainName]?.[this.collectionSlug]?.[historyTier] || [] : [];
    const alreadyDownloadedSet = new Set(alreadyDownloaded);

    if (!isContinuation) {
      const reviewChoice = await openReviewDialog(
        {
          scopeLabel: SCOPE_LABELS[source] ?? 'Selected mods',
          modCount: mods.length,
          totalSizeLabel: formatSize(mods.reduce((acc, m) => acc + (Number(m.file.size) || 0), 0)),
          destinationLabel
        },
        this.dialogContext()
      );
      if (this.disposed) return { kind: 'disposed' };
      if (reviewChoice !== 'start') {
        if (source === 'select') {
          return {
            kind: 'reopen-select',
            selectedIds: options.selectedIds ?? new Set(mods.map((m) => m.fileId))
          };
        }
        this.toolbar.focusMainDownload();
        return { kind: 'aborted' };
      }
    }

    if (!isContinuation && historyTier !== null && !startOverPending) {
      const resumeCount = historyIntersectionCount(mods, alreadyDownloaded);
      if (resumeCount > 0) {
        const resumeChoice = await openResumeDialog(resumeCount, mods.length, this.dialogContext());
        if (this.disposed) return { kind: 'disposed' };
        if (resumeChoice === 'start-over') {
          startOverPending = true;
          historySkipEnabled = false;
        } else if (resumeChoice === 'skip') {
          startOverPending = false;
        } else {
          this.toolbar.focusMainDownload();
          return { kind: 'aborted' };
        }
      }
    }

    const renderProgress = () => {
      this.progressBar.setProgress(bucketTotal(buckets));
    };

    this.summary.clear();
    this.toolbar.element.style.display = 'none';
    this.progressBar.element.style.display = '';
    this.progressBar.setModsCount(fullScopeCount);
    this.progressBar.setStatus(ProgressBarStatus.DOWNLOADING);
    renderProgress();
    this.progressBar.focusPauseControl();

    this.console.log(`Starting batch download of ${mods.length} mods...`, LogType.INFO);

    const failedMods: CollectionModFile[] = [];
    let collectOnly = false;
    let tierMirror: Set<number> | null = null;
    let haltedMod: CollectionModFile | null = null;
    let haltedReason: string | null = null;
    let notAttempted: CollectionModFile[] = [];

    for (let i = 0; i < mods.length; i++) {
      const mod = mods[i];
      const globalIndex = indexOffset + i;
      const indexStr = `${(globalIndex + 1).toString().padStart(fullScopeCount.toString().length, '0')}/${fullScopeCount}`;

      // Pause observed before dispatch: a pause pressed during the previous
      // resolve/delivery takes effect here, before this mod is dispatched.
      while (this.progressBar.isPaused() && !this.disposed && !this.progressBar.isStopped()) {
        await this.delay(200);
      }

      if (this.disposed || this.progressBar.isStopped()) {
        if (!this.disposed) {
          this.console.log('Batch download aborted by user.', LogType.INFO);
        }
        notAttempted = mods.slice(i);
        break;
      }

      if (historySkipEnabled && historyTier !== null && alreadyDownloadedSet.has(mod.fileId)) {
        this.console.log(`[${indexStr}] Already downloaded: ${mod.file.name}`, LogType.INFO);
        buckets.historySkipped++;
        renderProgress();
        continue;
      }

      if (this.progressBar.skipTo) {
        if (this.progressBar.skipToIndex - 1 > globalIndex) {
          this.console.log(`[${indexStr}] Skipping: ${mod.file.name}`);
          buckets.skipToSkipped++;
          renderProgress();
          continue;
        }
        this.progressBar.skipTo = false;
      }

      // Check Rate Limit Rolling Window
      const rateLimitCheck = await RateLimiter.registerDownload();
      if (this.disposed || this.progressBar.isStopped()) {
        notAttempted = mods.slice(i);
        break;
      }
      if (rateLimitCheck.requiresCooldown) {
        this.console.log(`Reached 200 downloads cap. Waiting 5 minutes to prevent account suspension...`, LogType.INFO);
        await this.waitWithControls(rateLimitCheck.waitTimeSec, 'cooldown');
        if (this.disposed || this.progressBar.isStopped()) {
          notAttempted = mods.slice(i);
          break;
        }
      }

      // Resolve URL
      const isNMM = config.downloadMethod === DownloadMethod.VORTEX;
      const res = await SingleDownloader.resolveDownloadUrl({
        fileId: mod.fileId.toString(),
        gameId: mod.file.mod.game.id.toString(),
        isNMM,
        href: mod.file.url
      });

      if (this.disposed || this.progressBar.isStopped()) {
        notAttempted = mods.slice(i);
        break;
      }

      if (!res.url || res.error) {
        this.console.log(`[${indexStr}] Failed to resolve URL for: ${mod.file.name}`, LogType.ERROR);
        if (isCriticalResolutionError(res.error)) {
          buckets.halted++;
          haltedMod = mod;
          haltedReason = res.error ?? null;
          notAttempted = mods.slice(i + 1);
          renderProgress();
          break;
        }
        buckets.failed++;
        failedMods.push(mod);
        renderProgress();
        if (!collectOnly && !this.disposed && !this.progressBar.isStopped()) {
          const failureChoice = await openFailureDialog(
            mod,
            this.dialogContext(this.progressBar.pauseControl())
          );
          if (this.disposed) {
            notAttempted = mods.slice(i + 1);
            break;
          }
          if (failureChoice === 'continue') {
            collectOnly = true;
          } else {
            notAttempted = mods.slice(i + 1);
            break;
          }
        }
      } else {
        if (isNMM || res.url.startsWith('nxm://')) {
          this.console.log(`[${indexStr}] Sent to Vortex: ${mod.file.name}`);
          location.href = res.url;
          if (res.url.startsWith('nxm://')) {
            SingleDownloader.armNxMHandoffWatchdog(res.url, () => {
              void this.fallbackToBrowserDownload(mod, config);
            });
          }
        } else {
          await this.deliverViaBrowser(res.url, mod.file.name, config, `[${indexStr}]`);
        }

        buckets.handedOff++;
        renderProgress();

        if (historyTier !== null) {
          const tiers = ensureHistoryTiers(history, this.domainName, this.collectionSlug);
          if (startOverPending) {
            tiers[historyTier] = [];
            tierMirror = null;
            startOverPending = false;
          }
          if (tierMirror === null) {
            tierMirror = new Set(tiers[historyTier]);
            tiers[historyTier] = [...tierMirror];
          }
          if (!tierMirror.has(mod.fileId)) {
            tierMirror.add(mod.fileId);
            tiers[historyTier].push(mod.fileId);
          }
          await StorageManager.setHistory(history);
        } else if (startOverPending) {
          startOverPending = false;
        }
      }

      // Pause calculation between downloads
      if (i < mods.length - 1 && !this.disposed && !this.progressBar.isStopped()) {
        const pauseSec = RateLimiter.calculateFilePause(
          mod.file.size,
          config.downloadSpeedMb,
          config.pauseBetweenDownloadSec
        );

        if (pauseSec > 0 && !this.disposed && !this.progressBar.isStopped()) {
          await this.waitWithControls(pauseSec, 'pacing pause');
        }
      }
    }

    const { terminalKind, remainder, retryMods } = resolveTerminal({
      haltedMod,
      failures: failedMods,
      notAttempted
    });

    if (
      fullScopeCount > 0 &&
      shouldAutoClearHistory({ historyTier, buckets, fullScopeCount })
    ) {
      ensureHistoryTiers(history, this.domainName, this.collectionSlug)[historyTier as HistoryTier] = [];
      await StorageManager.setHistory(history);
    }

    const record: BatchTerminalRecord = {
      mods: [...fullScopeMods],
      historyTier,
      source,
      buckets: { ...buckets },
      failures: [...failedMods],
      haltedMod,
      haltedReason,
      indexOffset,
      startOverPending,
      destinationLabel,
      remainder,
      retryMods,
      terminalKind
    };
    this.lastBatch = record;

    if (this.disposed) return { kind: 'disposed' };

    const presentation = TERMINAL_PRESENTATION[terminalKind];
    this.progressBar.setStatus(presentation.status);
    if (presentation.assertive) {
      this.progressBar.announceAssertive(presentation.message);
    } else {
      this.progressBar.announcePolite(presentation.message);
    }
    if (failedMods.length > 0) {
      this.console.log(`Completed with ${failedMods.length} failed mod(s):`, LogType.ERROR);
      failedMods.forEach((m) => {
        this.console.log(`• ${modDisplayName(m)}`, LogType.ERROR);
      });
    }
    this.console.log(presentation.logMessage, LogType.INFO);

    this.progressBar.element.style.display = 'none';
    this.toolbar.element.style.display = '';
    this.summary.render(record, {
      onRetryFailed: () => this.continueFromSummary(record.retryMods, 'retry-failed'),
      onResumeRemaining: () => this.continueFromSummary(record.remainder, 'resume-remaining'),
      onDismiss: () => {
        this.summary.clear();
        this.toolbar.focusMainDownload();
      }
    });
    this.summary.focusPrimary();
    return { kind: 'completed' };
  }

  /**
   * Browser Download delivery for a resolved URL: external downloader when
   * enabled, otherwise TRIGGER_DOWNLOAD (anchor-click fallback).
   */
  private async deliverViaBrowser(url: string, filename: string, config: ExtensionConfig, logPrefix: string) {
    let handled = false;
    if (config.externalDownloader.enabled) {
      const external = await SingleDownloader.sendExternalDownload(url, filename);
      if (external?.success) {
        this.console.log(`${logPrefix} Sent to ${config.externalDownloader.mode}: ${filename}`);
        handled = true;
      } else if (external) {
        this.console.log(
          `${logPrefix} External downloader failed (${external.error || 'unknown error'}) — using browser: ${filename}`,
          LogType.ERROR
        );
      }
    }
    if (!handled) {
      this.console.log(`${logPrefix} Downloading: ${filename}`);
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ type: 'TRIGGER_DOWNLOAD', url, filename });
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
      }
    }
  }

  /**
   * Watchdog fallback (issue #4): the nxm:// handoff for this mod never
   * engaged, so re-resolve the same file without the mod-manager flag and
   * deliver it through the Browser Download path.
   */
  private async fallbackToBrowserDownload(mod: CollectionModFile, config: ExtensionConfig) {
    this.console.log(`Browser fallback for: ${mod.file.name} (nxm handler did not engage)`, LogType.INFO);
    const res = await SingleDownloader.resolveDownloadUrl({
      fileId: mod.fileId.toString(),
      gameId: mod.file.mod.game.id.toString(),
      isNMM: false,
      href: mod.file.url
    });
    if (!res.url || res.error) {
      this.console.log(`Browser fallback failed for: ${mod.file.name}`, LogType.ERROR);
      return;
    }
    await this.deliverViaBrowser(res.url, mod.file.name, config, '[fallback]');
  }
}
