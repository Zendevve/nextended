'use strict';

const CONFIG_KEY = 'nc_config_v1';

const FORBIDDEN_HEADERS = new Set([
  'origin',
  'referer',
  'cookie',
  'host',
  'content-length',
  'connection',
  'user-agent',
]);

function sanitizeHeaders(rawHeaders) {
  const out = {};
  if (!rawHeaders || typeof rawHeaders !== 'object') return out;
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (!FORBIDDEN_HEADERS.has(k.toLowerCase()) && v != null) {
      out[k] = String(v);
    }
  }
  return out;
}

async function handleBgFetch(msg) {
  const { url, method = 'GET', headers = {}, body = null, timeout = 30000 } = msg || {};
  if (!url || typeof url !== 'string') {
    return { ok: false, status: 0, text: '', headers: '', finalUrl: '', error: 'Invalid URL' };
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, status: 0, text: '', headers: '', finalUrl: '', error: 'Malformed URL' };
  }

  const allowedHost = /(^|\.)(nexusmods\.com|nexus-cdn\.com)$/i.test(parsed.hostname);
  if (!allowedHost) {
    return { ok: false, status: 0, text: '', headers: '', finalUrl: '', error: 'Host not permitted' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(120000, Math.max(3000, Number(timeout) || 30000)));

  try {
    const fetchOpts = {
      method: String(method).toUpperCase(),
      headers: sanitizeHeaders(headers),
      credentials: 'include',
      redirect: 'follow',
      signal: controller.signal,
    };
    if (body != null && fetchOpts.method !== 'GET' && fetchOpts.method !== 'HEAD') {
      fetchOpts.body = body;
    }

    const res = await fetch(url, fetchOpts);
    const text = fetchOpts.method === 'HEAD' ? '' : await res.text();
    let headerStr = '';
    res.headers.forEach((v, k) => {
      headerStr += `${k}: ${v}\n`;
    });

    return {
      ok: true,
      status: res.status,
      text,
      headers: headerStr,
      finalUrl: res.url || url,
    };
  } catch (err) {
    const timedOut = err && err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      text: '',
      headers: '',
      finalUrl: '',
      timedOut,
      error: String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

function handleDownload(msg) {
  return new Promise((resolve) => {
    const { url, filename, saveAs = false } = msg || {};
    if (!url || typeof url !== 'string') {
      return resolve({ ok: false, error: 'Missing download URL' });
    }
    const opts = {
      url,
      saveAs: Boolean(saveAs),
      conflictAction: 'uniquify',
    };
    if (filename && typeof filename === 'string') {
      // Strip path traversal & invalid Windows filename characters
      const clean = filename
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/^\.+/, '')
        .trim();
      if (clean) opts.filename = clean;
    }

    chrome.downloads.download(opts, (downloadId) => {
      if (chrome.runtime.lastError || downloadId == null) {
        resolve({ ok: false, error: chrome.runtime.lastError?.message || 'Download failed' });
        return;
      }
      resolve({ ok: true, downloadId });
    });
  });
}

function handleCloseTab(sender) {
  return new Promise((resolve) => {
    const tabId = sender?.tab?.id;
    if (tabId == null) return resolve({ ok: false, error: 'No sender tab' });
    chrome.tabs.remove(tabId, () => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve({ ok: true });
    });
  });
}

async function refreshBadge() {
  try {
    const data = await chrome.storage.local.get([CONFIG_KEY]);
    const cfg = data[CONFIG_KEY];
    if (!cfg || cfg.enabled === false) {
      await chrome.action.setBadgeText({ text: cfg ? 'OFF' : '' });
      await chrome.action.setBadgeBackgroundColor({ color: '#3f3f46' });
      return;
    }
    const mods = cfg.modules || {};
    const activeCount = [
      mods.instantDownload !== false,
      mods.archiveUnlocker !== false,
      mods.collectionDownloader !== false,
    ].filter(Boolean).length;

    await chrome.action.setBadgeText({ text: String(activeCount) });
    await chrome.action.setBadgeBackgroundColor({
      color: activeCount > 0 ? '#18181b' : '#3f3f46',
    });
    if (chrome.action.setBadgeTextColor) {
      await chrome.action.setBadgeTextColor({ color: '#fafafa' });
    }
  } catch {
    // Ignore badge errors during startup
  }
}

chrome.runtime.onInstalled.addListener(() => {
  refreshBadge();
});

chrome.runtime.onStartup.addListener(() => {
  refreshBadge();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[CONFIG_KEY]) {
    refreshBadge();
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return false;

  if (msg.type === 'NC_FETCH') {
    handleBgFetch(msg).then(sendResponse);
    return true;
  }

  if (msg.type === 'NC_DOWNLOAD') {
    handleDownload(msg).then(sendResponse);
    return true;
  }

  if (msg.type === 'NC_CLOSE_TAB') {
    handleCloseTab(sender).then(sendResponse);
    return true;
  }

  if (msg.type === 'NC_REFRESH_BADGE') {
    refreshBadge().then(() => sendResponse({ ok: true }));
    return true;
  }

  return false;
});
