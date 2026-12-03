(function (root) {
  'use strict';

  const NC = (root.NexusCore = root.NexusCore || {});

  const routeListeners = new Set();
  const domListeners = new Set();
  const pageHideListeners = new Set();
  const pageShowListeners = new Set();

  let started = false;
  let lastUrl = location.href;
  let mutationTimer = null;
  let observer = null;

  function emitRouteChange() {
    const nextUrl = location.href;
    if (nextUrl === lastUrl) return;
    const prevUrl = lastUrl;
    lastUrl = nextUrl;
    const ctx = NC.DOM.getPageContext(nextUrl);
    NC.Logger.debug('Router', 'Route changed:', prevUrl, '->', nextUrl, ctx);
    for (const fn of routeListeners) {
      try {
        fn(nextUrl, prevUrl, ctx);
      } catch (err) {
        NC.Logger.error('Router', 'Route listener error:', err);
      }
    }
  }

  function emitDomMutation() {
    // Also catch SPA navigations that didn't go through patched history calls
    if (location.href !== lastUrl) {
      emitRouteChange();
    }
    const ctx = NC.DOM.getPageContext(location.href);
    for (const fn of domListeners) {
      try {
        fn(ctx);
      } catch (err) {
        NC.Logger.error('Router', 'DOM listener error:', err);
      }
    }
  }

  function start() {
    if (started) return;
    started = true;

    const origPush = history.pushState;
    const origReplace = history.replaceState;

    history.pushState = function (...args) {
      const res = origPush.apply(this, args);
      emitRouteChange();
      return res;
    };
    history.replaceState = function (...args) {
      const res = origReplace.apply(this, args);
      emitRouteChange();
      return res;
    };

    window.addEventListener('popstate', emitRouteChange);
    window.addEventListener('hashchange', emitRouteChange);
    window.addEventListener('pagehide', () => {
      for (const fn of pageHideListeners) {
        try { fn(); } catch {}
      }
    });
    window.addEventListener('pageshow', () => {
      emitDomMutation();
      for (const fn of pageShowListeners) {
        try { fn(); } catch {}
      }
    });

    if (document.body) {
      observer = new MutationObserver(() => {
        if (mutationTimer) clearTimeout(mutationTimer);
        mutationTimer = setTimeout(emitDomMutation, 150);
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  NC.Router = {
    start,
    onRouteChange(fn) {
      routeListeners.add(fn);
      return () => routeListeners.delete(fn);
    },
    onDomMutation(fn) {
      domListeners.add(fn);
      return () => domListeners.delete(fn);
    },
    onPageHide(fn) {
      pageHideListeners.add(fn);
      return () => pageHideListeners.delete(fn);
    },
    onPageShow(fn) {
      pageShowListeners.add(fn);
      return () => pageShowListeners.delete(fn);
    },
    triggerDomScan: emitDomMutation,
  };
})(globalThis);
