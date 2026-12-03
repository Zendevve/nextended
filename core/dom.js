(function (root) {
  'use strict';

  const NC = (root.NexusCore = root.NexusCore || {});

  const REQUIREMENTS_URL_RE = /ModRequirementsPopUp|tab=requirements/i;
  const MOD_PAGE_RE = /\/mods\/\d+/i;
  const COLLECTION_ROUTE_RE = /^\/(?:games\/)?([^/]+)\/collections\/([^/]+)(?:\/revisions\/(\d+))?/i;

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&"'<>]/g, (ch) => ({
      '&': '&amp;',
      '"': '&quot;',
      "'": '&#39;',
      '<': '&lt;',
      '>': '&gt;',
    })[ch]);
  }

  function sanitizeFilename(name) {
    if (!name) return '';
    return (
      String(name)
        .replace(/\\/g, '/')
        .split('/')
        .pop()
        .replace(/[<>:"/\\|?*]/g, '_')
        .replace(/^\.+/, '')
        .trim() || 'nexus_download'
    );
  }

  function formatSizeKB(sizeInKB) {
    const kb = Number(sizeInKB) || 0;
    const mb = kb / 1024;
    const gb = mb / 1024;
    return gb >= 1 ? `${gb.toFixed(2)} GB` : `${mb.toFixed(2)} MB`;
  }

  function appendNmmParam(href) {
    if (!href || /(?:[?&])nmm=1(?:&|$)/i.test(href)) return href;
    return `${href}${href.includes('?') ? '&' : '?'}nmm=1`;
  }

  function isModPage(pathname = location.pathname) {
    return MOD_PAGE_RE.test(pathname);
  }

  function isArchivePage(url = location.href) {
    return isModPage() && /(?:[?&])category=archived(?:&|$)/i.test(url);
  }

  function parseCollectionRoute(pathname = location.pathname) {
    const m = pathname.match(COLLECTION_ROUTE_RE);
    if (!m) return null;
    // Avoid false positives on /collections root pages without a game domain
    if (m[1].toLowerCase() === 'collections') return null;
    return {
      gameDomain: m[1],
      collectionSlug: m[2],
      revisionNumber: m[3] ? parseInt(m[3], 10) : null,
    };
  }

  function getPageContext(href = location.href) {
    let pathname = location.pathname;
    let search = location.search;
    try {
      const u = new URL(href);
      pathname = u.pathname;
      search = u.search;
    } catch {}

    const collection = parseCollectionRoute(pathname);
    if (collection) {
      return { kind: 'collection', collection };
    }
    if (MOD_PAGE_RE.test(pathname)) {
      if (/(?:[?&])category=archived(?:&|$)/i.test(search)) {
        return { kind: 'archive' };
      }
      return { kind: 'mod' };
    }
    return { kind: 'other' };
  }

  function isRequirementsUrl(href) {
    return REQUIREMENTS_URL_RE.test(String(href || ''));
  }

  function isDownloadHref(href) {
    const lower = String(href || '').toLowerCase();
    return (
      isRequirementsUrl(lower) ||
      lower.includes('tab=files&file_id=') ||
      lower.includes('file_id=') ||
      lower.includes('/api/files/') ||
      lower.startsWith('nxm://')
    );
  }

  function isNMMDownload(el, href = '') {
    const link = String(href || '');
    if (link && (/^nxm:\/\//i.test(link) || /(?:[?&])nmm=1(?:&|$)/i.test(link))) {
      return true;
    }
    if (!el) return false;
    if (el.dataset?.ncIsNmm !== undefined) return el.dataset.ncIsNmm === '1';
    if (el.id === 'action-vortex' || el.id === 'action-nmm') return true;
    const label = `${el.textContent || ''} ${el.getAttribute?.('aria-label') || ''}`.toLowerCase();
    return /(vortex|mod manager|manager download)/i.test(label);
  }

  function extractFileId(href) {
    const raw = String(href || '').trim();
    if (!raw) return null;
    try {
      if (/^nxm:\/\//i.test(raw)) {
        const m = raw.match(/^nxm:\/\/[^?#]*\/files\/([1-9]\d*)(?:[?#]|\/?$)/i);
        if (m) return m[1];
        const qIdx = raw.indexOf('?');
        if (qIdx !== -1) {
          const q = new URLSearchParams(raw.slice(qIdx + 1));
          return q.get('file_id') || q.get('id') || null;
        }
        return null;
      }
      const u = new URL(raw, location.href);
      return (
        u.searchParams.get('id') ||
        u.searchParams.get('file_id') ||
        u.pathname.match(/\/api\/files\/(\d+)/)?.[1] ||
        u.pathname.match(/\/files\/(\d+)(?:\.json)?$/)?.[1] ||
        null
      );
    } catch {
      return null;
    }
  }

  function getGameId(el = null) {
    const asNumeric = (v) => (/^\d+$/.test(String(v ?? '').trim()) ? String(v).trim() : null);

    // 1. Explicit data attribute on our own elements
    if (el?.dataset?.ncGameId) {
      const id = asNumeric(el.dataset.ncGameId);
      if (id) return id;
    }

    // 2. Walk up DOM + ShadowRoot hosts for Nexus Web Components
    for (let n = el; n; n = n instanceof ShadowRoot ? n.host : n.parentNode) {
      if (n.tagName === 'MOD-DOWNLOAD-BUTTONS' || n.tagName === 'MOD-FILE-DOWNLOAD') {
        const id = asNumeric(n.getAttribute('game-id'));
        if (id) return id;
      }
    }

    // 3. Page section container
    const sectionId = asNumeric(document.getElementById('section')?.dataset?.gameId);
    if (sectionId) return sectionId;

    // 4. Unique numeric game-id attribute on the page
    const ids = [
      ...new Set(
        Array.from(
          document.querySelectorAll('[data-game-id], [game-id]'),
          (node) => asNumeric(node.dataset?.gameId || node.getAttribute('game-id'))
        ).filter(Boolean)
      ),
    ];
    if (ids.length === 1) return ids[0];

    // 5. Inline scripts (replaces MAIN-world window.current_game_id safely in MV3 isolated world)
    for (const script of document.querySelectorAll('script')) {
      const txt = script.textContent || '';
      if (!txt) continue;
      const m = txt.match(/(?:current_game_id|game_id|gameId)\s*[:=]\s*["']?(\d+)/);
      if (m) return m[1];
    }

    NC.Logger.debug('DOM', 'getGameId: no numeric game_id found on page');
    return null;
  }

  function readRequirementsFlag(el) {
    if (!el?.getAttribute) return null;
    let sawAttr = false;
    let hasReqs = false;
    let parseErr = false;

    const inspect = (attr, isDependencyList) => {
      const val = el.getAttribute(attr);
      if (val == null) return;
      sawAttr = true;
      try {
        const parsed = JSON.parse(val);
        if (
          Array.isArray(parsed) &&
          (isDependencyList
            ? parsed.some((group) => Array.isArray(group?.files) && group.files.length > 0)
            : parsed.length > 0)
        ) {
          hasReqs = true;
        }
      } catch {
        parseErr = true;
      }
    };

    inspect('requirements', false);
    inspect('dependencies', true);

    if (!sawAttr) return false;
    if (hasReqs) return true;
    return parseErr ? null : false;
  }

  function detectRequirements(elements) {
    let definitelyFalse = false;
    let sawCandidate = false;
    for (const el of elements) {
      if (!el) continue;
      sawCandidate = true;
      const flag = readRequirementsFlag(el);
      if (flag === true) return { hasRequirements: true, unknown: false };
      if (flag === false) definitelyFalse = true;
    }
    return { hasRequirements: false, unknown: !definitelyFalse && sawCandidate };
  }

  function getFilenameFromHeaders(headersStr) {
    if (!headersStr) return null;
    const match = String(headersStr).match(
      /content-disposition\s*:[^\r\n]*filename\*?=(?:UTF-8''|["'])?([^"';\r\n]+)/i
    );
    if (!match?.[1]) return null;
    try {
      return decodeURIComponent(match[1].replace(/["']/g, '').trim());
    } catch {
      return match[1].replace(/["']/g, '').trim();
    }
  }

  NC.DOM = {
    escapeHtml,
    sanitizeFilename,
    formatSizeKB,
    appendNmmParam,
    isModPage,
    isArchivePage,
    parseCollectionRoute,
    getPageContext,
    isRequirementsUrl,
    isDownloadHref,
    isNMMDownload,
    extractFileId,
    getGameId,
    detectRequirements,
    getFilenameFromHeaders,
  };
})(globalThis);
