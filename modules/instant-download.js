(function (root) {
  'use strict';

  const NC = (root.NexusCore = root.NexusCore || {});
  NC.Modules = NC.Modules || {};

  const ERROR_RETRY_KEY = 'nc_error_page_retry_v1';
  const ERROR_RETRY_DELAYS = [30000, 60000, 120000];

  let mounted = false;
  const processing = new WeakSet();
  const attachedSlowDl = new WeakSet();
  const autoFiredIds = new Set();

  let errorRetryTimer = null;
  let errorRetryUrl = null;

  function getCfg() {
    return NC.Storage.getCachedConfig();
  }

  function isNexusErrorPage() {
    const h1 = document.querySelector('body > h1')?.textContent?.trim();
    if (h1 !== 'Something went wrong.') return false;
    const hasMsg = [...document.querySelectorAll('body > div > p')].some(
      (p) => p.textContent.trim() === 'There seems to be an error. Please try again later.'
    );
    if (!hasMsg) return false;
    return Boolean(
      document.querySelector(
        'a[href="https://nexusmods.statuspage.io/"], a[href="https://status.nexusmods.com"], a[href="https://status.nexusmods.com/"]'
      )
    );
  }

  function cancelErrorPageRetry(resetStorage = false) {
    if (errorRetryTimer) {
      clearTimeout(errorRetryTimer);
      errorRetryTimer = null;
    }
    errorRetryUrl = null;
    document.getElementById('nc-error-recovery')?.remove();
    if (resetStorage) {
      try {
        sessionStorage.removeItem(ERROR_RETRY_KEY);
      } catch {}
    }
  }

  function showErrorPageRetryBanner(message) {
    let banner = document.getElementById('nc-error-recovery');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'nc-error-recovery';
      banner.className = 'nc-error-banner';
      banner.setAttribute('data-nc-ui', 'error-recovery');
      banner.setAttribute('role', 'status');
      document.body.appendChild(banner);
    }
    if (banner.textContent !== message) banner.textContent = message;
    return true;
  }

  function recoverDownloadErrorPage() {
    const cfg = getCfg();
    const url = location.href;
    const fileId = new URLSearchParams(location.search).get('file_id');

    if (
      !mounted ||
      !cfg.instantDownload.autoRecoverErrorPage ||
      !cfg.instantDownload.autoStartDownload ||
      !NC.DOM.isModPage() ||
      !/^[1-9]\d*$/.test(fileId || '') ||
      !isNexusErrorPage()
    ) {
      cancelErrorPageRetry(Boolean(document.querySelector('mod-file-download')));
      return false;
    }

    if (errorRetryUrl === url) return true;
    cancelErrorPageRetry(false);
    errorRetryUrl = url;

    const save = (attempts) => sessionStorage.setItem(ERROR_RETRY_KEY, JSON.stringify({ url, attempts }));
    let attempts = 0;
    try {
      const stored = JSON.parse(sessionStorage.getItem(ERROR_RETRY_KEY) || 'null');
      attempts = stored?.url === url ? stored.attempts : 0;
      if (!Number.isInteger(attempts) || attempts < 0) throw new Error('Invalid retry state');
      save(attempts);
    } catch (err) {
      NC.Logger.warn('InstantDownload', 'Error-page recovery halted:', err);
      return showErrorPageRetryBanner(
        'nextended: Automatic error recovery paused because sessionStorage is unavailable. Reload the page manually.'
      );
    }

    if (attempts >= ERROR_RETRY_DELAYS.length) {
      return showErrorPageRetryBanner(
        'nextended: Nexus returned an error across 3 automatic retries. Recovery stopped. Wait a moment, then reload the page.'
      );
    }

    const delayMs = ERROR_RETRY_DELAYS[attempts];
    showErrorPageRetryBanner(
      `nextended: Nexus returned an error page. Reloading in ${delayMs / 1000}s (attempt ${attempts + 1}/${ERROR_RETRY_DELAYS.length})…`
    );

    errorRetryTimer = setTimeout(() => {
      errorRetryTimer = null;
      if (!mounted || location.href !== url || !isNexusErrorPage()) {
        return cancelErrorPageRetry(false);
      }
      try {
        save(attempts + 1);
      } catch {
        return;
      }
      location.reload();
    }, delayMs);

    return true;
  }

  function setButtonState(btn, state, customMsg) {
    if (!btn) return;
    const cfg = getCfg();
    const txtEl = btn.querySelector('span.flex-label, span') || btn;
    // State colours read the token foundation where the button sits under an
    // injected root; the literal fallbacks carry host-owned and shadow-DOM
    // buttons (the slow-download button), which document tokens cannot reach.
    // Fallbacks are the measured U6 values for AA on Nexus button surfaces.
    const states = {
      waiting: { text: 'Please wait…', color: 'var(--nc-state-waiting, #f59e0b)' },
      downloading: { text: 'Downloading…', color: 'var(--nc-state-downloading, #22c55e)' },
      error: { text: customMsg || 'Error', color: 'var(--nc-state-error, #fca5a5)' },
    };
    if (txtEl && btn.dataset.ncOrigText === undefined) {
      btn.dataset.ncOrigText = txtEl.innerText;
      btn.dataset.ncOrigColor = btn.style.color || '';
    }
    const target = states[state] || states.error;
    if (txtEl) txtEl.innerText = target.text;
    if (cfg.instantDownload.colorDownloadButtons) {
      btn.style.color = target.color;
    }
  }

  function restoreButtonState(btn, delay = 3500) {
    if (!btn || btn.dataset.ncOrigText === undefined) return;
    setTimeout(() => {
      const cfg = getCfg();
      const txtEl = btn.querySelector('span.flex-label, span') || btn;
      if (txtEl && btn.dataset.ncOrigText !== undefined) {
        txtEl.innerText = btn.dataset.ncOrigText;
      }
      if (cfg.instantDownload.colorDownloadButtons || btn.dataset.ncOrigColor !== undefined) {
        btn.style.color = btn.dataset.ncOrigColor || '';
      }
      delete btn.dataset.ncOrigText;
      delete btn.dataset.ncOrigColor;
    }, delay);
  }

  function handleDownloadError(btn, errorCode) {
    const cfg = getCfg();
    const msg =
      errorCode === 'cloudflare-challenge'
        ? 'Cloudflare security check blocked the request. Try disabling VPN or switch Request Method to In-Page Fetch.'
        : String(errorCode || 'Download failed');

    if (btn) {
      setButtonState(btn, 'error', 'Error');
      restoreButtonState(btn, 4000);
    }
    NC.Logger.error('InstantDownload', msg);
    NC.Logger.playErrorTone();
    NC.Logger.toast(msg, 'error', 6500);
    if (cfg.notifications.showBrowserAlerts) {
      alert(`nextended: ${msg}`);
    }
  }

  async function resolveManualFilenameWithModId(finalUrl, modId) {
    let rawName = '';
    try {
      rawName = decodeURIComponent(finalUrl.split('/').pop().split('?')[0]);
    } catch {}
    let name = NC.DOM.sanitizeFilename(rawName) || 'nexus_download';

    const looksLikeUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(name);
    if (looksLikeUuid || !name.includes('.')) {
      const headRes = await NC.Network.request(finalUrl, { method: 'HEAD', forceBackground: true });
      const headName = NC.DOM.sanitizeFilename(NC.DOM.getFilenameFromHeaders(headRes?.headers));
      if (!headName) return null;
      name = headName;
    }

    const idRe = new RegExp(`(^|[^0-9])${modId}([^0-9]|$)`);
    if (idRe.test(name)) return name;
    const dotIdx = name.lastIndexOf('.');
    return dotIdx !== -1
      ? `${name.slice(0, dotIdx)}-${modId}${name.slice(dotIdx)}`
      : `${name}-${modId}`;
  }

  async function startDownloadFlow({ btn, fileId, isNMM, href, isAutoStart = false }) {
    const cfg = getCfg();
    if (btn) setButtonState(btn, 'waiting');
    NC.Logger.debug('InstantDownload', isAutoStart ? 'Auto-start flow' : 'Manual click flow', {
      fileId,
      isNMM,
      href,
    });

    const gameId = NC.DOM.getGameId(btn);
    const { url, error, blockedUrl } = await NC.Resolver.getDownloadUrl({
      fileId,
      gameId,
      isNMM,
      href,
    });

    if (error) {
      if (cfg.network.vpnMode) {
        const fallback =
          blockedUrl ||
          href ||
          `https://www.nexusmods.com${location.pathname}?tab=files&file_id=${fileId}${isNMM ? '&nmm=1' : ''}`;
        NC.Logger.info('InstantDownload', 'VPN Mode fallback redirect:', fallback);
        if (btn) {
          setButtonState(btn, 'downloading');
          restoreButtonState(btn);
        }
        location.assign(fallback);
        return false;
      }
      handleDownloadError(btn, error);
      return false;
    }

    if (btn) setButtonState(btn, 'downloading');
    let finalUrl = await NC.Resolver.normalizeDownloadUrl(url, isNMM);
    if (!finalUrl) {
      if (cfg.network.vpnMode) {
        const fallback =
          href ||
          `https://www.nexusmods.com${location.pathname}?tab=files&file_id=${fileId}${isNMM ? '&nmm=1' : ''}`;
        location.assign(fallback);
        if (btn) restoreButtonState(btn);
        return false;
      }
      handleDownloadError(btn, 'Failed to resolve download URL');
      return false;
    }

    if (NC.DOM.isRequirementsUrl(finalUrl) && !cfg.instantDownload.skipRequirements) {
      location.assign(finalUrl);
      return false;
    }

    if (
      cfg.instantDownload.skipRequirements &&
      !/^nxm:\/\//i.test(finalUrl) &&
      finalUrl.includes('nexusmods.com') &&
      (finalUrl.includes('file_id=') || /\/files\/\d+/i.test(finalUrl)) &&
      !finalUrl.includes('GenerateDownloadUrl') &&
      !finalUrl.includes('nexus-cdn.com')
    ) {
      const deep = await NC.Resolver.scrapeDeepDownloadLink(
        finalUrl,
        isNMM,
        fileId || NC.DOM.extractFileId(href || finalUrl)
      );
      if (deep) {
        finalUrl =
          deep.includes('/api/files/') || deep.includes('GenerateDownloadUrl')
            ? (await NC.Resolver.getDownloadUrl({
                href: deep,
                fileId: fileId || NC.DOM.extractFileId(deep),
                gameId,
                isNMM,
              }))?.url || deep
            : deep;
      }
    }

    if (!NC.Resolver.isDownloadHandoffUrl(finalUrl)) {
      location.assign(finalUrl);
      if (btn) restoreButtonState(btn);
      return false;
    }

    // Optional filename override with Mod ID via chrome.downloads API
    if (cfg.instantDownload.overrideFileNames && !isNMM && !/^nxm:\/\//i.test(finalUrl)) {
      const modId = location.pathname.match(/\/mods\/(\d+)/)?.[1];
      if (modId) {
        try {
          const renamed = await resolveManualFilenameWithModId(finalUrl, modId);
          if (renamed) {
            const dlRes = await NC.Network.downloadFile(finalUrl, renamed);
            if (dlRes?.ok) {
              if (btn) restoreButtonState(btn);
              return true;
            }
          }
        } catch (err) {
          NC.Logger.warn('InstantDownload', 'Filename override fallback to native download:', err);
        }
      }
    }

    location.assign(finalUrl);
    if (btn) restoreButtonState(btn);
    return true;
  }

  async function runAutoDownload(options) {
    const cfg = getCfg();
    const pageUrl = location.href;
    try {
      const started = await startDownloadFlow({ ...options, isAutoStart: true });
      if (!started || location.href !== pageUrl) return;
      cancelErrorPageRetry(true);

      if (cfg.instantDownload.autoCloseTab) {
        const delay = cfg.instantDownload.closeTabDelay;
        setTimeout(() => {
          const latest = getCfg();
          if (
            mounted &&
            latest.instantDownload.autoCloseTab &&
            latest.instantDownload.autoStartDownload &&
            location.href === pageUrl &&
            !isNexusErrorPage()
          ) {
            NC.Network.closeCurrentTab();
          }
        }, delay);
      }
    } catch (err) {
      handleDownloadError(options.btn || null, String(err));
    }
  }

  async function autoStartDownload() {
    const cfg = getCfg();
    if (
      !mounted ||
      !cfg.instantDownload.autoStartDownload ||
      !NC.DOM.isModPage() ||
      (location.search.includes('tab=files') && !location.pathname.includes('/files/')) ||
      document.querySelector('mod-file-download')
    ) {
      return;
    }

    const fileId = new URLSearchParams(location.search).get('file_id');
    if (!fileId || autoFiredIds.has(fileId)) return;
    autoFiredIds.add(fileId);

    const pageUrl = location.href;
    await new Promise((r) => setTimeout(r, 200));
    if (!mounted || !getCfg().instantDownload.autoStartDownload || location.href !== pageUrl || isNexusErrorPage()) {
      autoFiredIds.delete(fileId);
      return;
    }

    await runAutoDownload({
      fileId,
      isNMM: NC.DOM.isNMMDownload(null, location.search),
      href: pageUrl,
    });
  }

  function setupSlowDownloadIntercept() {
    if (!mounted) return;
    const cfg = getCfg();
    const fid = new URLSearchParams(location.search).get('file_id');
    if (!fid) return;

    let slowBtn = null;
    for (const host of document.querySelectorAll('mod-file-download')) {
      const root = host.shadowRoot;
      if (!root) continue;
      slowBtn =
        root.querySelector('#slowDownloadButton') ||
        [...root.querySelectorAll('button')].find((b) =>
          (b.textContent || '').toLowerCase().includes('slow download')
        );
      if (slowBtn) break;
    }

    if (!slowBtn || attachedSlowDl.has(slowBtn)) return;
    attachedSlowDl.add(slowBtn);

    const isNMM = NC.DOM.isNMMDownload(slowBtn, location.search);
    slowBtn.addEventListener('click', async (e) => {
      if (!mounted) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      await startDownloadFlow({ btn: slowBtn, fileId: fid, isNMM, href: location.href });
    });

    if (cfg.instantDownload.autoStartDownload && !autoFiredIds.has(fid)) {
      autoFiredIds.add(fid);
      runAutoDownload({ btn: slowBtn, fileId: fid, isNMM, href: location.href });
    }
  }

  function injectForceModManagerButtons() {
    const cfg = getCfg();
    if (!mounted || !cfg.instantDownload.forceModManagerDownload || !NC.DOM.isModPage()) {
      removeForceModManagerButtons();
      return;
    }

    const candidates = document.querySelectorAll(
      'a[href*="file_id="]:not([href*="nmm=1"]), a.btn[href*="tab=files"]:not([href*="nmm=1"])'
    );

    candidates.forEach((link) => {
      if (link.closest('[data-nc-ui]') || link.dataset.ncForceNmmChecked === '1') return;
      const labelText = `${link.textContent || ''} ${link.getAttribute('aria-label') || ''}`.toLowerCase();
      if (!labelText.includes('manual')) return;

      link.dataset.ncForceNmmChecked = '1';

      // Check nearby siblings/container for an existing Mod Manager / Vortex button
      let area = link.parentElement;
      let hasManagerBtn = false;
      for (let depth = 0; depth < 3 && area; depth++, area = area.parentElement) {
        const siblings = area.querySelectorAll('a, button');
        if (
          Array.from(siblings).some(
            (el) =>
              el !== link &&
              (el.href?.includes('nmm=1') ||
                /manager|vortex/i.test(`${el.textContent || ''} ${el.getAttribute('aria-label') || ''}`))
          )
        ) {
          hasManagerBtn = true;
          break;
        }
      }
      if (hasManagerBtn) return;

      const isLi = link.parentElement?.tagName === 'LI';
      const sourceNode = isLi ? link.parentElement : link;
      const clone = sourceNode.cloneNode(true);
      clone.setAttribute('data-nc-injected', 'force-nmm');

      const anchor = isLi ? clone.querySelector('a') : clone;
      if (anchor) {
        delete anchor.dataset.ncForceNmmChecked;
        if (anchor.href?.includes('file_id=')) {
          anchor.href = NC.DOM.appendNmmParam(anchor.href);
        }
        anchor.dataset.ncIsNmm = '1';
        const lbl = anchor.querySelector('.flex-label') || anchor;
        lbl.textContent = (link.textContent || '').toLowerCase().includes('download')
          ? 'Mod manager download (nextended)'
          : 'Mod manager (nextended)';
      }

      sourceNode.parentNode?.insertBefore(clone, sourceNode);
    });
  }

  function removeForceModManagerButtons() {
    document.querySelectorAll('[data-nc-injected="force-nmm"]').forEach((n) => n.remove());
    document.querySelectorAll('[data-nc-force-nmm-checked]').forEach((n) => {
      delete n.dataset.ncForceNmmChecked;
    });
  }

  async function onDocumentClick(event) {
    if (!mounted || !NC.DOM.isModPage() || !event.isTrusted || event.defaultPrevented) return;

    const path = event.composedPath ? event.composedPath() : [event.target];
    const el =
      path.find((n) => n?.tagName === 'A' || n?.tagName === 'BUTTON') ||
      event.target?.closest?.('a, button');

    if (
      !el ||
      el.closest(
        '[data-nc-ui], .pagination, .comment-container, .comment-content, .forum-post, .search-results'
      )
    ) {
      return;
    }

    const cfg = getCfg();
    const href = el.getAttribute('href') || el.href || '';

    // Handle requirements tab clicks first if SkipRequirements is enabled
    if (cfg.instantDownload.skipRequirements && el.tagName === 'A' && href.includes('tab=requirements')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      location.replace(href.replace('tab=requirements', 'tab=files'));
      return;
    }

    if (el.classList.contains('popup-btn-ajax') && !NC.DOM.isRequirementsUrl(href)) return;
    if (href.includes('tab=files') && !href.includes('file_id=')) return;

    const isNMM = NC.DOM.isNMMDownload(el, href);
    if (el.dataset.ncIsNmm === undefined) el.dataset.ncIsNmm = isNMM ? '1' : '0';

    let fileId = el.dataset.ncFileId || NC.DOM.extractFileId(href);
    let secureApiUrl = null;

    const modal =
      path.find((n) => n?.tagName === 'MOD-DOWNLOAD-MODAL') ||
      path.find((n) => n?.shadowRoot?.querySelector('mod-download-modal'))?.shadowRoot?.querySelector('mod-download-modal') ||
      path.find((n) => ['MOD-DOWNLOAD-BUTTONS', 'MOD-FILE-DOWNLOAD'].includes(n?.tagName))?.querySelector('mod-download-modal');

    if (modal) {
      try {
        const fd = JSON.parse(modal.getAttribute('file') || '{}');
        const candidate = isNMM ? fd.vortexDownloadUrl || fd.downloadUrl : fd.downloadUrl;
        if (candidate && !/(^|\.)nexus-cdn\.com$/i.test(new URL(candidate, location.href).hostname)) {
          secureApiUrl = candidate;
        }
      } catch {}
    }

    const hostContainer = path.find((n) => ['MOD-DOWNLOAD-BUTTONS', 'MOD-FILE-DOWNLOAD'].includes(n?.tagName));
    if (!secureApiUrl && hostContainer) {
      try {
        const attrName = hostContainer.tagName === 'MOD-DOWNLOAD-BUTTONS' ? 'main-file' : 'file';
        const fd = JSON.parse(hostContainer.getAttribute(attrName) || '{}');
        if (fd.id && !fileId) fileId = String(fd.id);
      } catch {}
    }

    const { hasRequirements, unknown } = NC.DOM.detectRequirements([modal, hostContainer]);
    const reqHref = NC.DOM.isRequirementsUrl(href);

    const looksLikeDownload =
      Boolean(fileId) ||
      Boolean(secureApiUrl) ||
      NC.DOM.isDownloadHref(href) ||
      Boolean(modal && (isNMM || (el.textContent || '').toLowerCase().includes('manual')));

    if (!looksLikeDownload) return;

    if ((hasRequirements || reqHref || unknown) && !cfg.instantDownload.skipRequirements) {
      NC.Logger.debug('InstantDownload', 'Yielding to native requirements UI');
      return;
    }

    if (processing.has(el) || (el.textContent || '').toLowerCase().includes('slow download')) return;

    processing.add(el);
    event.preventDefault();
    event.stopImmediatePropagation();

    try {
      await startDownloadFlow({
        btn: el,
        fileId: secureApiUrl ? null : fileId,
        isNMM,
        href:
          secureApiUrl ||
          href ||
          `https://www.nexusmods.com${location.pathname}?tab=files&file_id=${fileId}`,
      });
    } catch (err) {
      handleDownloadError(el, String(err));
    } finally {
      processing.delete(el);
    }
  }

  NC.Modules.instantDownload = {
    id: 'instantDownload',

    mount() {
      if (mounted) return;
      mounted = true;
      document.body?.addEventListener('click', onDocumentClick, true);
      this.onDomUpdate();
      NC.Logger.debug('InstantDownload', 'Mounted');
    },

    teardown() {
      if (!mounted) return;
      mounted = false;
      document.body?.removeEventListener('click', onDocumentClick, true);
      cancelErrorPageRetry(false);
      removeForceModManagerButtons();
      NC.Logger.debug('InstantDownload', 'Torn down');
    },

    onRouteChange() {
      if (!mounted) return;
      this.onDomUpdate();
    },

    onDomUpdate() {
      if (!mounted) return;
      if (recoverDownloadErrorPage()) return;
      autoStartDownload();
      setupSlowDownloadIntercept();
      injectForceModManagerButtons();
    },

    onConfigChange() {
      if (!mounted) return;
      injectForceModManagerButtons();
    },

    onPageHide() {
      cancelErrorPageRetry(false);
    },
  };
})(globalThis);
