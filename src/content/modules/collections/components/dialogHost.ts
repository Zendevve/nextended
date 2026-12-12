/**
 * Shared dialog host for the collection workspace.
 *
 * One opener owns the lifecycle every dialog needs: labelling, trigger
 * capture, initial focus, Tab containment, inert background, backdrop and
 * Escape dismissal, focus return, and a result promise that never rejects.
 * Dismissal by Escape, backdrop, or teardown resolves the caller's abort
 * value; explicit choices resolve their own value.
 */

import { focusElement } from '../utils/focusElement';

export interface DialogCloseOptions {
  /** Skip returning focus to the trigger (used on engine teardown). */
  suppressFocusRestore?: boolean;
}

export interface DialogHandle<T = unknown> {
  promise: Promise<T>;
  close: (value?: T, options?: DialogCloseOptions) => void;
  readonly closed: boolean;
}

export interface OpenDialogOptions<T = unknown> {
  /** Backdrop root element; appended to `document.body` by the host. */
  backdrop: HTMLElement;
  /** Element that carries `role="dialog"`; defaults to the backdrop's first element child. */
  dialog?: HTMLElement | null;
  /** Element made inert while the dialog is open (usually the collection container). */
  inertTarget?: HTMLElement | null;
  /** Element focus returns to on close; resolved at open time when omitted. */
  trigger?: HTMLElement | null;
  /** Focus target when the captured trigger is unusable or gone. */
  fallbackTrigger?: HTMLElement | null;
  /** Selector inside the backdrop, or an element, to focus first. */
  initialFocus?: string | HTMLElement | null;
  /** Value resolved on Escape, backdrop click, or teardown. */
  abortValue?: T;
  /** Runs during close, before the promise resolves. */
  onClose?: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let titleSeq = 0;
const activeHandles = new Set<DialogHandle<unknown>>();

/**
 * Visibility without layout: walk ancestors looking for a computed
 * `display:none` / `visibility:hidden`. Geometry checks alone would empty
 * the list under happy-dom, which has no layout at all.
 */
function isVisible(el: HTMLElement): boolean {
  let node: HTMLElement | null = el;
  while (node) {
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    node = node.parentElement;
  }
  return true;
}

function isFocusable(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if ('disabled' in el && (el as HTMLButtonElement).disabled) return false;
  if (el.tabIndex < 0) return false;
  return isVisible(el);
}

function focusablesWithin(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isFocusable);
}

function usableTrigger(el: HTMLElement | null | undefined, backdrop: HTMLElement): boolean {
  return (
    !!el &&
    el.isConnected &&
    el !== document.body &&
    !backdrop.contains(el) &&
    isFocusable(el)
  );
}

function resolveTrigger(
  explicit: HTMLElement | null | undefined,
  fallback: HTMLElement | null | undefined,
  backdrop: HTMLElement
): HTMLElement | null {
  if (usableTrigger(explicit, backdrop)) return explicit!;
  const active = document.activeElement;
  if (active instanceof HTMLElement && usableTrigger(active, backdrop)) return active;
  if (usableTrigger(fallback, backdrop)) return fallback!;
  return null;
}

export function openDialog<T = unknown>(options: OpenDialogOptions<T>): DialogHandle<T> {
  const { backdrop } = options;
  const abortValue = options.abortValue;
  const dialogEl: HTMLElement =
    options.dialog ?? (backdrop.firstElementChild as HTMLElement | null) ?? backdrop;

  dialogEl.setAttribute('role', 'dialog');
  dialogEl.setAttribute('aria-modal', 'true');
  const heading = dialogEl.querySelector<HTMLElement>('h1, h2, h3, h4');
  if (heading) {
    if (!heading.id) heading.id = `nextended-dialog-title-${++titleSeq}`;
    dialogEl.setAttribute('aria-labelledby', heading.id);
  }

  const capturedTrigger = resolveTrigger(options.trigger, options.fallbackTrigger, backdrop);

  let resolveResult: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    resolveResult = resolve;
  });

  const inertTarget = options.inertTarget ?? null;
  const hadInert = inertTarget ? inertTarget.hasAttribute('inert') : false;
  if (inertTarget && !hadInert) {
    inertTarget.setAttribute('inert', '');
    try {
      inertTarget.inert = true;
    } catch {
      // Attribute alone carries the semantics where the property is unknown.
    }
  }

  let closed = false;
  const handle: DialogHandle<T> = {
    promise,
    get closed() {
      return closed;
    },
    close(value?: T, closeOptions?: DialogCloseOptions) {
      if (closed) return;
      closed = true;
      window.removeEventListener('keydown', onKeyDown);
      backdrop.removeEventListener('click', onBackdropClick);
      if (inertTarget && !hadInert) {
        inertTarget.removeAttribute('inert');
        try {
          inertTarget.inert = false;
        } catch {
          // Attribute removal above already carries the semantics.
        }
      }
      const restoreTarget = closeOptions?.suppressFocusRestore
        ? null
        : usableTrigger(capturedTrigger, backdrop)
          ? capturedTrigger
          : usableTrigger(options.fallbackTrigger, backdrop)
            ? options.fallbackTrigger
            : null;
      backdrop.remove();
      activeHandles.delete(handle as DialogHandle<unknown>);
      try {
        options.onClose?.();
      } finally {
        resolveResult(value === undefined ? (abortValue as T) : value);
        if (restoreTarget && restoreTarget.isConnected) focusElement(restoreTarget);
      }
    }
  };

  function onKeyDown(e: KeyboardEvent): void {
    if (closed) return;
    if (e.key === 'Escape') {
      handle.close();
      return;
    }
    if (e.key !== 'Tab') return;
    const all = backdrop.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    let first: HTMLElement | null = null;
    for (const el of all) {
      if (isFocusable(el)) {
        first = el;
        break;
      }
    }
    if (!first) {
      e.preventDefault();
      focusElement(dialogEl);
      return;
    }
    let last = first;
    for (let i = all.length - 1; i >= 0; i--) {
      const el = all[i];
      if (isFocusable(el)) {
        last = el;
        break;
      }
    }
    const active = document.activeElement;
    if (!active || !backdrop.contains(active)) {
      e.preventDefault();
      focusElement(e.shiftKey ? last : first);
      return;
    }
    if (e.shiftKey && active === first) {
      e.preventDefault();
      focusElement(last);
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      focusElement(first);
    }
  }

  function onBackdropClick(e: MouseEvent): void {
    if (e.target === backdrop) handle.close();
  }

  window.addEventListener('keydown', onKeyDown);
  backdrop.addEventListener('click', onBackdropClick);
  activeHandles.add(handle as DialogHandle<unknown>);

  if (!backdrop.isConnected) document.body.appendChild(backdrop);

  const focusables = focusablesWithin(backdrop);
  let initial: HTMLElement | null = null;
  if (typeof options.initialFocus === 'string') {
    const requested = backdrop.querySelector<HTMLElement>(options.initialFocus);
    if (requested && focusables.includes(requested)) initial = requested;
  } else if (options.initialFocus instanceof HTMLElement && focusables.includes(options.initialFocus)) {
    initial = options.initialFocus;
  }
  initial ??= focusables[0] ?? null;
  if (initial) {
    focusElement(initial);
  } else {
    dialogEl.tabIndex = -1;
    focusElement(dialogEl);
  }

  return handle;
}

/** Settle every open dialog to its abort value (engine teardown). */
export function closeAllDialogs(options?: DialogCloseOptions): void {
  for (const handle of [...activeHandles]) {
    handle.close(undefined, options);
  }
}
