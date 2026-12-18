(function (root) {
  'use strict';

  const NC = (root.NexusCore = root.NexusCore || {});

  NC.VERSION = globalThis.chrome?.runtime?.getManifest?.()?.version || '1.1.0';

  NC.STORAGE_KEYS = {
    CONFIG: 'nc_config_v1',
    COLLECTION_HISTORY: 'nc_collection_history_v1',
    RATE_LIMIT_STATE: 'nc_rate_limit_v1',
  };

  NC.DEFAULT_CONFIG = {
    enabled: true,

    // Independent module switches — any combination (0, 1, 2, or 3) works cleanly
    modules: {
      instantDownload: true,
      archiveUnlocker: true,
      collectionDownloader: true,
    },

    // Shared network & UI settings
    network: {
      requestMethod: 'fetch', // 'fetch' (in-page browser clearance) | 'bg' (background service worker)
      challengeRetry: true,   // retry CF-challenged background requests in-page
      requestTimeout: 30000,
      vpnMode: false,         // fallback redirect to page on challenge/error
    },

    notifications: {
      showToasts: true,
      showBrowserAlerts: false,
      playErrorSound: true,
      debugLogs: false,
    },

    // Module 1: Instant Download & Bypass Engine
    instantDownload: {
      autoStartDownload: true,
      autoCloseTab: true,
      closeTabDelay: 2000,
      skipRequirements: true,
      overrideFileNames: false,
      forceModManagerDownload: false,
      colorDownloadButtons: false,
      autoRecoverErrorPage: true,
    },

    // Module 2: Archive File Unlocker
    archiveUnlocker: {
      showArchiveFooterLink: true,
      forceUnlockDisabled: true,
      skipUnsafeFiles: true,
      usePopupLinksWhenDirectOff: false,
    },

    // Module 3: Collection Batch Downloader
    collectionDownloader: {
      downloadMethod: 'vortex', // 'vortex' | 'browser'
      downloadSpeedMbps: 1.5,
      extraPauseSeconds: 5,
      rateLimitThreshold: 200,
      rateLimitCooldownSec: 300,
      bypassAdsCookie: true,
      autoExpandLogs: true,
    },
  };

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function clampNumber(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function mergeConfig(raw) {
    const base = deepClone(NC.DEFAULT_CONFIG);
    if (!isPlainObject(raw)) return base;

    if (typeof raw.enabled === 'boolean') base.enabled = raw.enabled;

    for (const section of [
      'modules',
      'network',
      'notifications',
      'instantDownload',
      'archiveUnlocker',
      'collectionDownloader',
    ]) {
      if (isPlainObject(raw[section])) {
        for (const key of Object.keys(base[section])) {
          const incoming = raw[section][key];
          const expectedType = typeof base[section][key];
          if (typeof incoming === expectedType) {
            base[section][key] = incoming;
          }
        }
      }
    }

    // Enum & numeric guardrails
    if (!['fetch', 'bg'].includes(base.network.requestMethod)) {
      base.network.requestMethod = 'fetch';
    }
    base.network.requestTimeout = clampNumber(base.network.requestTimeout, 5000, 120000, 30000);
    base.instantDownload.closeTabDelay = clampNumber(base.instantDownload.closeTabDelay, 250, 30000, 2000);

    if (!['vortex', 'browser'].includes(base.collectionDownloader.downloadMethod)) {
      base.collectionDownloader.downloadMethod = 'vortex';
    }
    base.collectionDownloader.downloadSpeedMbps = clampNumber(base.collectionDownloader.downloadSpeedMbps, 0.1, 1000, 1.5);
    base.collectionDownloader.extraPauseSeconds = clampNumber(base.collectionDownloader.extraPauseSeconds, 0, 600, 5);
    base.collectionDownloader.rateLimitThreshold = clampNumber(base.collectionDownloader.rateLimitThreshold, 10, 500, 200);
    base.collectionDownloader.rateLimitCooldownSec = clampNumber(base.collectionDownloader.rateLimitCooldownSec, 30, 1800, 300);

    return base;
  }

  NC.Defaults = {
    deepClone,
    mergeConfig,
  };
})(globalThis);
