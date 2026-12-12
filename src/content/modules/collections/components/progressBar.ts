import { focusElement } from '../utils/focusElement';

/** The two sequential waits a batch can be in; labels and skip names derive from this. */
export type WaitKind = 'cooldown' | 'pacing pause';

export enum ProgressBarStatus {
  DOWNLOADING = 0,
  PAUSED = 1,
  FINISHED = 2,
  STOPPED = 3,
  HALTED = 4
}

export class ProgressBarComponent {
  element: HTMLElement;
  modsCount = 0;
  progress = 0;
  skipPause = false;
  skipTo = false;
  skipToIndex = 0;
  status: ProgressBarStatus = ProgressBarStatus.DOWNLOADING;

  /** True when the stop control ended the run. (Method, not a field read: the engine's
   *  own assignments narrow the field's flow type and hide the UI-set STOPPED value.) */
  isStopped(): boolean {
    return this.status === ProgressBarStatus.STOPPED;
  }

  /** True when a critical blocker halted the run; accessor for the same narrowing reason as isStopped(). */
  isHalted(): boolean {
    return this.status === ProgressBarStatus.HALTED;
  }

  /** True while the user paused the run; accessor for the same narrowing reason as isStopped(). */
  isPaused(): boolean {
    return this.status === ProgressBarStatus.PAUSED;
  }

  /** The pause/resume button element, for focus return from dialogs opened mid-batch. */
  pauseControl(): HTMLElement | null {
    return this.playPauseBtn ?? null;
  }

  focusPauseControl(): void {
    focusElement(this.pauseControl());
  }

  private progressBarFill!: HTMLElement;
  private progressBarProgress!: HTMLElement;
  private progressBarTextCenter!: HTMLElement;
  private progressBarTextRight!: HTMLElement;
  private playPauseBtn!: HTMLElement;
  private stopBtn!: HTMLElement;
  private skipNextBtn!: HTMLButtonElement;
  private skipToIndexBtn!: HTMLElement;
  private skipToIndexInput!: HTMLInputElement;
  private waitStatusEl!: HTMLElement;
  private skipRangeMsgEl!: HTMLElement;
  private politeLiveEl!: HTMLElement;
  private assertiveLiveEl!: HTMLElement;
  private liveRegionHost: HTMLElement | null = null;
  private activeWaitKind: WaitKind | null = null;
  private activeWaitRemainingSec = 0;
  private lastSkipKind: WaitKind | null | undefined = undefined;

  constructor(liveRegionHost?: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'nextended-progress-bar flex flex-wrap w-full';
    this.element.style.display = 'none';
    this.renderInitialHTML();
    // Live regions live outside this component's element: the engine hides
    // the whole progress element at batch end, and announcements made into
    // a display:none subtree are lost.
    this.liveRegionHost = liveRegionHost ?? null;
    const host = liveRegionHost ?? this.element;
    const polite = document.createElement('div');
    polite.className = 'nextended-visually-hidden';
    polite.dataset.livePolite = '';
    polite.setAttribute('aria-live', 'polite');
    polite.setAttribute('aria-atomic', 'true');
    const assertive = document.createElement('div');
    assertive.className = 'nextended-visually-hidden';
    assertive.dataset.liveAssertive = '';
    assertive.setAttribute('aria-live', 'assertive');
    assertive.setAttribute('aria-atomic', 'true');
    if (!liveRegionHost) host.append(polite, assertive);
    this.politeLiveEl = polite;
    this.assertiveLiveEl = assertive;
  }

  /**
   * Attach the live regions to the host element given at construction.
   * The engine calls this after rebuilding its container contents, which
   * would otherwise wipe regions appended before init.
   */
  mountLiveRegions(): void {
    if (this.liveRegionHost) this.liveRegionHost.append(this.politeLiveEl, this.assertiveLiveEl);
  }

