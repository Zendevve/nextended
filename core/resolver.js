(function (root) {
  'use strict';

  const NC = (root.NexusCore = root.NexusCore || {});

  function decodeUrlValue(value) {
    return String(value || '')
      .replace(/\\\//g, '/')
      .replace(/&amp;|\\u0026/g, '&')
      .trim();
  }

  // Ensures NXM links contain key/expires/user_id (non-premium Vortex/MO2 requirement)
  function parseKeyedNxmLink(text) {
    if (!text) return null;
    const match = String(text)
      .replace(/&amp;/g, '&')
      .replace(/\\\//g, '/')
      .match(/nxm:\/\/[^\s"'<>]+/i);
    if (!match || !match[0].includes('?')) return null;
    const params = new URLSearchParams(match[0].slice(match[0].indexOf('?') + 1));
    return params.has('key') && params.has('expires') && params.has('user_id') ? match[0] : null;
  }

  function isUsableDownloadUrl(url, isNMM = null) {
    if (!url) return false;
    const s = String(url).trim();
    if (/^nxm:\/\//i.test(s)) {
      return isNMM !== false && Boolean(parseKeyedNxmLink(s));
    }
    let parsed;
    try {
      parsed = new URL(s, location.href);
    } catch {
      return false;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname;
    if (/(^|\.)nexus-cdn\.com$/i.test(host)) {
      return isNMM !== true;
    }
    if (/(^|\.)nexusmods\.com$/i.test(host)) {
      const nmm = parsed.searchParams.get('nmm');
      if ((isNMM === false && nmm === '1') || (isNMM === true && nmm === '0')) return false;
      return (
        parsed.pathname.startsWith('/api/files/') ||
        parsed.searchParams.has('file_id') ||
        NC.DOM.isRequirementsUrl(s) ||
        (parsed.searchParams.has('expires') && parsed.searchParams.has('user_id'))
      );
    }
    return false;
  }

  function isDownloadHandoffUrl(url) {
    if (!isUsableDownloadUrl(url) || NC.DOM.isRequirementsUrl(url)) return false;
    if (/^nxm:\/\//i.test(url)) return true;
    try {
      const target = new URL(url, location.href);
      return (
        /(^|\.)nexus-cdn\.com$/i.test(target.hostname) ||
        target.pathname.startsWith('/api/files/') ||
        (target.searchParams.has('expires') && target.searchParams.has('user_id'))
      );
    } catch {
      return false;
    }
  }

  function parseUrlFromPayload(text, isNMM) {
    if (!text) return null;
    const raw = String(text);

    // 1. JSON payloads
    try {
      const json = JSON.parse(raw);
      const candidates = isNMM
        ? [json?.vortexDownloadUrl, json?.nmmDownloadUrl, json?.url, json?.URI, json?.src, json?.download_url, json?.data?.url, json?.downloadUrl]
        : [json?.downloadUrl, json?.url, json?.URI, json?.src, json?.download_url, json?.data?.url];
      const found = candidates
        .filter((v) => typeof v === 'string')
        .map(decodeUrlValue)
        .find((v) => isUsableDownloadUrl(v, isNMM));
      if (found) return found;
    } catch {}

    // 2. HTML / inline JS patterns
    const regexList = [
      /id=["']dl_link["'][^>]*value=["']([^"']+)["']/i,
      /id=["']slowDownloadButton["'][^>]*data-download-url=["']([^"']+)["']/i,
      /data-download-url=["']([^"']+)["']/i,
      /download-url=["']([^"']+)["']/i,
      /const\s+downloadUrl\s*=\s*["']([^"']+)["']/i,
    ];
    for (const re of regexList) {
      const m = raw.match(re);
      if (m?.[1]) {
        const candidate = decodeUrlValue(m[1]);
        if (isUsableDownloadUrl(candidate, isNMM)) return candidate;
      }
    }
    return null;
  }

  function extractCandidateFromResponse(res, isNMM) {
    if (!res) return null;
    const candidates = [
      res.headers?.match(/location:\s*(nxm:\/\/[^\s]+)/i)?.[1],
      parseUrlFromPayload(res.text, isNMM),
      parseKeyedNxmLink(res.text),
      parseKeyedNxmLink(res.finalUrl),
    ];
    return candidates.find((u) => isUsableDownloadUrl(u, isNMM)) || null;
  }

  async function callGenerateDownloadUrl({ fileId, gameId, isNMM, referer }) {
    const body = `fid=${encodeURIComponent(fileId)}&game_id=${encodeURIComponent(gameId)}${isNMM ? '&nmm=1' : ''}`;
    return NC.Network.request('https://www.nexusmods.com/Core/Libs/Common/Managers/Downloads?GenerateDownloadUrl', {
      method: 'POST',
      data: body,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: referer || location.href,
      },
    });
  }

  async function getDownloadUrl({ fileId, gameId, isNMM, href }) {
    if (!fileId && !href) return { url: null, error: 'No file ID found. Open the file page on Nexus Mods and try again.' };
    if (href && /^nxm:\/\//i.test(href)) {
      return parseKeyedNxmLink(href)
        ? { url: href }
        : { url: null, error: 'This download link is invalid. Use the download button on the file page instead.' };
    }

    // Path A: /api/files/ endpoint
    if (href?.includes('/api/files/')) {
      const target = isNMM ? NC.DOM.appendNmmParam(href) : href;
      const res = await NC.Network.request(target, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
      if (NC.Network.isCloudflareChallenge(res)) {
        return { url: null, error: 'cloudflare-challenge', blockedUrl: target };
      }
      let absTarget = target;
      try {
        absTarget = new URL(target, location.href).href;
      } catch {}
      const redirected =
        res.finalUrl && res.finalUrl !== target && res.finalUrl !== absTarget && isUsableDownloadUrl(res.finalUrl, isNMM)
          ? res.finalUrl
          : null;
      const link = redirected || extractCandidateFromResponse(res, isNMM);
      if (link) return { url: link };
    }

    // Path B: NMM request against non-CDN href
    let isDirectCdn = false;
    try {
      isDirectCdn = /(^|\.)nexus-cdn\.com$/i.test(new URL(href, location.href).hostname);
    } catch {}

    if (isNMM && href && !isDirectCdn) {
      const target = NC.DOM.appendNmmParam(href);
      const res = await NC.Network.request(target, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
      if (NC.Network.isCloudflareChallenge(res)) {
        return { url: null, error: 'cloudflare-challenge', blockedUrl: target };
      }
      let link = extractCandidateFromResponse(res, true);
      if (!link && NC.DOM.isRequirementsUrl(target)) {
        const followMatch = res.text?.match(/href=["']([^"']*?file_id[^"']*?)["']/i);
        if (followMatch?.[1]) {
          const followRes = await NC.Network.request(followMatch[1]);
          if (NC.Network.isCloudflareChallenge(followRes)) {
            return { url: null, error: 'cloudflare-challenge', blockedUrl: followMatch[1] };
          }
          link = extractCandidateFromResponse(followRes, true);
        }
      }
      if (link) return { url: link };
    }

    // Path C: Primary GenerateDownloadUrl API + page scrape fallback
    if (fileId) {
      const fallbackPage = href || `https://www.nexusmods.com${location.pathname}?tab=files&file_id=${fileId}`;
      if (gameId && /^\d+$/.test(String(gameId))) {
        NC.Logger.debug('Resolver', 'POST GenerateDownloadUrl', { fileId, gameId, isNMM });
        const apiRes = await callGenerateDownloadUrl({ fileId, gameId, isNMM, referer: fallbackPage });
        if (NC.Network.isCloudflareChallenge(apiRes)) {
          return { url: null, error: 'cloudflare-challenge', blockedUrl: fallbackPage };
        }
        const apiLink = extractCandidateFromResponse(apiRes, isNMM);
        if (apiLink) return { url: apiLink };
      }

      const pageRes = await NC.Network.request(fallbackPage);
      if (NC.Network.isCloudflareChallenge(pageRes)) {
        return { url: null, error: 'cloudflare-challenge', blockedUrl: fallbackPage };
      }
      const pageLink = extractCandidateFromResponse(pageRes, isNMM);
      if (pageLink) return { url: pageLink };
    }

    return { url: null, error: 'Could not resolve the download link. Sign in to Nexus Mods, reload the page, and try again.' };
  }

  async function normalizeDownloadUrl(url, isNMM) {
    if (!url || /^nxm:\/\//i.test(url)) return url;
    if (url.includes('nexusmods.com') && url.includes('file_id=')) {
      try {
        const fid = new URL(url, location.href).searchParams.get('file_id');
        if (fid) {
          const resolved = await getDownloadUrl({
            fileId: fid,
            gameId: NC.DOM.getGameId(),
            isNMM,
            href: url,
          });
          return resolved?.url || url;
        }
      } catch {}
    }
    return url;
  }

  async function scrapeDeepDownloadLink(pageUrl, isNMM, fileId) {
    const expectedFileId = String(fileId || NC.DOM.extractFileId(pageUrl) || '');
    if (!/^[1-9]\d*$/.test(expectedFileId)) return null;

    try {
      const res = await NC.Network.request(pageUrl);
      const attrRe = /(?:main-file|file)=(["'])(.*?)\1/gi;
      let m;
      while ((m = attrRe.exec(res.text || '')) !== null) {
        try {
          const decoded = m[2]
            .replace(/&quot;/g, '"')
            .replace(/&amp;/g, '&')
            .replace(/&#34;/g, '"');
          const fd = JSON.parse(decoded);
          const values = isNMM
            ? [fd.vortexDownloadUrl, fd.nmmDownloadUrl, fd.downloadUrl]
            : [fd.downloadUrl];
          for (const val of values) {
            if (typeof val !== 'string') continue;
            const candidate = decodeUrlValue(val);
            const metaFileId = String(fd.id ?? fd.fileId ?? NC.DOM.extractFileId(candidate) ?? '');
            if (metaFileId === expectedFileId && isUsableDownloadUrl(candidate, isNMM)) {
              return candidate;
            }
          }
        } catch {}
      }
    } catch {}
    return null;
  }

  // Dedicated resolver for Collection Batch Downloader (works even if Instant Download module is OFF)
  async function resolveCollectionMod(mod, isNMM, bypassAdsCookie = true) {
    if (bypassAdsCookie) {
      const now = Math.round(Date.now() / 1000);
      const expSec = 300;
      const expDate = new Date(Date.now() + expSec * 1000).toUTCString();
      document.cookie = `ab=0|${now + expSec};expires=${expDate};domain=nexusmods.com;path=/`;
    }

    const fileId = String(mod.fileId);
    const gameId = String(mod.file?.mod?.game?.id || '');
    const fileUrl = mod.file?.url || '';
    let lastRawText = '';

    // 1. Direct GenerateDownloadUrl API first (fast, returns keyed NXM or CDN URL)
    if (gameId) {
      const apiRes = await callGenerateDownloadUrl({ fileId, gameId, isNMM, referer: fileUrl });
      lastRawText = apiRes.text || '';
      if (NC.Network.isCloudflareChallenge(apiRes)) {
        return { url: '', reason: 'cloudflare', rawText: lastRawText };
      }
      const apiLink = extractCandidateFromResponse(apiRes, isNMM);
      if (apiLink) return { url: apiLink, reason: 'ok', rawText: lastRawText };
    }

    // 2. Fallback: fetch the file page HTML to inspect errors or scrape link
    const targetPage = isNMM ? NC.DOM.appendNmmParam(fileUrl) : fileUrl;
    const pageRes = await NC.Network.request(targetPage);
    lastRawText = pageRes.text || lastRawText;

    if (NC.Network.isCloudflareChallenge(pageRes)) {
      return { url: '', reason: 'cloudflare', rawText: lastRawText };
    }
    if (/class=["']replaced-login-link["']/i.test(lastRawText)) {
      return { url: '', reason: 'not-logged-in', rawText: lastRawText };
    }
    if (/Your access to Nexus Mods has been temporarily suspended/i.test(lastRawText)) {
      return { url: '', reason: 'suspended', rawText: lastRawText };
    }

    const scraped = extractCandidateFromResponse(pageRes, isNMM);
    if (scraped) return { url: scraped, reason: 'ok', rawText: lastRawText };

    // 3. Last resort for Vortex mode: try GenerateDownloadUrl without nmm=1 if keyed NXM wasn't returned
    if (isNMM && gameId) {
      const fallbackRes = await callGenerateDownloadUrl({ fileId, gameId, isNMM: false, referer: fileUrl });
      const fallbackLink = extractCandidateFromResponse(fallbackRes, false);
      if (fallbackLink) return { url: fallbackLink, reason: 'ok', rawText: fallbackRes.text || '' };
    }

    return { url: '', reason: 'unknown', rawText: lastRawText };
  }

  NC.Resolver = {
    parseKeyedNxmLink,
    isUsableDownloadUrl,
    isDownloadHandoffUrl,
    getDownloadUrl,
    normalizeDownloadUrl,
    scrapeDeepDownloadLink,
    resolveCollectionMod,
  };
})(globalThis);
