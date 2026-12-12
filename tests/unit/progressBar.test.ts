import { describe, it, expect, beforeEach } from 'vitest';
import { ProgressBarComponent, ProgressBarStatus } from '../../src/content/modules/collections/components/progressBar';

function makeBar(): ProgressBarComponent {
  const bar = new ProgressBarComponent();
  document.body.appendChild(bar.element);
  return bar;
}

const pauseBtn = (bar: ProgressBarComponent) =>
  bar.element.querySelector<HTMLButtonElement>('#playPauseBtn')!;

const stopBtn = (bar: ProgressBarComponent) =>
  bar.element.querySelector<HTMLButtonElement>('#stopBtn')!;

const skipBtn = (bar: ProgressBarComponent) =>
  bar.element.querySelector<HTMLButtonElement>('#skipNextBtn')!;

const waitStatus = (bar: ProgressBarComponent) =>
  bar.element.querySelector<HTMLElement>('#waitStatus')!;

const skipInput = (bar: ProgressBarComponent) =>
  bar.element.querySelector<HTMLInputElement>('#skipToIndexInput')!;

const skipByBtn = (bar: ProgressBarComponent) =>
  bar.element.querySelector<HTMLElement>('#skipToIndexBtn')!;

describe('ProgressBarComponent running controls', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('names pause/resume and stop controls and syncs pressed state', () => {
    const bar = makeBar();

    expect(pauseBtn(bar).getAttribute('aria-label')).toBe('Pause downloads');
    expect(pauseBtn(bar).getAttribute('aria-pressed')).toBe('false');
    expect(stopBtn(bar).getAttribute('aria-label')).toBe('Stop batch download');
    expect(skipInput(bar).getAttribute('aria-label')).toBe('Skip to mod number');

    bar.setStatus(ProgressBarStatus.PAUSED);
    expect(pauseBtn(bar).getAttribute('aria-label')).toBe('Resume downloads');
    expect(pauseBtn(bar).getAttribute('aria-pressed')).toBe('true');

    bar.setStatus(ProgressBarStatus.DOWNLOADING);
    expect(pauseBtn(bar).getAttribute('aria-label')).toBe('Pause downloads');
    expect(pauseBtn(bar).getAttribute('aria-pressed')).toBe('false');
  });

  it('shows a deferred-effect note while paused outside a wait', () => {
    const bar = makeBar();

    bar.setStatus(ProgressBarStatus.PAUSED);
    expect(waitStatus(bar).hidden).toBe(false);
    expect(waitStatus(bar).textContent).toContain('after the current mod settles');

    bar.setStatus(ProgressBarStatus.DOWNLOADING);
    expect(waitStatus(bar).hidden).toBe(true);
  });

  it('renders the active wait, names the skip control, and inactivates it afterwards', () => {
    const bar = makeBar();
    const skip = skipBtn(bar);

    expect(skip.disabled).toBe(true);
    expect(skip.getAttribute('aria-disabled')).toBe('true');

    bar.setWait('cooldown', 125);
    expect(waitStatus(bar).hidden).toBe(false);
    expect(waitStatus(bar).textContent).toContain('Rate-limit cooldown: 2m 5s remaining');
    // The rate-limit cooldown is always active: named, but never skippable.
    expect(skip.textContent).toContain('Skip cooldown');
    expect(skip.disabled).toBe(true);
    expect(skip.getAttribute('aria-disabled')).toBe('true');

    bar.setWait('pacing pause', 30);
    expect(skip.textContent).toContain('Skip pacing pause');
    expect(skip.disabled).toBe(false);
    expect(skip.getAttribute('aria-disabled')).toBeNull();

    bar.setWait(null);
    expect(waitStatus(bar).hidden).toBe(true);
    expect(skip.textContent).toContain('Skip pause');
    expect(skip.disabled).toBe(true);
    expect(skip.getAttribute('aria-disabled')).toBe('true');
  });

  it('moves focus to pause/resume when inactivation would strand it on Skip', () => {
    const bar = makeBar();
    bar.setWait('pacing pause', 30);
    skipBtn(bar).focus();
    expect(document.activeElement).toBe(skipBtn(bar));

    bar.setWait(null);

    expect(document.activeElement).toBe(pauseBtn(bar));
  });

  it('marks paused waits and keeps skip from changing pause state', () => {
    const bar = makeBar();
    bar.setStatus(ProgressBarStatus.PAUSED);
    bar.setWait('pacing pause', 65);

    expect(waitStatus(bar).textContent).toContain('Waiting 1m 5s before next download');
    expect(waitStatus(bar).textContent).toContain('(paused)');

    skipBtn(bar).click();
    expect(bar.skipPause).toBe(true);
    expect(bar.isPaused()).toBe(true);
  });

  it('arms nothing when the inactive skip control is clicked', () => {
    const bar = makeBar();
    const skip = skipBtn(bar);
    expect(skip.disabled).toBe(true);

    skip.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(bar.skipPause).toBe(false);
  });

  it('announces transitions through the polite and assertive live regions', () => {
    const bar = makeBar();
    const polite = bar.element.querySelector('[data-live-polite]');
    const assertive = bar.element.querySelector('[data-live-assertive]');

    bar.announcePolite('Pacing pause started.');
    expect(polite?.textContent).toBe('Pacing pause started.');

    bar.announceAssertive('Batch halted.');
    expect(assertive?.textContent).toBe('Batch halted.');
    expect(polite?.textContent).toBe('Pacing pause started.');
  });

  it('explains an invalid skip-to range, keeps focus, and records no jump', () => {
    const bar = makeBar();
    bar.setModsCount(10);
    bar.setProgress(2);
    const input = skipInput(bar);
    input.value = '2';

    skipByBtn(bar).click();

    const msg = bar.element.querySelector<HTMLElement>('#skipToRangeMsg')!;
    expect(msg.hidden).toBe(false);
    expect(msg.textContent).toBe('Enter a number from 3 to 10');
    expect(bar.element.querySelector('[data-live-polite]')?.textContent).toBe(
      'Enter a number from 3 to 10'
    );
    expect(bar.skipTo).toBe(false);
    expect(document.activeElement).toBe(input);
  });

  it('records a valid skip-to while paused without resuming, and clears the range message', () => {
    const bar = makeBar();
    bar.setModsCount(10);
    bar.setProgress(2);
    bar.setStatus(ProgressBarStatus.PAUSED);
    const input = skipInput(bar);

    input.value = '99';
    skipByBtn(bar).click();
    expect(bar.element.querySelector<HTMLElement>('#skipToRangeMsg')!.hidden).toBe(false);

    input.value = '5';
    skipByBtn(bar).click();

    expect(bar.skipTo).toBe(true);
    expect(bar.skipToIndex).toBe(5);
    expect(bar.isPaused()).toBe(true);
    expect(bar.element.querySelector<HTMLElement>('#skipToRangeMsg')!.hidden).toBe(true);
  });
});