  private renderInitialHTML() {
    this.element.innerHTML = `
      <div class="flex-1 relative w-full min-h-9 bg-surface-mid rounded-l overflow-hidden" id="progressBar">
        <div class="absolute top-0 left-0 w-0 h-full bg-primary-moderate" style="transition: width 0.3s ease 0s; width: 0%;" id="progressBarFill"></div>
        <div class="absolute top-0 left-0 w-full h-full cursor-pointer grid grid-cols-3 items-center text-white font-montserrat font-semibold text-sm leading-none tracking-wider uppercase" id="progressBarText">
          <div class="ml-2" id="progressBarProgress">0.00%</div>
          <div class="text-center" id="progressBarTextCenter">Downloading...</div>
          <div class="text-right mr-2" id="progressBarTextRight">0/0</div>
        </div>
      </div>
      <div class="flex" id="actionBtnGroup">
        <button class="font-montserrat font-semibold text-sm uppercase px-3 py-1 cursor-pointer bg-primary-moderate text-white hover:bg-primary-subdued flex items-center justify-center" id="playPauseBtn" title="Pause downloads" aria-label="Pause downloads" aria-pressed="false">
          ⏸️
        </button>
        <button class="font-montserrat font-semibold text-sm uppercase px-3 py-1 cursor-pointer bg-primary-moderate text-white hover:bg-primary-subdued flex items-center justify-center rounded-r" id="stopBtn" title="Stop Download" aria-label="Stop batch download">
          ⏹️
        </button>
      </div>
      <div class="nextended-wait-status" id="waitStatus" hidden></div>
      <div class="flex my-2 justify-between w-full items-center" id="skipContainer">
        <div class="flex gap-2 items-center">
          <button class="rounded font-montserrat font-semibold text-xs uppercase px-2 py-1 cursor-pointer bg-primary-moderate text-white hover:bg-primary-subdued" id="skipNextBtn" aria-disabled="true" disabled>
            Skip pause
          </button>
          <button class="rounded font-montserrat font-semibold text-xs uppercase px-2 py-1 cursor-pointer bg-primary-moderate text-white hover:bg-primary-subdued" id="skipToIndexBtn">
            Skip to index
          </button>
          <input class="text-sm bg-surface-mid text-white rounded border border-neutral-moderate px-1 w-16" type="number" min="0" placeholder="Index" aria-label="Skip to mod number" id="skipToIndexInput">
        </div>
        <div class="nextended-skip-range" id="skipToRangeMsg" hidden></div>
      </div>
    `;

    this.progressBarFill = this.element.querySelector('#progressBarFill') as HTMLElement;
    this.progressBarProgress = this.element.querySelector('#progressBarProgress') as HTMLElement;
    this.progressBarTextCenter = this.element.querySelector('#progressBarTextCenter') as HTMLElement;
    this.progressBarTextRight = this.element.querySelector('#progressBarTextRight') as HTMLElement;
    this.playPauseBtn = this.element.querySelector('#playPauseBtn') as HTMLElement;
    this.stopBtn = this.element.querySelector('#stopBtn') as HTMLElement;
    this.skipNextBtn = this.element.querySelector('#skipNextBtn') as HTMLButtonElement;
    this.skipToIndexBtn = this.element.querySelector('#skipToIndexBtn') as HTMLElement;
    this.skipToIndexInput = this.element.querySelector('#skipToIndexInput') as HTMLInputElement;
    this.waitStatusEl = this.element.querySelector('#waitStatus') as HTMLElement;
    this.skipRangeMsgEl = this.element.querySelector('#skipToRangeMsg') as HTMLElement;

    this.playPauseBtn.addEventListener('click', () => {
      this.setStatus(
        this.status === ProgressBarStatus.DOWNLOADING ? ProgressBarStatus.PAUSED : ProgressBarStatus.DOWNLOADING
      );
    });

    this.stopBtn.addEventListener('click', () => {
      this.setStatus(ProgressBarStatus.STOPPED);
    });

    this.skipNextBtn.addEventListener('click', () => {
      if (this.skipNextBtn.disabled) return;
      this.skipPause = true;
    });

    this.skipToIndexBtn.addEventListener('click', () => {
      const idx = Number.parseInt(this.skipToIndexInput.value, 10);
      if (idx > this.progress && idx <= this.modsCount) {
        this.skipTo = true;
        this.skipToIndex = idx;
        this.clearSkipRangeMessage();
      } else {
        this.showSkipRangeMessage(this.progress + 1, this.modsCount);
        this.skipToIndexInput.focus();
      }
    });
  }

  setModsCount(count: number) {
    this.modsCount = count;
    this.render();
  }

  setProgress(prog: number) {
    this.progress = prog;
    this.render();
  }

