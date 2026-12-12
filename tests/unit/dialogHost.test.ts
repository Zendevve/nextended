import { describe, it, expect, beforeEach } from 'vitest';
import { openDialog, closeAllDialogs } from '../../src/content/modules/collections/components/dialogHost';

/**
 * Build a trigger outside the dialog, an inert target (the collection
 * container), and a backdrop/dialog pair that the host appends itself.
 */
function setup() {
  document.body.innerHTML = '';
  const container = document.createElement('div');
  container.id = 'nextended-collection-container';
  const trigger = document.createElement('button');
  trigger.id = 'triggerBtn';
  trigger.textContent = 'Open';
  container.appendChild(trigger);
  document.body.appendChild(container);

  const backdrop = document.createElement('div');
  backdrop.className = 'nextended-modal';
  const dialog = document.createElement('div');
  dialog.innerHTML = `
    <h2>Test dialog</h2>
    <button id="firstBtn">First</button>
    <button id="secondBtn">Second</button>
  `;
  backdrop.appendChild(dialog);

  return { container, trigger, backdrop, dialog };
}

const openTestDialog = (overrides: Partial<Parameters<typeof openDialog>[0]> = {}, parts = setup()) => {
  const handle = openDialog({
    backdrop: parts.backdrop,
    dialog: parts.dialog,
    inertTarget: parts.container,
    trigger: parts.trigger,
    initialFocus: '#firstBtn',
    abortValue: 'abort',
    ...overrides
  });
  return { ...parts, handle };
};

describe('openDialog (shared dialog host)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('appends the backdrop, labels the dialog, inerts the target, and moves focus in', () => {
    const { container, backdrop, dialog, handle } = openTestDialog();

    expect(document.body.contains(backdrop)).toBe(true);
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const headingId = dialog.getAttribute('aria-labelledby');
    expect(headingId).toBeTruthy();
    expect(dialog.querySelector('h2')!.id).toBe(headingId);
    expect(container.hasAttribute('inert')).toBe(true);
    expect(document.activeElement?.id).toBe('firstBtn');

    handle.close('done');
  });

  it('resolves the abort value on Escape and restores the inert target and focus', async () => {
    const { container, trigger, handle } = openTestDialog();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await expect(handle.promise).resolves.toBe('abort');
    expect(handle.closed).toBe(true);
    expect(container.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('resolves the abort value on a backdrop self-click', async () => {
    const { backdrop, handle } = openTestDialog();

    backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await expect(handle.promise).resolves.toBe('abort');
  });

  it('wraps Tab from the last focusable back to the first', () => {
    const { dialog, handle } = openTestDialog();
    const second = dialog.querySelector<HTMLButtonElement>('#secondBtn')!;
    second.focus();
    expect(document.activeElement).toBe(second);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));

    expect(document.activeElement?.id).toBe('firstBtn');
    handle.close();
  });

  it('resolves only once when closed twice', async () => {
    const { handle } = openTestDialog();

    handle.close('first-choice');
    handle.close('second-choice');

    await expect(handle.promise).resolves.toBe('first-choice');
  });

  it('suppresses focus restore when closed with suppression (teardown path)', async () => {
    const { trigger, handle } = openTestDialog();

    handle.close(undefined, { suppressFocusRestore: true });

    await expect(handle.promise).resolves.toBe('abort');
    expect(document.activeElement).not.toBe(trigger);
  });

  it('closeAllDialogs settles every open dialog to its abort value', async () => {
    const first = openTestDialog();
    const second = openTestDialog();

    closeAllDialogs({ suppressFocusRestore: true });

    await expect(first.handle.promise).resolves.toBe('abort');
    await expect(second.handle.promise).resolves.toBe('abort');
  });
});
