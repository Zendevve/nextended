(function (root) {
  'use strict';

  const NC = (root.NexusCore = root.NexusCore || {});
  const MODULE_ORDER = ['instantDownload', 'archiveUnlocker', 'collectionDownloader'];
  const activeSet = new Set();

  function reconcileModules(cfg) {
    for (const id of MODULE_ORDER) {
      const mod = NC.Modules?.[id];
      if (!mod) continue;

      const shouldRun = Boolean(cfg.enabled && cfg.modules?.[id]);
      const isRunning = activeSet.has(id);

      if (shouldRun && !isRunning) {
        try {
          mod.mount();
          activeSet.add(id);
        } catch (err) {
          NC.Logger.error('Bootstrap', `Failed to mount ${id}:`, err);
        }
      } else if (!shouldRun && isRunning) {
        try {
          mod.teardown();
        } catch (err) {
          NC.Logger.error('Bootstrap', `Failed to tear down ${id}:`, err);
        }
        activeSet.delete(id);
      } else if (shouldRun && isRunning) {
        try {
          mod.onConfigChange?.(cfg);
        } catch (err) {
          NC.Logger.error('Bootstrap', `onConfigChange error in ${id}:`, err);
        }
      }
    }
  }

  async function boot() {
    const cfg = await NC.Storage.loadConfig();

    NC.Router.onRouteChange((nextUrl, prevUrl, ctx) => {
      for (const id of activeSet) {
        try {
          NC.Modules[id]?.onRouteChange?.(nextUrl, prevUrl, ctx);
        } catch (err) {
          NC.Logger.error('Bootstrap', `onRouteChange error in ${id}:`, err);
        }
      }
    });

    NC.Router.onDomMutation((ctx) => {
      for (const id of activeSet) {
        try {
          NC.Modules[id]?.onDomUpdate?.(ctx);
        } catch (err) {
          NC.Logger.error('Bootstrap', `onDomUpdate error in ${id}:`, err);
        }
      }
    });

    NC.Router.onPageHide(() => {
      for (const id of activeSet) {
        try {
          NC.Modules[id]?.onPageHide?.();
        } catch {}
      }
    });

    NC.Storage.subscribe((nextCfg) => {
      reconcileModules(nextCfg);
    });

    // Respond to popup page-context pings
    if (chrome?.runtime?.onMessage) {
      chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (msg?.type === 'NC_GET_PAGE_STATUS') {
          sendResponse({
            ok: true,
            context: NC.DOM.getPageContext(location.href),
            activeModules: [...activeSet],
            url: location.href,
          });
          return false;
        }
        return false;
      });
    }

    NC.Router.start();
    reconcileModules(cfg);
    NC.Logger.info('Bootstrap', `Initialized v${NC.VERSION}`, {
      active: [...activeSet],
      page: NC.DOM.getPageContext(location.href).kind,
    });
  }

  boot();
})(globalThis);
