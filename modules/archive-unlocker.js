(function (root) {
  'use strict';

  const NC = (root.NexusCore = root.NexusCore || {});
  NC.Modules = NC.Modules || {};

  let mounted = false;

  const ICON_MANAGER_SVG =
    '<svg class="icon icon-nmm nc-btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2L3 7v10l9 5 9-5V7l-9-5zm0 2.3L18.6 8 12 11.7 5.4 8 12 4.3zM5 9.9l6 3.4v6.4l-6-3.3V9.9zm14 6.5l-6 3.3v-6.4l6-3.4v6.5z"/></svg>';
  const ICON_MANUAL_SVG =
    '<svg class="icon icon-manual nc-btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 20h14v-2H5v2zm7-18v10.2l3.6-3.6L17 10l-5 5-5-5 1.4-1.4 3.6 3.6V2h0z"/></svg>';

  function getCfg() {
    return NC.Storage.getCachedConfig();
  }

  function buildArchiveHref(fileId, isNMM, gameId) {
    const cfg = getCfg();
    const instantOn = cfg.enabled && cfg.modules.instantDownload;
    const usePopup = !instantOn && cfg.archiveUnlocker.usePopupLinksWhenDirectOff && gameId;

    if (usePopup) {
      return {
        href: `/Core/Libs/Common/Widgets/ModRequirementsPopUp?id=${encodeURIComponent(fileId)}&game_id=${encodeURIComponent(gameId)}${isNMM ? '&nmm=1' : ''}`,
        popupClass: ' popup-btn-ajax',
      };
    }

    const base = `${location.origin}${location.pathname}`;
    return {
      href: `${base}?tab=files&file_id=${encodeURIComponent(fileId)}${isNMM ? '&nmm=1' : ''}`,
      popupClass: '',
    };
  }

  function createButtonListItems(fileId, gameId) {
    const esc = NC.DOM.escapeHtml;
    const nmm = buildArchiveHref(fileId, true, gameId);
    const manual = buildArchiveHref(fileId, false, gameId);
    const gameAttr = gameId ? ` data-nc-game-id="${esc(gameId)}"` : '';

    return `
      <li data-nc-injected="archive">
        <a data-nc-archive-btn="1" data-nc-file-id="${esc(fileId)}" data-nc-is-nmm="1"${gameAttr}
           class="btn inline-flex${nmm.popupClass}" href="${esc(nmm.href)}">
          ${ICON_MANAGER_SVG}
          <span class="flex-label">Mod manager download</span>
        </a>
      </li>
      <li data-nc-injected="archive">
        <a data-nc-archive-btn="1" data-nc-file-id="${esc(fileId)}" data-nc-is-nmm="0"${gameAttr}
           class="btn inline-flex${manual.popupClass}" href="${esc(manual.href)}">
          ${ICON_MANUAL_SVG}
          <span class="flex-label">Manual download</span>
        </a>
      </li>
    `;
  }

  function injectFooterShortcut() {
    const cfg = getCfg();
    if (!cfg.archiveUnlocker.showArchiveFooterLink) {
      document.querySelectorAll('[data-nc-injected="archive-footer"]').forEach((n) => n.remove());
      restoreHiddenNodes('#files-tab-footer');
      return;
    }

    const url = location.href;
    if (!url.includes('tab=files') || url.includes('category=archived')) return;

    const footer = document.querySelector('#files-tab-footer');
    if (!footer || footer.querySelector('[data-nc-injected="archive-footer"]')) return;

    // Respect existing native "File archive" button if Nexus already renders one
    const hasNative = Array.from(footer.querySelectorAll('a.btn .flex-label')).some(
      (el) => el.textContent.trim().toLowerCase() === 'file archive'
    );
    if (hasNative) return;

    const notice = footer.querySelector('p');
    if (notice && notice.dataset.ncHiddenNotice !== '1') {
      notice.dataset.ncHiddenNotice = '1';
      notice.dataset.ncOrigDisplay = notice.style.display || '';
      notice.style.display = 'none';
    }

    const archiveUrl = `${location.origin}${location.pathname}?tab=files&category=archived`;
    const btn = document.createElement('a');
    btn.className = 'btn inline-flex nc-archive-shortcut';
    btn.setAttribute('data-nc-injected', 'archive-footer');
    btn.href = archiveUrl;
    btn.innerHTML = '<span class="flex-label">File archive</span>';
    footer.appendChild(btn);
  }

  function findDownloadBoxForHeader(header) {
    // 1. Scan following siblings up to the next file header
    for (
      let sib = header.nextElementSibling;
      sib && !sib.classList?.contains('file-expander-header') && sib.tagName !== 'DT';
      sib = sib.nextElementSibling
    ) {
      if (sib.classList?.contains('accordion-downloads')) {
        return { box: sib, detailsContainer: sib.parentElement || sib };
      }
      if (!sib.querySelector?.('.file-expander-header')) {
        const nested = sib.querySelector?.('.accordion-downloads');
        if (nested) return { box: nested, detailsContainer: sib };
      }
      if (sib.tagName === 'DD') {
        return { box: sib.querySelector('.accordion-downloads'), detailsContainer: sib };
      }
    }

    // 2. Single-header parent container fallback
    const parent = header.parentElement;
    if (parent && parent.querySelectorAll(':scope > .file-expander-header').length === 1) {
      return {
        box: parent.querySelector('.accordion-downloads'),
        detailsContainer: parent,
      };
    }

    return { box: null, detailsContainer: header.nextElementSibling };
  }

  function unlockArchivedEntries() {
    const cfg = getCfg();
    if (!NC.DOM.isArchivePage()) return;

    const gameId = NC.DOM.getGameId();
    const seenHeaders = new Set();
    const headers = document.querySelectorAll(
      'dt.file-expander-header[data-id], .file-expander-header[data-id], .accordionitems dt[data-id]'
    );

    headers.forEach((header) => {
      if (seenHeaders.has(header)) return;
      seenHeaders.add(header);

      const fileId = header.getAttribute('data-id') || header.dataset?.id;
      if (!fileId || !/^\d+$/.test(fileId)) return;

      if (cfg.archiveUnlocker.skipUnsafeFiles && header.querySelector('.icon-tickunsafe')) {
        return;
      }

      const { box, detailsContainer } = findDownloadBoxForHeader(header);
      if (!box && !detailsContainer) return;

      // Never inject duplicate buttons into an entry we already unlocked
      const scope = detailsContainer || box;
      if (scope.querySelector('[data-nc-archive-btn="1"]')) return;

      if (box) {
        // Check if Nexus already rendered working download links inside .accordion-downloads
        const existingLinks = box.querySelectorAll('a[href*="file_id="], a[href*="ModRequirementsPopUp"]');
        if (existingLinks.length > 0) return;

        const blockingNotice = box.querySelector('p');
        if (blockingNotice && !cfg.archiveUnlocker.forceUnlockDisabled) return;

        if (blockingNotice) {
          blockingNotice.dataset.ncHiddenNotice = '1';
          blockingNotice.dataset.ncOrigDisplay = blockingNotice.style.display || '';
          blockingNotice.style.display = 'none';
        }

        if (box.tagName === 'UL') {
          box.insertAdjacentHTML('beforeend', createButtonListItems(fileId, gameId));
        } else {
          const ul = document.createElement('ul');
          ul.className = 'accordion-downloads clearfix nc-archive-ul';
          ul.setAttribute('data-nc-injected', 'archive');
          ul.innerHTML = createButtonListItems(fileId, gameId);
          box.appendChild(ul);
        }
        return;
      }

      // No .accordion-downloads box exists (author/Nexus completely hid downloads)
      if (!cfg.archiveUnlocker.forceUnlockDisabled || !detailsContainer) return;

      const wrapper = document.createElement('div');
      wrapper.className = 'nc-archive-wrapper tabbed-block';
      wrapper.setAttribute('data-nc-injected', 'archive');
      wrapper.innerHTML = `<ul class="accordion-downloads clearfix nc-archive-ul">${createButtonListItems(
        fileId,
        gameId
      )}</ul>`;
      detailsContainer.appendChild(wrapper);
    });
  }

  function restoreHiddenNodes(selectorScope = '') {
    const query = selectorScope
      ? `${selectorScope} [data-nc-hidden-notice="1"]`
      : '[data-nc-hidden-notice="1"]';
    document.querySelectorAll(query).forEach((el) => {
      el.style.display = el.dataset.ncOrigDisplay || '';
      delete el.dataset.ncHiddenNotice;
      delete el.dataset.ncOrigDisplay;
    });
  }

  function cleanupAllInjected() {
    document
      .querySelectorAll('[data-nc-injected="archive"], [data-nc-injected="archive-footer"]')
      .forEach((node) => node.remove());
    restoreHiddenNodes();
  }

  NC.Modules.archiveUnlocker = {
    id: 'archiveUnlocker',

    mount() {
      if (mounted) return;
      mounted = true;
      this.onDomUpdate();
      NC.Logger.debug('ArchiveUnlocker', 'Mounted');
    },

    teardown() {
      if (!mounted) return;
      mounted = false;
      cleanupAllInjected();
      NC.Logger.debug('ArchiveUnlocker', 'Torn down');
    },

    onRouteChange() {
      if (!mounted) return;
      this.onDomUpdate();
    },

    onDomUpdate() {
      if (!mounted || !NC.DOM.isModPage()) return;
      injectFooterShortcut();
      unlockArchivedEntries();
    },

    onConfigChange() {
      if (!mounted) return;
      // Rebuild unlocked buttons cleanly so sub-option changes apply immediately
      cleanupAllInjected();
      this.onDomUpdate();
    },
  };
})(globalThis);
