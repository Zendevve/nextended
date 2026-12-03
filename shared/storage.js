(function (root) {
  'use strict';

  const NC = (root.NexusCore = root.NexusCore || {});
  const KEYS = NC.STORAGE_KEYS;

  const subscribers = new Set();
  let cachedConfig = NC.Defaults.deepClone(NC.DEFAULT_CONFIG);

  function storageGet(keys) {
    return new Promise((resolve) => {
      if (!chrome?.storage?.local) return resolve({});
      chrome.storage.local.get(keys, (res) => {
        if (chrome.runtime.lastError) {
          resolve({});
          return;
        }
        resolve(res || {});
      });
    });
  }

  function storageSet(payload) {
    return new Promise((resolve) => {
      if (!chrome?.storage?.local) return resolve(false);
      chrome.storage.local.set(payload, () => {
        resolve(!chrome.runtime.lastError);
      });
    });
  }

  function notifySubscribers(nextConfig, prevConfig) {
    for (const fn of subscribers) {
      try {
        fn(nextConfig, prevConfig);
      } catch (err) {
        console.error('[NexusCore] Storage subscriber error:', err);
      }
    }
  }

  if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      if (changes[KEYS.CONFIG]) {
        const prev = cachedConfig;
        cachedConfig = NC.Defaults.mergeConfig(changes[KEYS.CONFIG].newValue);
        notifySubscribers(cachedConfig, prev);
      }
    });
  }

  NC.Storage = {
    async loadConfig() {
      const data = await storageGet([KEYS.CONFIG]);
      cachedConfig = NC.Defaults.mergeConfig(data[KEYS.CONFIG]);
      return NC.Defaults.deepClone(cachedConfig);
    },

    getCachedConfig() {
      return cachedConfig;
    },

    async saveConfig(nextConfig) {
      const prev = cachedConfig;
      const merged = NC.Defaults.mergeConfig(nextConfig);
      cachedConfig = merged;
      await storageSet({ [KEYS.CONFIG]: merged });
      notifySubscribers(merged, prev);
      return NC.Defaults.deepClone(merged);
    },

    async patchConfig(mutator) {
      const current = NC.Defaults.deepClone(cachedConfig);
      mutator(current);
      return this.saveConfig(current);
    },

    async resetConfig() {
      return this.saveConfig(NC.DEFAULT_CONFIG);
    },

    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },

    async getCollectionHistory() {
      const data = await storageGet([KEYS.COLLECTION_HISTORY]);
      const h = data[KEYS.COLLECTION_HISTORY];
      return h && typeof h === 'object' ? h : {};
    },

    async saveCollectionHistory(history) {
      return storageSet({ [KEYS.COLLECTION_HISTORY]: history || {} });
    },

    async clearCollectionHistory() {
      return storageSet({ [KEYS.COLLECTION_HISTORY]: {} });
    },

    async getRateLimitState() {
      const data = await storageGet([KEYS.RATE_LIMIT_STATE]);
      const s = data[KEYS.RATE_LIMIT_STATE];
      if (s && typeof s.count === 'number' && typeof s.updatedAt === 'number') {
        return s;
      }
      return { count: 0, updatedAt: Date.now() };
    },

    async saveRateLimitState(state) {
      return storageSet({
        [KEYS.RATE_LIMIT_STATE]: {
          count: Math.max(0, Number(state.count) || 0),
          updatedAt: Number(state.updatedAt) || Date.now(),
        },
      });
    },
  };
})(globalThis);