  setStatus(status: ProgressBarStatus) {
    this.status = status;
    const statusLabels: Record<ProgressBarStatus, string> = {
      [ProgressBarStatus.DOWNLOADING]: 'Downloading...',
      [ProgressBarStatus.PAUSED]: 'Paused',
      [ProgressBarStatus.FINISHED]: 'Finished',
      [ProgressBarStatus.STOPPED]: 'Stopped',
      [ProgressBarStatus.HALTED]: 'Halted'
    };
    this.progressBarTextCenter.innerHTML = statusLabels[status];
    const paused = status === ProgressBarStatus.PAUSED;
    this.playPauseBtn.innerHTML = paused ? '▶️' : '⏸️';
    this.playPauseBtn.setAttribute('aria-label', paused ? 'Resume downloads' : 'Pause downloads');
    this.playPauseBtn.setAttribute('aria-pressed', String(paused));
    this.playPauseBtn.title = paused ? 'Resume downloads' : 'Pause downloads';
    this.stopBtn.setAttribute('aria-label', 'Stop batch download');
    if (this.activeWaitKind) {
      this.setWait(this.activeWaitKind, this.activeWaitRemainingSec);
    } else {
      this.refreshWaitNote();
    }
  }

  announcePolite(message: string): void {
    if (this.politeLiveEl) this.politeLiveEl.textContent = message;
  }

  announceAssertive(message: string): void {
    if (this.assertiveLiveEl) this.assertiveLiveEl.textContent = message;
  }

  /**
   * Show the active wait and its remaining time in the progress area, and
   * name the skip control after it. Passing null clears the wait; outside
   * a wait the skip control is inactive and yields focus to pause/resume
   * if it held it.
   */
  setWait(kind: WaitKind | null, remainingSec = 0): void {
    this.activeWaitKind = kind;
    this.activeWaitRemainingSec = remainingSec;
    if (!kind) {
      this.setSkipWait(null);
      this.refreshWaitNote();
      return;
    }
    const mins = Math.floor(remainingSec / 60);
    const secs = remainingSec % 60;
    const pausedSuffix = this.isPaused() ? ' (paused)' : '';
    this.waitStatusEl.textContent =
      kind === 'cooldown'
        ? `Rate-limit cooldown: ${mins}m ${secs}s remaining…${pausedSuffix}`
        : `Waiting ${mins}m ${secs}s before next download…${pausedSuffix}`;
    this.waitStatusEl.hidden = false;
    this.setSkipWait(kind);
  }

  private setSkipWait(kind: WaitKind | null): void {
    if (!this.skipNextBtn || this.lastSkipKind === kind) return;
    this.lastSkipKind = kind;
    if (kind === 'pacing pause') {
      this.skipNextBtn.textContent = 'Skip pacing pause';
      this.skipNextBtn.disabled = false;
      this.skipNextBtn.removeAttribute('aria-disabled');
    } else {
      // The rate-limit cooldown is always active: it can be waited out or
      // the batch stopped, but not skipped past.
      this.skipNextBtn.textContent = kind === 'cooldown' ? 'Skip cooldown' : 'Skip pause';
      this.skipNextBtn.disabled = true;
      this.skipNextBtn.setAttribute('aria-disabled', 'true');
      if (document.activeElement === this.skipNextBtn) this.focusPauseControl();
    }
  }

  private refreshWaitNote(): void {
    if (!this.waitStatusEl) return;
    if (this.isPaused() && !this.activeWaitKind) {
      this.waitStatusEl.textContent = 'Pause takes effect after the current mod settles.';
      this.waitStatusEl.hidden = false;
    } else if (!this.activeWaitKind) {
      this.waitStatusEl.textContent = '';
      this.waitStatusEl.hidden = true;
    }
  }

  showSkipRangeMessage(from: number, to: number): void {
    const message = `Enter a number from ${from} to ${to}`;
    this.skipRangeMsgEl.textContent = message;
    this.skipRangeMsgEl.hidden = false;
    this.announcePolite(message);
  }

  clearSkipRangeMessage(): void {
    this.skipRangeMsgEl.textContent = '';
    this.skipRangeMsgEl.hidden = true;
  }

  private getPercent(): string {
    if (this.modsCount === 0) return '0.00';
    return ((this.progress / this.modsCount) * 100).toFixed(2);
  }

  render() {
    const percent = this.getPercent();
    if (this.progressBarFill) this.progressBarFill.style.width = `${percent}%`;
    if (this.progressBarProgress) this.progressBarProgress.innerHTML = `${percent}%`;
    if (this.progressBarTextRight) this.progressBarTextRight.innerHTML = `${this.progress}/${this.modsCount}`;
  }
}
