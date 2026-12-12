import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CollectionToolbarComponent } from '../../src/content/modules/collections/components/collectionToolbar';
import { CollectionModFile } from '../../src/common/types';
import { StorageManager } from '../../src/common/storage';

const makeMod = (fileId: number, optional: boolean): CollectionModFile => ({
  fileId,
  optional,
  file: {
    fileId,
    name: `Mod ${fileId}.esp`,
    uri: `mod-${fileId}.esp`,
    size: 1024,
    version: '1.0',
    date: 1700000000000,
    mod: {
      modId: fileId + 500,
      name: `Mod ${fileId}`,
      version: '1.0',
      adult: false,
      game: { id: 1, domainName: 'skyrim' }
    }
  }
});

const MODS = [makeMod(1001, false), makeMod(1002, true)];

/** Toolbar binding is async (config load); flush microtasks plus a macrotask. */
async function flushBind(): Promise<void> {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await Promise.resolve();
}

async function makeToolbar(): Promise<CollectionToolbarComponent> {
  const toolbar = new CollectionToolbarComponent('skyrim', 'test-collection', {
    all: MODS,
    mandatory: [MODS[0]],
    optional: [MODS[1]]
  }, vi.fn());
  document.body.appendChild(toolbar.element);
  await flushBind();
  return toolbar;
}

const caret = (toolbar: CollectionToolbarComponent) =>
  toolbar.element.querySelector<HTMLButtonElement>('#moreOptionsBtn')!;

const menu = (toolbar: CollectionToolbarComponent) =>
  toolbar.element.querySelector<HTMLElement>('#moreOptionsMenu')!;

const statusLine = (toolbar: CollectionToolbarComponent) =>
  toolbar.element.querySelector<HTMLElement>('.nextended-panel-status')!;

describe('CollectionToolbarComponent disclosure menu and status line', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
  });

  it('names the caret as a disclosure and starts collapsed with a scoped closed style', async () => {
    const toolbar = await makeToolbar();
    const btn = caret(toolbar);

    expect(btn.getAttribute('aria-label')).toBe('More collection download options');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(btn.getAttribute('aria-controls')).toBe('moreOptionsMenu');
    expect(btn.getAttribute('aria-haspopup')).toBeNull();
    expect(menu(toolbar).classList.contains('nextended-menu-closed')).toBe(true);
  });

  it('toggles expanded state on activation', async () => {
    const toolbar = await makeToolbar();
    const btn = caret(toolbar);

    btn.click();
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(menu(toolbar).classList.contains('nextended-menu-closed')).toBe(false);

    btn.click();
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(menu(toolbar).classList.contains('nextended-menu-closed')).toBe(true);
  });

  it('closes on Escape and returns focus to the caret', async () => {
    const toolbar = await makeToolbar();
    const btn = caret(toolbar);
    btn.click();
    expect(btn.getAttribute('aria-expanded')).toBe('true');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(btn);
  });

  it('closes on an outside click', async () => {
    const toolbar = await makeToolbar();
    const btn = caret(toolbar);
    btn.click();
    expect(btn.getAttribute('aria-expanded')).toBe('true');

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes when focus leaves the caret and menu container', async () => {
    const toolbar = await makeToolbar();
    const btn = caret(toolbar);
    btn.click();
    expect(btn.getAttribute('aria-expanded')).toBe('true');

    const outside = document.createElement('button');
    outside.textContent = 'Elsewhere';
    document.body.appendChild(outside);
    btn.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }));

    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows and announces panel status through the status line setter', async () => {
    const toolbar = await makeToolbar();
    const line = statusLine(toolbar);

    expect(line.getAttribute('role')).toBe('status');
    expect(line.hasAttribute('hidden')).toBe(true);

    toolbar.setStatus('Saved progress cleared for this collection');

    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe('Saved progress cleared for this collection');
  });

  it('dispose removes the document listeners', async () => {
    const toolbar = await makeToolbar();
    const btn = caret(toolbar);
    btn.click();
    expect(btn.getAttribute('aria-expanded')).toBe('true');

    toolbar.dispose();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    // Listeners are gone: the menu state no longer reacts to document events.
    expect(btn.getAttribute('aria-expanded')).toBe('true');
  });
});

describe('CollectionToolbarComponent clear saved progress', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
  });

  async function seedTwoCollections(): Promise<void> {
    await StorageManager.setHistory({
      skyrim: { 'test-collection': { all: [1], mandatory: [], optional: [] } },
      'other-game': { other: { all: [9], mandatory: [], optional: [] } }
    });
  }

  async function openClearDialog(toolbar: CollectionToolbarComponent): Promise<void> {
    caret(toolbar).click();
    toolbar.element.querySelector<HTMLElement>('#btnClearHistory')!.click();
    await flushBind();
    expect(document.querySelector('#nd-clear-keep')).not.toBeNull();
  }

  it('keeps history untouched when the confirmation is declined, with focus on Keep first', async () => {
    await seedTwoCollections();
    const toolbar = await makeToolbar();

    await openClearDialog(toolbar);
    expect(document.activeElement?.id).toBe('nd-clear-keep');

    document.querySelector<HTMLElement>('#nd-clear-keep')!.click();
    await flushBind();

    const history = await StorageManager.getHistory();
    expect(history.skyrim['test-collection'].all).toEqual([1]);
    expect(statusLine(toolbar).hidden).toBe(true);
  });

  it('clears only this collection on confirm and reports on the panel status line', async () => {
    await seedTwoCollections();
    const toolbar = await makeToolbar();

    await openClearDialog(toolbar);
    document.querySelector<HTMLElement>('#nd-clear-confirm')!.click();
    await flushBind();
    await flushBind();

    const history = await StorageManager.getHistory();
    expect(history.skyrim['test-collection']).toBeUndefined();
    expect(history['other-game'].other.all).toEqual([9]);
    expect(statusLine(toolbar).textContent).toContain('Saved progress cleared');
    expect(document.activeElement).toBe(caret(toolbar));
  });

  it('reports failure on the status line and leaves history in place when the write fails', async () => {
    await seedTwoCollections();
    const toolbar = await makeToolbar();
    vi.spyOn(StorageManager, 'setHistory').mockRejectedValueOnce(new Error('quota exceeded'));

    await openClearDialog(toolbar);
    document.querySelector<HTMLElement>('#nd-clear-confirm')!.click();
    await flushBind();
    await flushBind();

    expect(statusLine(toolbar).textContent).toContain('could not be cleared');
    const history = await StorageManager.getHistory();
    expect(history.skyrim['test-collection'].all).toEqual([1]);
  });
});
