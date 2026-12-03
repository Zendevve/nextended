(function () {
  'use strict';

  const NC = globalThis.NexusCore;

  function getByPath(obj, path) {
    return path.split('.').reduce((acc, part) => (acc ? acc[part] : undefined), obj);
  }

  function setByPath(obj, path, value) {
    const parts = path.split('.');
    let cursor = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      cursor = cursor[parts[i]];
    }
    cursor[parts[parts.length - 1]] = value;
  }

  function flashSaved(label = 'Saved') {
    const el = document.getElementById('saveIndicator');
    if (!el) return;
    el.textContent = label;
    clearTimeout(flashSaved._t);
    flashSaved._t = setTimeout(() => {
      el.textContent = 'Synced';
    }, 1200);
  }

  function updateInteropStatus(cfg) {
    const note = document.getElementById('interopNote');
    const modPanel = document.getElementById('tab-modules');
    if (!cfg.enabled) {
      modPanel.classList.add('panel--disabled');
      note.textContent = 'Extension paused — all modules cleanly unloaded.';
      return;
    }
    modPanel.classList.remove('panel--disabled');

    const active = [];
    if (cfg.modules.instantDownload) active.push('Instant Download');
    if (cfg.modules.archiveUnlocker) active.push('Archive Unlocker');
    if (cfg.modules.collectionDownloader) active.push('Collection Downloader');

    if (active.length === 0) {
      note.textContent = '0 modules active — Nexus Mods running unmodified.';
    } else if (active.length === 3) {
      note.textContent = 'All 3 modules active — shared resolver & single DOM bus.';
    } else {
      note.textContent = `${active.length} active: ${active.join(' + ')} (isolated).`;
    }
  }

  function renderConfig(cfg) {
    const master = document.getElementById('masterToggle');
    master.checked = Boolean(cfg.enabled);

    document.querySelectorAll('[data-path]').forEach((input) => {
      const val = getByPath(cfg, input.dataset.path);
      if (input.type === 'checkbox') {
        input.checked = Boolean(val);
      } else {
        input.value = val ?? '';
      }
    });

    updateInteropStatus(cfg);
  }

  function detectActiveTabStatus() {
    const statusEl = document.getElementById('pageStatus');
    if (!chrome?.tabs?.query) return;

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs?.[0];
      if (!tab?.id || !tab.url || !/https:\/\/[^/]*nexusmods\.com\//i.test(tab.url)) {
        statusEl.textContent = 'Not on Nexus Mods';
        return;
      }

      chrome.tabs.sendMessage(tab.id, { type: 'NC_GET_PAGE_STATUS' }, (res) => {
        if (chrome.runtime.lastError || !res?.ok) {
          statusEl.textContent = 'Nexus Mods (reload tab to attach)';
          return;
        }
        const labels = {
          mod: 'Active on Mod Page',
          archive: 'Active on Archive Page',
          collection: 'Active on Collection Page',
          other: 'Active on Nexus Mods',
        };
        statusEl.textContent = labels[res.context?.kind] || 'Active on Nexus Mods';
      });
    });
  }

  async function init() {
    let cfg = await NC.Storage.loadConfig();
    renderConfig(cfg);
    detectActiveTabStatus();

    // Tabs
    document.querySelectorAll('.tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach((b) => b.classList.remove('tab--active'));
        btn.classList.add('tab--active');
        const target = btn.dataset.tab;
        document.getElementById('tab-modules').classList.toggle('panel--hidden', target !== 'modules');
        document.getElementById('tab-settings').classList.toggle('panel--hidden', target !== 'settings');
      });
    });

    // Master switch
    document.getElementById('masterToggle').addEventListener('change', async (e) => {
      cfg = await NC.Storage.patchConfig((c) => {
        c.enabled = e.target.checked;
      });
      renderConfig(cfg);
      flashSaved();
    });

    // All bound controls
    document.querySelectorAll('[data-path]').forEach((input) => {
      const evName = input.type === 'number' ? 'change' : 'change';
      input.addEventListener(evName, async () => {
        const path = input.dataset.path;
        let nextVal;
        if (input.type === 'checkbox') {
          nextVal = input.checked;
        } else if (input.type === 'number') {
          const parsed = Number(input.value);
          if (!Number.isFinite(parsed)) {
            renderConfig(cfg);
            return;
          }
          nextVal = parsed;
        } else {
          nextVal = input.value;
        }

        cfg = await NC.Storage.patchConfig((c) => {
          setByPath(c, path, nextVal);
        });
        renderConfig(cfg);
        flashSaved();
      });
    });

    // Utility buttons
    document.getElementById('clearHistoryBtn').addEventListener('click', async () => {
      await NC.Storage.clearCollectionHistory();
      flashSaved('History cleared');
    });

    document.getElementById('exportCfgBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nextended-config-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      flashSaved('Exported');
    });

    document.getElementById('importCfgBtn').addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json';
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            const parsed = JSON.parse(String(reader.result || '{}'));
            cfg = await NC.Storage.saveConfig(parsed);
            renderConfig(cfg);
            flashSaved('Imported');
          } catch {
            flashSaved('Invalid JSON');
          }
        };
        reader.readAsText(file);
      });
      input.click();
    });

    document.getElementById('resetCfgBtn').addEventListener('click', async () => {
      cfg = await NC.Storage.resetConfig();
      renderConfig(cfg);
      flashSaved('Reset');
    });

    NC.Storage.subscribe((nextCfg) => {
      cfg = nextCfg;
      renderConfig(cfg);
    });
  }

  init();
})();
