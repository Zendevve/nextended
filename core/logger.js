(function (root) {
  'use strict';

  const NC = (root.NexusCore = root.NexusCore || {});

  let toastContainer = null;
  let audioCtx = null;

  function isDebugEnabled() {
    return Boolean(NC.Storage?.getCachedConfig?.()?.notifications?.debugLogs);
  }

  function formatPrefix(scope) {
    return scope ? `[nextended:${scope}]` : '[nextended]';
  }

  function ensureToastContainer() {
    if (toastContainer && document.body.contains(toastContainer)) {
      return toastContainer;
    }
    toastContainer = document.createElement('div');
    toastContainer.id = 'nc-toast-stack';
    toastContainer.className = 'nc-toast-stack';
    toastContainer.setAttribute('data-nc-ui', 'toast');
    toastContainer.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastContainer);
    return toastContainer;
  }

  function showToast(message, type = 'info', duration = 4500) {
    const cfg = NC.Storage?.getCachedConfig?.();
    if (cfg && cfg.notifications && !cfg.notifications.showToasts) return;

    const stack = ensureToastContainer();
    const toast = document.createElement('div');
    toast.className = `nc-toast nc-toast--${type}`;

    const text = document.createElement('span');
    text.className = 'nc-toast__text';
    text.textContent = String(message);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'nc-toast__close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => removeToast(toast));

    toast.appendChild(text);
    toast.appendChild(closeBtn);
    stack.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('nc-toast--visible'));

    if (duration > 0) {
      setTimeout(() => removeToast(toast), duration);
    }
  }

  function removeToast(el) {
    if (!el || !el.parentNode) return;
    el.classList.remove('nc-toast--visible');
    setTimeout(() => el.remove(), 180);
  }

  // Zero-dependency Web Audio API subtle low-tone error cue
  function playErrorTone() {
    const cfg = NC.Storage?.getCachedConfig?.();
    if (cfg && cfg.notifications && !cfg.notifications.playErrorSound) return;

    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!audioCtx) audioCtx = new AudioContextCtor();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.18);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    } catch {
      // Audio playback may be blocked prior to user gesture
    }
  }

  NC.Logger = {
    debug(scope, ...args) {
      if (isDebugEnabled()) console.debug(formatPrefix(scope), ...args);
    },
    info(scope, ...args) {
      console.info(formatPrefix(scope), ...args);
    },
    warn(scope, ...args) {
      console.warn(formatPrefix(scope), ...args);
    },
    error(scope, ...args) {
      console.error(formatPrefix(scope), ...args);
    },
    toast: showToast,
    playErrorTone,
  };
})(globalThis);
