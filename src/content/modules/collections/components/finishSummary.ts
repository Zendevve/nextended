import { BatchTerminalRecord } from '../utils/batchState';
import { escapeHtml } from '../utils/escapeHtml';

/**
 * In-panel finish summary rendered from the engine's retained terminal
 * record. It replaces the progress area when a batch ends and offers the
 * one next action that matches how the batch ended.
 */

export interface FinishSummaryActions {
  onRetryFailed: () => void;
  onResumeRemaining: () => void;
  onDismiss: () => void;
}

const TITLES: Record<BatchTerminalRecord['terminalKind'], string> = {
  clean: 'Batch finished',
  'with-failures': 'Batch finished with failures',
  stopped: 'Batch stopped',
  halted: 'Batch halted'
};

function haltCause(reason: string | null): string {
  if (reason === 'cloudflare-challenge') {
    return 'Nexus Mods rate-limited the download (Cloudflare check). Open the mod page to clear verification, then resume remaining.';
  }
  if (reason) {
    return `Reason: ${reason}. Resume remaining to try this mod again.`;
  }
  return 'Resume remaining to try this mod again.';
}

function focusElement(el: HTMLElement | null | undefined): void {
  if (!el) return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    try {
      el.focus();
    } catch {
      // Nothing useful to land on.
    }
  }
}

export class FinishSummaryComponent {
  element: HTMLElement;

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'nextended-finish-summary';
    this.element.hidden = true;
  }

  clear(): void {
    this.element.innerHTML = '';
    this.element.hidden = true;
  }

  focusPrimary(): void {
    focusElement(this.element.querySelector<HTMLElement>('[data-summary-primary]'));
  }

  render(record: BatchTerminalRecord, actions: FinishSummaryActions): void {
    const { buckets } = record;
    const lines: string[] = [];
    lines.push(
      `<li>Handed off to ${escapeHtml(record.destinationLabel)}: <strong>${escapeHtml(String(buckets.handedOff))}</strong></li>`
    );
    lines.push(
      `<li>Skipped (already in saved progress): <strong>${escapeHtml(String(buckets.historySkipped))}</strong></li>`
    );
    lines.push(
      `<li>Skipped (Skip To): <strong>${escapeHtml(String(buckets.skipToSkipped))}</strong></li>`
    );
    if (record.failures.length > 0) {
      const names = record.failures
        .map((m) => `<li>${escapeHtml(m.file.mod.name || m.file.name || 'Unknown mod')}</li>`)
        .join('');
      lines.push(
        `<li>Failed: <strong>${escapeHtml(String(record.failures.length))}</strong><ul class="nextended-finish-names">${names}</ul></li>`
      );
    } else {
      lines.push('<li>Failed: <strong>0</strong></li>');
    }
    if (record.haltedMod) {
      const haltedName = record.haltedMod.file.mod.name || record.haltedMod.file.name || 'Unknown mod';
      lines.push(
        `<li>Halted at <strong>${escapeHtml(haltedName)}</strong>: ${escapeHtml(haltCause(record.haltedReason))}</li>`
      );
    }
    const remainingCount =
      record.terminalKind === 'with-failures' ? record.retryMods.length : record.remainder.length;
    if (remainingCount > 0) {
      lines.push(
        `<li>Remaining: <strong>${escapeHtml(String(remainingCount))}</strong> ${
          record.terminalKind === 'with-failures'
            ? 'failed mod(s) ready to retry.'
            : 'mod(s) not yet handed off.'
        }</li>`
      );
    }

    const isClean = record.terminalKind === 'clean';
    const primaryLabel =
      record.terminalKind === 'with-failures'
        ? `Retry failed (${record.retryMods.length})`
        : isClean
          ? 'Dismiss'
          : `Resume remaining (${record.remainder.length})`;

    this.element.innerHTML = `
      <div class="nextended-finish-title">${escapeHtml(TITLES[record.terminalKind])}</div>
      <ul class="nextended-finish-list">${lines.join('')}</ul>
      <div class="nextended-finish-actions">
        <button type="button" class="nextended-btn nextended-btn--primary" data-summary-primary data-summary-action="primary">${escapeHtml(primaryLabel)}</button>
        ${isClean ? '' : '<button type="button" class="nextended-btn nextended-btn--ghost" data-summary-action="dismiss">Dismiss</button>'}
      </div>
    `;
    this.element.hidden = false;

    const primaryBtn = this.element.querySelector<HTMLButtonElement>('[data-summary-action="primary"]');
    const dismissBtn = this.element.querySelector<HTMLButtonElement>('[data-summary-action="dismiss"]');
    if (record.terminalKind === 'with-failures') {
      primaryBtn?.addEventListener('click', () => actions.onRetryFailed());
    } else if (record.terminalKind === 'stopped' || record.terminalKind === 'halted') {
      primaryBtn?.addEventListener('click', () => actions.onResumeRemaining());
    } else {
      primaryBtn?.addEventListener('click', () => actions.onDismiss());
    }
    dismissBtn?.addEventListener('click', () => actions.onDismiss());
  }
}
