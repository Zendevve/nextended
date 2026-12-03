(function (root) {
  'use strict';

  const NC = (root.NexusCore = root.NexusCore || {});

  function sendRuntimeMessage(payload) {
    return new Promise((resolve) => {
      if (!chrome?.runtime?.sendMessage) {
        return resolve({ ok: false, error: 'Runtime messaging unavailable' });
      }
      chrome.runtime.sendMessage(payload, (res) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(res || { ok: false, error: 'Empty response' });
      });
    });
  }

  function isSameOrigin(url) {
    try {
      return new URL(url, location.href).origin === location.origin;
    } catch {
      return false;
    }
  }

  function isCloudflareChallenge(res) {
    if (!res) return false;
    if (/(?:^|\r?\n)cf-mitigated:\s*challenge\s*(?:\r?\n|$)/i.test(res.headers || '')) {
      return true;
    }
    const text = String(res.text || '').trim();
    if (!text) return false;

    // Valid JSON responses (e.g. filenames with keywords) are never HTML challenge pages
    try {
      JSON.parse(text);
      return false;
    } catch {}

    return (
      /cf-chl-interstitial|id\s*=\s*["']challenge-form["']|cf-browser-verification|window\._cf_chl_opt|challenge-platform\/h\/[\w-]+\/orchestrate\//i.test(
        text
      ) ||
      /<title\b[^>]*>\s*(?:just a moment[.!\u2026]*|attention required!?\s*(?:\||[-\u2013\u2014])?\s*cloudflare)\s*<\/title>/i.test(
        text
      )
    );
  }

  async function inPageFetch(url, opts = {}) {
    const cfg = NC.Storage.getCachedConfig();
    const timeout = opts.timeout ?? cfg.network.requestTimeout ?? 30000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);

    try {
      const headers = { ...(opts.headers || {}) };
      delete headers.Origin;
      delete headers.Referer;
      delete headers.origin;
      delete headers.referer;

      const method = (opts.method || 'GET').toUpperCase();
      const fetchOpts = {
        method,
        headers,
        credentials: 'include',
        redirect: 'follow',
        signal: controller.signal,
      };
      if (opts.data != null && method !== 'GET' && method !== 'HEAD') {
        fetchOpts.body = opts.data;
      }

      const res = await fetch(url, fetchOpts);
      const text = method === 'HEAD' ? '' : await res.text();
      let headerStr = '';
      res.headers.forEach((v, k) => {
        headerStr += `${k}: ${v}\n`;
      });

      return { ok: true, status: res.status, text, headers: headerStr, finalUrl: res.url };
    } catch (err) {
      const timedOut = err?.name === 'AbortError';
      NC.Logger.warn('Network', timedOut ? 'Request timed out' : 'In-page fetch failed', url, String(err));
      return { ok: false, status: 0, text: '', headers: '', finalUrl: '', timedOut };
    } finally {
      clearTimeout(timer);
    }
  }

  async function bgFetch(url, opts = {}) {
    const cfg = NC.Storage.getCachedConfig();
    let absoluteUrl = url;
    try {
      absoluteUrl = new URL(url, location.href).href;
    } catch {}

    return sendRuntimeMessage({
      type: 'NC_FETCH',
      url: absoluteUrl,
      method: opts.method || 'GET',
      headers: opts.headers || {},
      body: opts.data ?? null,
      timeout: opts.timeout ?? cfg.network.requestTimeout ?? 30000,
    });
  }

  async function request(url, opts = {}) {
    const cfg = NC.Storage.getCachedConfig();
    const sameOrigin = isSameOrigin(url);

    // Cross-origin (e.g. files.nexus-cdn.com HEAD checks) always routes through background worker
    if (!sameOrigin || opts.forceBackground) {
      return bgFetch(url, opts);
    }

    if (cfg.network.requestMethod === 'fetch') {
      return inPageFetch(url, opts);
    }

    // Background mode with automatic in-page fallback on Cloudflare challenge
    const bgRes = await bgFetch(url, opts);
    if (cfg.network.challengeRetry && bgRes?.status !== 0 && isCloudflareChallenge(bgRes)) {
      NC.Logger.warn('Network', 'Cloudflare challenge on background fetch — retrying in-page:', url);
      return inPageFetch(url, opts);
    }
    return bgRes;
  }

  async function downloadFile(url, filename = null) {
    return sendRuntimeMessage({
      type: 'NC_DOWNLOAD',
      url,
      filename,
      saveAs: false,
    });
  }

  async function closeCurrentTab() {
    const res = await sendRuntimeMessage({ type: 'NC_CLOSE_TAB' });
    if (!res?.ok) {
      try {
        window.close();
      } catch {}
    }
    return Boolean(res?.ok);
  }

  NC.Network = {
    request,
    inPageFetch,
    bgFetch,
    isSameOrigin,
    isCloudflareChallenge,
    downloadFile,
    closeCurrentTab,
  };
})(globalThis);
