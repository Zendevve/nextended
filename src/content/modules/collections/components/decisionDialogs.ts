import { CollectionModFile } from '../../../../common/types';
import { escapeHtml } from '../utils/escapeHtml';
import { openDialog } from './dialogHost';

/**
 * Decision dialogs for the collection workspace: pre-start review, resume
 * choice, first-failure exception, and clear-history confirmation. Every
 * dialog resolves a named choice; dismissal resolves the abort value the
 * caller maps to its safe outcome (for clear-history that is "keep").
 */

export interface DecisionDialogContext {
  /** Element made inert while the dialog is open (the collection container). */
  inertTarget: HTMLElement | null;
  trigger?: HTMLElement | null;
  fallbackTrigger?: HTMLElement | null;
}

export type ReviewChoice = 'start' | 'abort';
export type ResumeChoice = 'skip' | 'start-over' | 'abort';
export type FailureChoice = 'continue' | 'stop' | 'abort';
export type ClearHistoryChoice = 'clear' | 'keep';

interface DialogMarkup {
  title: string;
  bodyHtml: string;
  footerHtml: string;
}

function buildDialog<T>(context: DecisionDialogContext, markup: DialogMarkup, abortValue: T, initialFocus: string) {
  const backdrop = document.createElement('div');
  backdrop.className = 'nextended-modal';
  backdrop.innerHTML = `
    <div class="nextended-dialog-panel">
      <div class="nextended-dialog-header">
        <h3 class="nextended-dialog-title">${escapeHtml(markup.title)}</h3>
        <button type="button" class="nextended-dialog-close" data-dialog-close aria-label="Close ${escapeHtml(markup.title.toLowerCase())} dialog">×</button>
      </div>
      <div class="nextended-dialog-body">${markup.bodyHtml}</div>
      <div class="nextended-dialog-footer">${markup.footerHtml}</div>
    </div>
  `;
  const panel = backdrop.firstElementChild as HTMLElement;
  const handle = openDialog<T>({
    backdrop,
    dialog: panel,
    inertTarget: context.inertTarget,
    trigger: context.trigger ?? null,
    fallbackTrigger: context.fallbackTrigger ?? null,
    initialFocus,
    abortValue
  });
  backdrop.querySelector('[data-dialog-close]')?.addEventListener('click', () => handle.close());
  return { handle, panel };
}

export interface ReviewDialogArgs {
  scopeLabel: string;
  modCount: number;
  totalSizeLabel: string;
  destinationLabel: string;
}

export function openReviewDialog(args: ReviewDialogArgs, context: DecisionDialogContext): Promise<ReviewChoice> {
  const { handle, panel } = buildDialog<ReviewChoice>(
    context,
    {
      title: 'Review download',
      bodyHtml: `
        <dl class="nextended-review-list">
          <dt>Scope</dt><dd>${escapeHtml(args.scopeLabel)}</dd>
          <dt>Mods</dt><dd>${escapeHtml(String(args.modCount))}</dd>
          <dt>Total size</dt><dd>${escapeHtml(args.totalSizeLabel)}</dd>
          <dt>Destination</dt><dd>${escapeHtml(args.destinationLabel)}</dd>
        </dl>`,
      footerHtml: `
        <span class="nextended-dialog-hint">Downloads start only after you confirm.</span>
        <button type="button" class="nextended-btn nextended-btn--ghost" data-choice="abort">Cancel</button>
        <button type="button" class="nextended-btn nextended-btn--primary" id="nd-review-start" data-choice="start">${args.modCount === 1 ? 'Start download of 1 mod' : `Start download of ${args.modCount} mods`}</button>`
    },
    'abort',
    '#nd-review-start'
  );
  panel.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((btn) => {
    btn.addEventListener('click', () => handle.close(btn.dataset.choice as ReviewChoice));
  });
  return handle.promise;
}

