import { describe, it, expect, beforeEach } from 'vitest';
import {
  openReviewDialog,
  openResumeDialog,
  openFailureDialog,
  openClearHistoryDialog,
  DecisionDialogContext
} from '../../src/content/modules/collections/components/decisionDialogs';
import { CollectionModFile } from '../../src/common/types';

function setup(): { context: DecisionDialogContext; trigger: HTMLButtonElement } {
  document.body.innerHTML = '';
  const container = document.createElement('div');
  container.id = 'nextended-collection-container';
  const trigger = document.createElement('button');
  trigger.id = 'triggerBtn';
  trigger.textContent = 'Open';
  container.appendChild(trigger);
  document.body.appendChild(container);
  return { context: { inertTarget: container, trigger, fallbackTrigger: trigger }, trigger };
}

const payloadMod = (name: string): CollectionModFile =>
  ({
    fileId: 42,
    optional: false,
    file: {
      fileId: 42,
      name: 'Payload.esp',
      uri: 'payload.esp',
      size: 1024,
      version: '1.0',
      date: 1700000000000,
      mod: {
        modId: 7,
        name,
        version: '1.0',
        adult: false,
        game: { id: 1, domainName: 'skyrim' }
      }
    }
  }) as CollectionModFile;

describe('decision dialogs', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('review: focuses Start, shows scope facts, and resolves start on the primary action', async () => {
    const { context } = setup();
    const promise = openReviewDialog(
      { scopeLabel: 'Mandatory mods only', modCount: 3, totalSizeLabel: '12.00 MB', destinationLabel: 'Browser Download' },
      context
    );

    expect(document.activeElement?.id).toBe('nd-review-start');
    const text = document.body.textContent ?? '';
    expect(text).toContain('Mandatory mods only');
    expect(text).toContain('12.00 MB');
    expect(text).toContain('Browser Download');
    expect(document.querySelector('#nd-review-start')?.textContent).toContain('Start download of 3 mods');

    document.querySelector<HTMLElement>('#nd-review-start')!.click();
    await expect(promise).resolves.toBe('start');
  });

  it('review: Escape and Cancel both resolve abort', async () => {
    const { context } = setup();
    const escaped = openReviewDialog(
      { scopeLabel: 'Selected mods', modCount: 1, totalSizeLabel: '1.00 MB', destinationLabel: 'Browser Download' },
      context
    );
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await expect(escaped).resolves.toBe('abort');

    const cancelled = openReviewDialog(
      { scopeLabel: 'Selected mods', modCount: 1, totalSizeLabel: '1.00 MB', destinationLabel: 'Browser Download' },
      context
    );
    document.querySelector<HTMLElement>('[data-choice="abort"]')!.click();
    await expect(cancelled).resolves.toBe('abort');
  });

  it('resume: focuses Skip by default and resolves start-over from its labelled action', async () => {
    const { context } = setup();
    const promise = openResumeDialog(2, 5, context);

    expect(document.activeElement?.id).toBe('nd-resume-skip');
    expect(document.body.textContent).toContain('2 of 5 mods');
    expect(document.querySelector('#nd-resume-skip')?.textContent).toContain('Skip 2 already-handed-off mods');
    expect(document.querySelector('#nd-resume-startover')?.textContent).toContain('Start over');

    document.querySelector<HTMLElement>('#nd-resume-startover')!.click();
    await expect(promise).resolves.toBe('start-over');
  });

  it('failure: names the mod as inert text and resolves continue and stop choices', async () => {
    const { context } = setup();
    const payload = '<img src="x" onerror="alert(1)">';
    const continued = openFailureDialog(payloadMod(payload), context);

    expect(document.querySelector('#nd-failure-continue')?.textContent).toContain('Continue collecting');
    expect(document.body.textContent).toContain(payload);
    expect(document.querySelector('img')).toBeNull();
    expect(document.activeElement?.id).toBe('nd-failure-continue');

    document.querySelector<HTMLElement>('#nd-failure-continue')!.click();
    await expect(continued).resolves.toBe('continue');

    const stopped = openFailureDialog(payloadMod('Ordinary Mod'), context);
    document.querySelector<HTMLElement>('#nd-failure-stop')!.click();
    await expect(stopped).resolves.toBe('stop');
  });

  it('clear-history: focuses Keep and resolves keep on dismissal, clear only on confirm', async () => {
    const { context } = setup();
    const dismissed = openClearHistoryDialog(context);
    expect(document.activeElement?.id).toBe('nd-clear-keep');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await expect(dismissed).resolves.toBe('keep');

    const confirmed = openClearHistoryDialog(context);
    document.querySelector<HTMLElement>('#nd-clear-confirm')!.click();
    await expect(confirmed).resolves.toBe('clear');
  });
});