export function openResumeDialog(
  resumeCount: number,
  totalCount: number,
  context: DecisionDialogContext
): Promise<ResumeChoice> {
  const { handle, panel } = buildDialog<ResumeChoice>(
    context,
    {
      title: 'Resume this tier?',
      bodyHtml: `
        <p class="nextended-dialog-text">${escapeHtml(String(resumeCount))} of ${escapeHtml(String(totalCount))} mods in this tier are already in your saved progress.</p>
        <ul class="nextended-decision-list">
          <li><strong>Skip ${escapeHtml(String(resumeCount))} already-handed-off mods</strong> — they will not be downloaded again in this batch.</li>
          <li><strong>Start over</strong> — saved progress for this tier is cleared at the first successful hand-off, and all ${escapeHtml(String(totalCount))} mods are downloaded again.</li>
        </ul>`,
      footerHtml: `
        <span class="nextended-dialog-hint">Choose how to handle the already-handed-off mods.</span>
        <button type="button" class="nextended-btn nextended-btn--ghost" id="nd-resume-startover" data-choice="start-over">Start over — re-download all ${escapeHtml(String(totalCount))} mods</button>
        <button type="button" class="nextended-btn nextended-btn--primary" id="nd-resume-skip" data-choice="skip">Skip ${escapeHtml(String(resumeCount))} already-handed-off mods</button>`
    },
    'abort',
    '#nd-resume-skip'
  );
  panel.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((btn) => {
    btn.addEventListener('click', () => handle.close(btn.dataset.choice as ResumeChoice));
  });
  return handle.promise;
}

export function openFailureDialog(mod: CollectionModFile, context: DecisionDialogContext): Promise<FailureChoice> {
  const modName = mod.file.mod.name || mod.file.name || 'Unknown mod';
  const fileName = mod.file.name || modName;
  const { handle, panel } = buildDialog<FailureChoice>(
    context,
    {
      title: 'A mod failed to download',
      bodyHtml: `
        <p class="nextended-dialog-text"><strong>${escapeHtml(modName)}</strong> could not be downloaded.</p>
        <p class="nextended-dialog-text nextended-dialog-hint">File: ${escapeHtml(fileName)}</p>
        <p class="nextended-dialog-text">Continue collecting the rest of this batch, or stop the batch here. If you continue, later failures in this batch are collected and named in the finish summary instead of opening this dialog again.</p>`,
      footerHtml: `
        <span class="nextended-dialog-hint">The failed mod stays on the failed list either way.</span>
        <button type="button" class="nextended-btn nextended-btn--ghost" id="nd-failure-stop" data-choice="stop">Stop batch</button>
        <button type="button" class="nextended-btn nextended-btn--primary" id="nd-failure-continue" data-choice="continue">Continue collecting the rest</button>`
    },
    'abort',
    '#nd-failure-continue'
  );
  panel.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((btn) => {
    btn.addEventListener('click', () => handle.close(btn.dataset.choice as FailureChoice));
  });
  return handle.promise;
}

export function openClearHistoryDialog(context: DecisionDialogContext): Promise<ClearHistoryChoice> {
  const { handle, panel } = buildDialog<ClearHistoryChoice>(
    context,
    {
      title: 'Clear saved progress?',
      bodyHtml: `
        <p class="nextended-dialog-text">This forgets your saved handed-off history for this collection. Mods you already handed off may be downloaded again the next time you start a tier. This cannot be undone.</p>`,
      footerHtml: `
        <span class="nextended-dialog-hint">Saved progress for this collection only.</span>
        <button type="button" class="nextended-btn nextended-btn--ghost" id="nd-clear-keep" data-choice="keep">Keep saved progress</button>
        <button type="button" class="nextended-btn nextended-btn--danger" id="nd-clear-confirm" data-choice="clear">Clear saved progress</button>`
    },
    'keep',
    '#nd-clear-keep'
  );
  panel.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((btn) => {
    btn.addEventListener('click', () => handle.close(btn.dataset.choice as ClearHistoryChoice));
  });
  return handle.promise;
}
