(function (root) {
  'use strict';

  const NC = (root.NexusCore = root.NexusCore || {});
  NC.Modules = NC.Modules || {};

  const GRAPHQL_ENDPOINT = 'https://api-router.nexusmods.com/graphql';

  let mounted = false;
  let activeRouteKey = null;
  let activeController = null;
  let modalTitleSeq = 0;

  function getCfg() {
    return NC.Storage.getCachedConfig();
  }

  function findCollectionMountPoint() {
    return (
      document.querySelector('#mainContent > div > div.relative > div.next-container') ||
      document.querySelector('#mainContent .next-container') ||
      document.querySelector('main .next-container') ||
      document.querySelector('#mainContent')
    );
  }

  async function graphqlQuery(operationName, query, variables) {
    const res = await fetch(GRAPHQL_ENDPOINT, {
      method: 'POST',
      mode: 'cors',
      credentials: 'include',
      referrer: location.href,
      referrerPolicy: 'strict-origin-when-cross-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ operationName, query, variables }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data || null;
  }

  async function fetchCollectionRevisionMods(slug, revision = null) {
    const data = await graphqlQuery(
      'CollectionRevisionMods',
      'query CollectionRevisionMods ($revision: Int, $slug: String!, $viewAdultContent: Boolean) { collectionRevision (revision: $revision, slug: $slug, viewAdultContent: $viewAdultContent) { externalResources { id, name, resourceType, resourceUrl }, modFiles { fileId, optional, file { fileId, name, uri, size, version, date, mod { adult, modId, name, version, game { domainName, id } } } } } }',
      { slug, viewAdultContent: true, revision }
    );
    const rev = data?.collectionRevision;
    if (!rev || !Array.isArray(rev.modFiles)) return null;

    rev.modFiles = rev.modFiles
      .filter((m) => m?.file?.mod?.game)
      .map((modFile) => {
        modFile.file.url = `https://www.nexusmods.com/${modFile.file.mod.game.domainName}/mods/${modFile.file.mod.modId}?tab=files&file_id=${modFile.file.fileId}`;
        return modFile;
      });

    return rev;
  }

  async function fetchCollectionRevisionsList(domainName, slug) {
    const data = await graphqlQuery(
      'CollectionRevisions',
      'query CollectionRevisions ($domainName: String, $slug: String!) { collection (domainName: $domainName, slug: $slug) { revisions { adultContent, createdAt, discardedAt, id, latest, revisionNumber, revisionStatus, totalSize, modCount } } }',
      { domainName, slug }
    );
    return data?.collection?.revisions || null;
  }

  class CollectionController {
    constructor(gameDomain, collectionSlug, revisionNumber = null) {
      this.gameDomain = gameDomain;
      this.collectionSlug = collectionSlug;
      this.revisionNumber = revisionNumber;

      this.mods = { all: [], mandatory: [], optional: [] };
      this.destroyed = false;

      // Queue state
      this.status = 'idle'; // 'idle' | 'downloading' | 'paused' | 'stopped' | 'finished'
      this.totalCount = 0;
      this.completedCount = 0;
      this.activeWait = null;
      this.skipTo = false;
      this.skipToIndex = 0;
      this.lastBatch = null;

      this._batchActive = false;

      // Active modals & cleanup references
      this.openModals = new Set();
      this.docClickHandlers = [];
      this.docKeyHandlers = [];

      this.root = document.createElement('section');
      this.root.className = 'nc-col-panel';
      this.root.setAttribute('data-nc-ui', 'collection');
      this.root.setAttribute('data-nc-injected', 'collection');
      this.root.innerHTML = `
        <div class="nc-col-loading">
          <span class="nc-spinner"></span>
          <span>nextended — Loading collection manifest…</span>
        </div>
      `;
    }

    async init() {
      const rev = await fetchCollectionRevisionMods(this.collectionSlug, this.revisionNumber);
      if (this.destroyed) return;

      if (!rev) {
        this.root.innerHTML = `
          <div class="nc-col-error-box">
            <span>nextended: Could not load the collection mod list. Check your connection and reload the page.</span>
            <button type="button" class="nc-btn nc-btn--ghost" id="ncColRetryBtn">Retry</button>
          </div>
        `;
        this.root.querySelector('#ncColRetryBtn')?.addEventListener('click', () => this.init());
        return;
      }

      const sorted = rev.modFiles.sort((a, b) =>
        a.file.mod.name.localeCompare(b.file.mod.name)
      );
      const mandatory = sorted.filter((m) => !m.optional);
      const optional = sorted.filter((m) => m.optional);
      this.mods = {
        all: [...mandatory, ...optional],
        mandatory,
        optional,
      };

      this.renderShell();
    }

    renderShell() {
      const cfg = getCfg().collectionDownloader;
      const esc = NC.DOM.escapeHtml;
      const totalSizeKB = this.mods.all.reduce((acc, m) => acc + (Number(m.file.size) || 0), 0);

      this.root.innerHTML = `
        <div class="nc-col-header">
          <div class="nc-col-title-group">
            <span class="nc-col-badge">NEXTENDED</span>
            <span class="nc-col-heading">Collection Batch Downloader</span>
            <span class="nc-col-meta">${this.mods.all.length} mods · ${esc(NC.DOM.formatSizeKB(totalSizeKB))}</span>
          </div>
          <div class="nc-col-header-actions">
            <button type="button" class="nc-btn nc-btn--ghost" id="ncImportDownloadedBtn" title="Select files from your local downloads folder to mark already-downloaded mods">
              Import Downloaded
            </button>
            <button type="button" class="nc-btn nc-btn--ghost nc-btn--icon" id="ncImportInfoBtn" title="How importing works" aria-label="How importing works">?</button>
          </div>
        </div>

        <div class="nc-col-controls" id="ncColControls">
          <div class="nc-segmented" role="radiogroup" aria-label="Download Method">
            <label class="nc-segmented__opt">
              <input type="radio" name="ncColMethod" value="vortex" ${cfg.downloadMethod === 'vortex' ? 'checked' : ''}>
              <span>Mod Manager (Vortex / MO2)</span>
            </label>
            <label class="nc-segmented__opt">
              <input type="radio" name="ncColMethod" value="browser" ${cfg.downloadMethod === 'browser' ? 'checked' : ''}>
              <span>Browser Direct</span>
            </label>
          </div>

          <div class="nc-split-btn">
            <button type="button" class="nc-btn nc-btn--primary nc-split-btn__main" id="ncDownloadAllBtn">
              <span>Download all mods</span>
              <span class="nc-pill">${this.mods.all.length}</span>
            </button>
            <div class="nc-dropdown">
              <button type="button" class="nc-btn nc-btn--primary nc-split-btn__caret" id="ncColMenuBtn" aria-label="More download options" aria-haspopup="true" aria-expanded="false">▾</button>
              <div class="nc-dropdown__menu nc-hidden" id="ncColMenu">
                <button type="button" class="nc-dropdown__item" id="ncDlMandatoryBtn">
                  <span>Download mandatory only</span>
                  <span class="nc-pill nc-pill--muted">${this.mods.mandatory.length}</span>
                </button>
                <button type="button" class="nc-dropdown__item" id="ncDlOptionalBtn">
                  <span>Download optional only</span>
                  <span class="nc-pill nc-pill--muted">${this.mods.optional.length}</span>
                </button>
                <div class="nc-dropdown__sep"></div>
                <button type="button" class="nc-dropdown__item" id="ncSelectModsBtn">
                  <span>Select specific mods…</span>
                </button>
                <button type="button" class="nc-dropdown__item" id="ncUpdateRevBtn">
                  <span>Update collection (revision diff)…</span>
                </button>
                <div class="nc-dropdown__sep"></div>
                <button type="button" class="nc-dropdown__item nc-dropdown__item--danger" id="ncClearColHistoryBtn">
                  <span>Clear saved progress history</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <p class="nc-col-panel-status nc-hidden" id="ncColPanelStatus"></p>

        <div class="nc-visually-hidden" id="ncPoliteLive" aria-live="polite" aria-atomic="true"></div>
        <div class="nc-visually-hidden" id="ncAssertiveLive" aria-live="assertive" aria-atomic="true"></div>

        <div class="nc-col-progress nc-hidden" id="ncColProgressArea">
          <div class="nc-progress-row">
            <div class="nc-progress-bar">
              <div class="nc-progress-bar__fill" id="ncProgressFill" style="width:0%"></div>
              <div class="nc-progress-bar__overlay">
                <span id="ncProgressPct">0%</span>
                <span id="ncProgressStatus">Downloading…</span>
                <span id="ncProgressFrac">0/0</span>
              </div>
            </div>
            <div class="nc-progress-actions">
              <button type="button" class="nc-btn nc-btn--primary" id="ncPlayPauseBtn" aria-label="Pause downloads" aria-pressed="false">Pause</button>
              <button type="button" class="nc-btn nc-btn--danger" id="ncStopBtn" aria-label="Stop queue">Stop</button>
            </div>
          </div>

          <div class="nc-progress-toolbar">
            <div class="nc-inline-inputs">
              <label class="nc-field" title="Estimated download speed (MB/s) used solely to pace pauses between mods — does not throttle actual speed.">
                <span>Est. Speed (MB/s)</span>
                <input type="number" id="ncDlSpeedInput" min="0.1" step="0.1" value="${esc(cfg.downloadSpeedMbps)}">
              </label>
              <label class="nc-field" title="Base delay in seconds between downloads. Set to 0 to disable pacing pause.">
                <span>Extra Pause (s)</span>
                <input type="number" id="ncExtraPauseInput" min="0" step="1" value="${esc(cfg.extraPauseSeconds)}">
              </label>
            </div>
            <div class="nc-inline-actions">
              <button type="button" class="nc-btn nc-btn--ghost" id="ncSkipPauseBtn" disabled>Skip wait</button>
              <input type="number" class="nc-index-input" id="ncSkipIndexInput" min="1" placeholder="Index" aria-label="Skip to mod number">
              <button type="button" class="nc-btn nc-btn--ghost" id="ncSkipToIndexBtn">Skip to</button>
            </div>
            <p class="nc-wait-status" id="ncWaitStatus"></p>
          </div>
        </div>

        <div class="nc-col-summary nc-hidden" id="ncColSummary"></div>

        <div class="nc-col-logs">
          <button type="button" class="nc-logs-toggle" id="ncToggleLogsBtn">
            ${cfg.autoExpandLogs ? 'Hide Logs' : 'Show Logs'}
          </button>
          <div class="nc-logs-box ${cfg.autoExpandLogs ? '' : 'nc-hidden'}" id="ncLogsBox"></div>
        </div>
      `;

      this.bindShellEvents();
    }

    bindShellEvents() {
      const $ = (sel) => this.root.querySelector(sel);

      this.controlsEl = $('#ncColControls');
      this.progressAreaEl = $('#ncColProgressArea');
      this.progressFillEl = $('#ncProgressFill');
      this.progressPctEl = $('#ncProgressPct');
      this.progressStatusEl = $('#ncProgressStatus');
      this.progressFracEl = $('#ncProgressFrac');
      this.playPauseBtn = $('#ncPlayPauseBtn');
      this.skipWaitBtn = $('#ncSkipPauseBtn');
      this.waitStatusEl = $('#ncWaitStatus');
      this.politeLiveEl = $('#ncPoliteLive');
      this.assertiveLiveEl = $('#ncAssertiveLive');
      this.logsBoxEl = $('#ncLogsBox');
      this.toggleLogsBtn = $('#ncToggleLogsBtn');
      this.panelStatusEl = $('#ncColPanelStatus');
      this.summaryEl = $('#ncColSummary');

      // Method radios
      this.root.querySelectorAll('input[name="ncColMethod"]').forEach((radio) => {
        radio.addEventListener('change', () => {
          NC.Storage.patchConfig((c) => {
            c.collectionDownloader.downloadMethod = radio.value;
          });
        });
      });

      // Dropdown menu
      const menuBtn = $('#ncColMenuBtn');
      const menu = $('#ncColMenu');
      const setShellMenuOpen = (open) => this._setMenuOpen(menu, menuBtn, open);
      const closeShellMenu = () => setShellMenuOpen(false);
      menuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setShellMenuOpen(menu.classList.contains('nc-hidden'));
      });
      const closeMenuOnOutside = (e) => {
        if (!menu.contains(e.target) && !menuBtn.contains(e.target)) {
          closeShellMenu();
        }
      };
      document.addEventListener('click', closeMenuOnOutside);
      this.docClickHandlers.push(closeMenuOnOutside);
      const onShellMenuKey = (e) => {
        if (e.key !== 'Escape' || menu.classList.contains('nc-hidden')) return;
        closeShellMenu();
        menuBtn.focus();
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      document.addEventListener('keydown', onShellMenuKey);
      this.docKeyHandlers.push(onShellMenuKey);

      // Action buttons
      $('#ncDownloadAllBtn').addEventListener('click', () => this.downloadQueue(this.mods.all, 'all', { source: 'all' }));
      $('#ncDlMandatoryBtn').addEventListener('click', () => {
        closeShellMenu();
        this.downloadQueue(this.mods.mandatory, 'mandatory', { source: 'mandatory' });
      });
      $('#ncDlOptionalBtn').addEventListener('click', () => {
        closeShellMenu();
        this.downloadQueue(this.mods.optional, 'optional', { source: 'optional' });
      });
      $('#ncSelectModsBtn').addEventListener('click', (e) => {
        const itemTrigger = e.currentTarget;
        closeShellMenu();
        this.openSelectModsModal(itemTrigger);
      });
      $('#ncUpdateRevBtn').addEventListener('click', (e) => {
        const itemTrigger = e.currentTarget;
        closeShellMenu();
        this.openUpdateRevisionModal(itemTrigger);
      });
      $('#ncClearColHistoryBtn').addEventListener('click', async () => {
        closeShellMenu();
        const clearChoice = await this.openClearHistoryDialog();
        if (clearChoice !== 'clear') return;
        const history = await NC.Storage.getCollectionHistory();
        if (history[this.gameDomain]?.[this.collectionSlug]) {
          delete history[this.gameDomain][this.collectionSlug];
          await NC.Storage.saveCollectionHistory(history);
        }
        NC.Logger.toast('Cleared saved download history for this collection.', 'info');
      });

      // Import downloaded mods
      $('#ncImportDownloadedBtn').addEventListener('click', () => this.importDownloadedFolder());
      $('#ncImportInfoBtn').addEventListener('click', () => {
        NC.Logger.toast(
          `Select archives from your downloads folder (e.g. AppData\\Roaming\\Vortex\\downloads\\${this.gameDomain}) to skip already-downloaded mods.`,
          'info',
          8000
        );
      });

      // Queue toolbar
      this.playPauseBtn.addEventListener('click', () => {
        if (this.status === 'downloading') {
          this.setQueueStatus('paused');
        } else if (this.status === 'paused') {
          this.setQueueStatus('downloading');
        }
      });
      $('#ncStopBtn').addEventListener('click', () => this.setQueueStatus('stopped'));

      $('#ncDlSpeedInput').addEventListener('change', (e) => {
        const val = parseFloat(e.target.value);
        if (Number.isFinite(val) && val > 0) {
          NC.Storage.patchConfig((c) => {
            c.collectionDownloader.downloadSpeedMbps = val;
          });
        }
      });

      $('#ncExtraPauseInput').addEventListener('change', (e) => {
        const val = parseInt(e.target.value, 10);
        if (Number.isFinite(val) && val >= 0) {
          NC.Storage.patchConfig((c) => {
            c.collectionDownloader.extraPauseSeconds = val;
          });
        }
      });

      $('#ncSkipPauseBtn').addEventListener('click', () => {
        if (this.activeWait) this.activeWait.skipped = true;
      });

      $('#ncSkipToIndexBtn').addEventListener('click', () => {
        const idx = parseInt($('#ncSkipIndexInput').value, 10);
        if (Number.isInteger(idx) && idx > this.completedCount && idx <= this.totalCount) {
          this.skipTo = true;
          this.skipToIndex = idx;
        }
      });

      // Log toggle (fixes original NDC undefined logContainer bug!)
      this.toggleLogsBtn.addEventListener('click', () => {
        const hidden = this.logsBoxEl.classList.toggle('nc-hidden');
        this.toggleLogsBtn.textContent = hidden ? 'Show Logs' : 'Hide Logs';
        NC.Storage.patchConfig((c) => {
          c.collectionDownloader.autoExpandLogs = !hidden;
        });
      });
    }

    syncConfigToUI() {
      if (!this.root) return;
      const cfg = getCfg().collectionDownloader;
      this.root.querySelectorAll('input[name="ncColMethod"]').forEach((r) => {
        r.checked = r.value === cfg.downloadMethod;
      });
      const speedEl = this.root.querySelector('#ncDlSpeedInput');
      const pauseEl = this.root.querySelector('#ncExtraPauseInput');
      if (speedEl && document.activeElement !== speedEl) speedEl.value = cfg.downloadSpeedMbps;
      if (pauseEl && document.activeElement !== pauseEl) pauseEl.value = cfg.extraPauseSeconds;
    }

    log(html, level = 'normal') {
      if (!this.logsBoxEl) return null;
      const row = document.createElement('div');
      row.className = `nc-log-row nc-log-row--${level}`;
      const ts = new Date().toLocaleTimeString();
      row.innerHTML = `<span class="nc-log-ts">[${ts}]</span><span class="nc-log-msg">${html}</span>`;
      this.logsBoxEl.appendChild(row);
      this.logsBoxEl.scrollTop = this.logsBoxEl.scrollHeight;
      return row;
    }

    setQueueStatus(nextStatus) {
      this.status = nextStatus;
      const labels = {
        downloading: 'Downloading…',
        paused: 'Paused',
        finished: 'Finished',
        stopped: 'Stopped',
        idle: 'Idle',
      };
      if (this.progressStatusEl) this.progressStatusEl.textContent = labels[nextStatus] || nextStatus;
      const isPaused = nextStatus === 'paused';
      if (this.playPauseBtn) {
        this.playPauseBtn.textContent = isPaused ? 'Resume' : 'Pause';
        this.playPauseBtn.setAttribute('aria-label', isPaused ? 'Resume downloads' : 'Pause downloads');
        this.playPauseBtn.setAttribute('aria-pressed', String(isPaused));
      }
      if (this.skipWaitBtn) {
        const hadSkipWaitFocus = document.activeElement === this.skipWaitBtn;
        const skipLabel = this.activeWait ? `Skip ${this.activeWait.label}` : 'Skip wait';
        this.skipWaitBtn.disabled = !this.activeWait;
        this.skipWaitBtn.textContent = skipLabel;
        this.skipWaitBtn.setAttribute('aria-label', skipLabel);
        if (hadSkipWaitFocus && this.skipWaitBtn.disabled) {
          this.focusElement(this.playPauseBtn);
        }
      }
      if (this.panelStatusEl) {
        if ((isPaused || nextStatus === 'stopped') && !this.activeWait) {
          this.panelStatusEl.textContent = isPaused
            ? 'Pause requested during a download takes effect after the current mod settles.'
            : 'Stop requested during a download takes effect after the current mod settles.';
          this.panelStatusEl.classList.remove('nc-hidden');
        } else {
          this.panelStatusEl.textContent = '';
          this.panelStatusEl.classList.add('nc-hidden');
        }
      }
    }

    announcePolite(message) {
      if (!this.politeLiveEl || this.destroyed) return;
      this.politeLiveEl.textContent = message;
    }

    announceAssertive(message) {
      if (!this.assertiveLiveEl || this.destroyed) return;
      this.assertiveLiveEl.textContent = message;
    }

    updateProgressUI() {
      const pct = this.totalCount > 0 ? ((this.completedCount / this.totalCount) * 100).toFixed(1) : '0.0';
      if (this.progressFillEl) this.progressFillEl.style.width = `${pct}%`;
      if (this.progressPctEl) this.progressPctEl.textContent = `${pct}%`;
      if (this.progressFracEl) this.progressFracEl.textContent = `${this.completedCount}/${this.totalCount}`;
    }

    importDownloadedFolder() {
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.addEventListener('change', async () => {
        const files = Array.from(input.files || []);
        if (!files.length) return;

        const matched = this.mods.all.filter((mod) =>
          files.some((f) => mod.file.uri && f.name.includes(mod.file.uri))
        );
        const unmatchedCount = files.filter(
          (f) => !matched.some((mod) => mod.file.uri && f.name.includes(mod.file.uri))
        ).length;

        const history = await NC.Storage.getCollectionHistory();
        history[this.gameDomain] ??= {};
        history[this.gameDomain][this.collectionSlug] ??= {};
        const colHist = history[this.gameDomain][this.collectionSlug];

        colHist.all = [...new Set(matched.map((m) => m.fileId))];
        colHist.mandatory = [...new Set(matched.filter((m) => !m.optional).map((m) => m.fileId))];
        colHist.optional = [...new Set(matched.filter((m) => m.optional).map((m) => m.fileId))];

        await NC.Storage.saveCollectionHistory(history);

        this.log(
          `Imported <strong>${matched.length}</strong> already-downloaded mods into history (${unmatchedCount} unmatched local files).`,
          'info'
        );
        NC.Logger.toast(`Imported ${matched.length} mods to skip history.`, 'info');
      });
      input.click();
    }

    async waitWithControls(totalSeconds, waitOptions = {}) {
      if (totalSeconds <= 0) return;
      const label = waitOptions.label || 'wait';
      const messageFn = waitOptions.messageFn || null;
      const waitState = { label, skipped: false };
      this.activeWait = waitState;

      let remainingMs = totalSeconds * 1000;
      let lastWaitText = null;
      const renderWait = () => {
        if (!this.waitStatusEl) return;
        const remaining = Math.max(0, Math.ceil(remainingMs / 1000));
        const mins = Math.floor(remaining / 60);
        const secs = remaining % 60;
        const msg = messageFn
          ? messageFn(mins, secs)
          : `${label}: ${mins}m ${secs}s remaining…`;
        const text = this.status === 'paused' ? `${msg} (paused)` : msg;
        if (text !== lastWaitText) {
          lastWaitText = text;
          this.waitStatusEl.textContent = text;
        }
      };

      this.announcePolite(`${label} started.`);
      this.setQueueStatus(this.status);
      renderWait();

      await new Promise((resolve) => {
        let lastTickAt = Date.now();
        let settled = false;
        const finishWait = () => {
          if (settled) return;
          settled = true;
          clearInterval(timer);
          resolve();
        };
        const timer = setInterval(() => {
          if (this.destroyed || this.status === 'stopped') {
            finishWait();
            return;
          }
          if (waitState.skipped) {
            finishWait();
            return;
          }
          const now = Date.now();
          if (this.status !== 'paused') {
            remainingMs -= now - lastTickAt;
            if (remainingMs <= 0) {
              remainingMs = 0;
              renderWait();
              finishWait();
              return;
            }
          }
          lastTickAt = now;
          renderWait();
        }, 200);
      });

      const endedByStop = this.destroyed || this.status === 'stopped';
      if (this.activeWait === waitState) this.activeWait = null;
      if (this.waitStatusEl) this.waitStatusEl.textContent = '';
      this.setQueueStatus(this.status);
      if (!endedByStop) this.announcePolite(`${label} ended.`);
    }

    async downloadQueue(mods, tier = null, options = {}) {
      if (
        this._batchActive ||
        this.openModals.size > 0 ||
        this.status === 'downloading' ||
        this.status === 'paused'
      ) {
        this.setQueueStatus(this.status);
        return;
      }
      this._batchActive = true;
      try {
        await this._runDownloadQueue(mods, tier, options);
      } finally {
        this._batchActive = false;
      }
    }

    async _runDownloadQueue(mods, tier = null, options = {}) {
      if (!mods || !mods.length) {
        if (this.panelStatusEl) {
          this.panelStatusEl.textContent = 'No mods selected to download. Nothing was started.';
          this.panelStatusEl.classList.remove('nc-hidden');
        } else {
          NC.Logger.toast('No mods selected to download.', 'info');
        }
        return;
      }

      const cfg = getCfg().collectionDownloader;
      const isNMM = cfg.downloadMethod === 'vortex';
      const source = options.source || tier || 'select';
      const bypassDecisions = source === 'resume-remaining' || source === 'retry-failed';
      const fullScopeMods =
        Array.isArray(options.fullScopeMods) && options.fullScopeMods.length ? options.fullScopeMods : mods;
      // Explicit offset wins; otherwise carried buckets account for preceding mods.
      const carriedAccountedCount = ['handedOff', 'historySkipped', 'skipToSkipped', 'failed', 'halted'].reduce(
        (acc, key) => acc + (Number(options.carriedBuckets?.[key]) || 0),
        0
      );
      const indexOffset = Math.max(0, Number(options.indexOffset) || carriedAccountedCount);

      if (!bypassDecisions) {
        const scopeLabels = {
          all: 'All mods in this collection',
          mandatory: 'Mandatory mods only',
          optional: 'Optional mods only',
          select: 'Selected mods',
          revision: 'Updated and added mods from the revision update',
        };
        const totalSizeKB = mods.reduce((acc, m) => acc + (Number(m.file.size) || 0), 0);
        const reviewChoice = await this.openReviewDialog({
          scopeLabel: scopeLabels[source] || 'Selected mods',
          modCount: mods.length,
          totalSizeLabel: NC.DOM.formatSizeKB(totalSizeKB),
          destinationLabel: isNMM ? 'Mod Manager (Vortex / MO2)' : 'Browser Direct',
        });
        if (this.destroyed) return;
        if (reviewChoice !== 'start') {
          if (source === 'select') {
            this.openSelectModsModal(
              this.root?.querySelector('#ncColMenuBtn') || null,
              options.selectedIds || null
            );
          } else {
            this.focusElement(this.root?.querySelector('#ncDownloadAllBtn'));
          }
          return;
        }
      }

      // History check & optional resume
      let history = null;
      let tierHistorySet = null;
      let startOverPending = !!options.startOverPending;
      if (tier !== null) {
        history = await NC.Storage.getCollectionHistory();
        history[this.gameDomain] ??= {};
        history[this.gameDomain][this.collectionSlug] ??= {};
        history[this.gameDomain][this.collectionSlug][tier] ??= [];

        tierHistorySet = new Set(history[this.gameDomain][this.collectionSlug][tier]);
        if (this.destroyed || this.status === 'stopped') return;
        const resumeCount = mods.filter((m) => tierHistorySet.has(m.fileId)).length;
        if (resumeCount > 0 && !bypassDecisions) {
          const resumeChoice = await this.openResumeDialog(resumeCount, mods.length);
          if (this.destroyed) return;
          if (resumeChoice === 'start-over') {
            startOverPending = true;
          } else if (resumeChoice === 'skip') {
            startOverPending = false;
          } else {
            this.focusElement(this.root?.querySelector('#ncDownloadAllBtn'));
            return;
          }
        }
      }

      this.totalCount = fullScopeMods.length || mods.length;
      this.completedCount = Math.min(indexOffset, this.totalCount);
      this.activeWait = null;
      this.skipTo = false;
      this.skipToIndex = 0;

      this.clearFinishSummary();
      this.controlsEl.classList.add('nc-hidden');
      this.progressAreaEl.classList.remove('nc-hidden');
      this.setQueueStatus('downloading');
      this.updateProgressUI();
      this.focusElement(this.playPauseBtn);
      this.log(`Started batch download (${mods.length} mods · ${isNMM ? 'Mod Manager' : 'Browser Direct'}).`, 'info');

      let rateState = await NC.Storage.getRateLimitState();
      const failedMods = [];
      const buckets = { ...this.emptyBuckets(), ...(options.carriedBuckets || {}) };
      let haltedMod = null;
      let haltedReason = null;
      let notAttemptedMods = [];
      let forceStop = false;
      let collectOnly = false;
      let exceptionStop = false;
      const esc = NC.DOM.escapeHtml;

      for (let index = 0; index < mods.length; index++) {
        if (this.destroyed || this.status === 'stopped') {
          this.log('Download queue stopped.', 'info');
          notAttemptedMods = mods.slice(index);
          break;
        }

        // Wait while paused before dispatching next request
        while (this.status === 'paused' && !this.destroyed) {
          await new Promise((r) => setTimeout(r, 250));
        }
        if (this.destroyed || this.status === 'stopped') {
          notAttemptedMods = mods.slice(index);
          break;
        }

        const mod = mods[index];
        const originalIndex = indexOffset + index;
        const labelTotal = fullScopeMods.length || mods.length;
        const label = `${String(originalIndex + 1).padStart(String(labelTotal).length, '0')}/${labelTotal}`;

        // Reset 5-minute window counter if idle > 5 min
        if (Date.now() - rateState.updatedAt > 5 * 60 * 1000) {
          rateState.count = 0;
          await NC.Storage.saveRateLimitState(rateState);
        }

        // Already in history
        if (
          tier !== null &&
          !startOverPending &&
          tierHistorySet?.has(mod.fileId)
        ) {
          this.log(`[${label}] Skipped (already downloaded): <a href="${esc(mod.file.url)}" target="_blank">${esc(mod.file.name)}</a>`);
          buckets.historySkipped++;
          this.completedCount++;
          this.updateProgressUI();
          continue;
        }

        // Skip-to-index jump
        if (this.skipTo) {
          if (this.skipToIndex - 1 > originalIndex) {
            this.log(`[${label}] Skipping: <a href="${esc(mod.file.url)}" target="_blank">${esc(mod.file.name)}</a>`);
            buckets.skipToSkipped++;
            this.completedCount++;
            this.updateProgressUI();
            if (this.skipToIndex - 1 === originalIndex + 1) this.skipTo = false;
            continue;
          }
          this.skipTo = false;
        }

        const latestColCfg = getCfg().collectionDownloader;
        const { url, reason, rawText } = await NC.Resolver.resolveCollectionMod(
          mod,
          isNMM,
          latestColCfg.bypassAdsCookie
        );

        // Stopped/destroyed while resolving: do not open dialogs or dispatch this mod.
        const stoppedAfterResolve = this.destroyed || this.status === 'stopped';
        if (stoppedAfterResolve && url) {
          notAttemptedMods = mods.slice(index);
          break;
        }

        if (!url) {
          const row = this.log(
            `[${label}] Failed: <a href="${esc(mod.file.url)}" target="_blank">${esc(mod.file.name)}</a> <button type="button" class="nc-log-copy" title="Copy raw response">Copy debug</button>`,
            'error'
          );
          row?.querySelector('.nc-log-copy')?.addEventListener('click', () => {
            navigator.clipboard?.writeText(rawText || '').then(() => {
              NC.Logger.toast('Raw server response copied to clipboard.', 'info');
            });
          });

          if (reason === 'not-logged-in') {
            this.log(
              'You are not logged in to Nexus Mods. <a href="https://users.nexusmods.com/auth/continue?client_id=nexus&redirect_uri=https://www.nexusmods.com/oauth/callback&response_type=code" target="_blank">Log in</a> and restart.',
              'error'
            );
            forceStop = true;
          } else if (reason === 'cloudflare') {
            this.log(
              `Rate-limited by Cloudflare. <a href="${esc(mod.file.url)}" target="_blank">Open mod page to clear verification</a>, then resume.`,
              'error'
            );
            forceStop = true;
          } else if (reason === 'suspended') {
            this.log(
              'Nexus Mods temporarily suspended requests for 10 minutes due to high request volume. Stopping queue.',
              'error'
            );
            forceStop = true;
          } else {
            failedMods.push(mod);
            buckets.failed++;
            if (stoppedAfterResolve) {
              exceptionStop = true;
            } else if (!collectOnly) {
              const failureChoice = await this.openFailureDialog(mod);
              if (failureChoice === 'continue') {
                collectOnly = true;
              } else {
                exceptionStop = true;
              }
            }
          }
        } else {
          const sizeLabel = NC.DOM.formatSizeKB(mod.file.size);
          if (isNMM) {
            this.log(
              `[${label}] Sent to Mod Manager: <a href="${esc(mod.file.url)}" target="_blank">${esc(mod.file.name)}</a> <span class="nc-log-dim">(${esc(sizeLabel)})</span>`
            );
            location.assign(url);
          } else {
            this.log(
              `[${label}] Downloading: <a href="${esc(mod.file.url)}" target="_blank">${esc(mod.file.name)}</a> <span class="nc-log-dim">(${esc(sizeLabel)})</span>`
            );
            const filename = NC.DOM.sanitizeFilename(mod.file.uri || mod.file.name);
            const dlRes = await NC.Network.downloadFile(url, filename);
            if (this.destroyed || this.status === 'stopped') {
              notAttemptedMods = mods.slice(index);
              break;
            }
            if (!dlRes?.ok) {
              const a = document.createElement('a');
              a.href = url;
              a.download = filename;
              a.click();
            }
          }

          buckets.handedOff++;
          this.completedCount++;
          this.updateProgressUI();

          if (history && tier !== null) {
            if (startOverPending) {
              history[this.gameDomain][this.collectionSlug][tier] = [];
              tierHistorySet?.clear();
              startOverPending = false;
            }
            tierHistorySet?.add(mod.fileId);
            history[this.gameDomain][this.collectionSlug][tier] = [...tierHistorySet];
            await NC.Storage.saveCollectionHistory(history);
          }

          rateState.count += 1;
          rateState.updatedAt = Date.now();
          await NC.Storage.saveRateLimitState(rateState);
        }

        if (forceStop) {
          buckets.halted++;
          haltedMod = mod;
          haltedReason = reason;
          notAttemptedMods = mods.slice(index + 1);
          NC.Logger.playErrorTone();
          this.log('Queue halted due to a critical server/auth error.', 'error');
          break;
        }

        if (exceptionStop) {
          notAttemptedMods = mods.slice(index + 1);
          this.log('Batch stopped after a failed download.', 'info');
          break;
        }

        // Cooldown & pacing before next mod
        if (index < mods.length - 1 && !this.destroyed && this.status !== 'stopped') {
          const liveCfg = getCfg().collectionDownloader;

          if (rateState.count >= liveCfg.rateLimitThreshold) {
            this.log(
              `Reached ${liveCfg.rateLimitThreshold} downloads. Cooling down for ${Math.round(liveCfg.rateLimitCooldownSec / 60)} min to avoid Nexus temporary rate-limit bans…`,
              'info'
            );
            await this.waitWithControls(liveCfg.rateLimitCooldownSec, {
              label: 'cooldown',
              messageFn: (m, s) => `Rate-limit cooldown: ${m}m ${s}s remaining…`,
            });
            rateState.count = 0;
            rateState.updatedAt = Date.now();
            await NC.Storage.saveRateLimitState(rateState);
          }

          const pauseSec =
            liveCfg.extraPauseSeconds === 0
              ? 0
              : Math.round((Number(mod.file.size) || 0) / 1024 / Math.max(0.1, liveCfg.downloadSpeedMbps)) +
                liveCfg.extraPauseSeconds;

          if (pauseSec > 0 && !this.destroyed && this.status !== 'stopped') {
            await this.waitWithControls(pauseSec, {
              label: 'pacing pause',
              messageFn: (m, s) => `Waiting ${m}m ${s}s before next download…`,
            });
          }
        }
      }

      const terminalKind = haltedMod
        ? 'halted'
        : notAttemptedMods.length
          ? 'stopped'
          : failedMods.length
            ? 'with-failures'
            : 'clean';

      let remainder = [];
      if (terminalKind === 'halted') {
        remainder = [haltedMod, ...failedMods, ...notAttemptedMods];
      } else if (terminalKind === 'stopped') {
        remainder = [...failedMods, ...notAttemptedMods];
      }

      this.lastBatch = {
        mods: [...fullScopeMods],
        tier,
        buckets: { ...buckets },
        failures: [...failedMods],
        haltedMod: haltedMod || null,
        haltedReason: haltedReason || null,
        indexOffset,
        startOverPending: !!startOverPending,
        destinationLabel: isNMM ? 'Mod Manager (Vortex / MO2)' : 'Browser Direct',
        remainder,
        retryMods: terminalKind === 'with-failures' ? [...failedMods] : [],
        terminalKind,
      };

      if (
        history &&
        tier !== null &&
        buckets.handedOff + buckets.historySkipped === fullScopeMods.length &&
        buckets.failed === 0 &&
        buckets.halted === 0 &&
        buckets.skipToSkipped === 0
      ) {
        history[this.gameDomain][this.collectionSlug][tier] = [];
        await NC.Storage.saveCollectionHistory(history);
      }

      if (failedMods.length > 0) {
        this.log(`Completed with ${failedMods.length} failed mod(s):`, 'error');
        failedMods.forEach((m) => {
          this.log(`• <a href="${esc(m.file.url)}" target="_blank">${esc(m.file.name)}</a>`, 'error');
        });
      }

      if (!this.destroyed) {
        if (terminalKind === 'halted') {
          this.announceAssertive('Batch halted.');
        } else if (terminalKind === 'stopped') {
          this.announcePolite('Batch stopped.');
        } else if (terminalKind === 'with-failures') {
          this.announcePolite('Batch finished with failures.');
        } else {
          this.announcePolite('Batch finished.');
        }
        this.setQueueStatus('finished');
        this.progressAreaEl.classList.add('nc-hidden');
        this.controlsEl.classList.remove('nc-hidden');
        this.renderFinishSummary();
        this.log(
          terminalKind === 'halted'
            ? 'Batch halted.'
            : terminalKind === 'stopped'
              ? 'Batch stopped.'
              : 'Batch download finished.',
          'info'
        );
      }
    }

    focusElement(el) {
      if (!el) return;
      try {
        el.focus({ preventScroll: true });
      } catch {
        try { el.focus(); } catch {}
      }
    }

    _setMenuOpen(menu, btn, open) {
      if (!menu) return;
      menu.classList.toggle('nc-hidden', !open);
      btn?.setAttribute('aria-expanded', String(open));
    }

    emptyBuckets() {
      return {
        handedOff: 0,
        historySkipped: 0,
        skipToSkipped: 0,
        failed: 0,
        halted: 0,
      };
    }

    bucketsCarriedForward(batch, subset) {
      const buckets = { ...this.emptyBuckets(), ...(batch?.buckets || {}) };
      if (!batch || !Array.isArray(subset)) return buckets;
      const keyOf = (m) => m?.fileId ?? m?.file?.fileId ?? null;
      const subsetKeys = new Set(subset.map(keyOf).filter((k) => k !== null));
      const inSubset = (m) => subset.includes(m) || (keyOf(m) !== null && subsetKeys.has(keyOf(m)));
      (batch.failures || []).forEach((m) => {
        if (inSubset(m)) buckets.failed = Math.max(0, buckets.failed - 1);
      });
      if (batch.haltedMod && inSubset(batch.haltedMod)) {
        buckets.halted = Math.max(0, buckets.halted - 1);
      }
      return buckets;
    }

    openReviewDialog({ scopeLabel, modCount, totalSizeLabel, destinationLabel }) {
      const esc = NC.DOM.escapeHtml;
      const backdrop = document.createElement('div');
      backdrop.className = 'nc-modal-backdrop';
      backdrop.setAttribute('data-nc-ui', 'collection-modal');
      backdrop.innerHTML = `
        <div class="nc-modal nc-modal--decision">
          <div class="nc-modal__header">
            <h3 id="ncReviewTitle">Review download</h3>
            <button type="button" class="nc-btn nc-btn--ghost nc-btn--icon" id="ncReviewCloseX" aria-label="Close review dialog">×</button>
          </div>
          <div class="nc-modal__body">
            <dl class="nc-review-list">
              <dt>Scope</dt><dd>${esc(scopeLabel)}</dd>
              <dt>Mods</dt><dd>${esc(modCount)}</dd>
              <dt>Total size</dt><dd>${esc(totalSizeLabel)}</dd>
              <dt>Destination</dt><dd>${esc(destinationLabel)}</dd>
            </dl>
          </div>
          <div class="nc-modal__footer">
            <span class="nc-hint">Downloads start only after you confirm.</span>
            <div class="nc-modal__footer-btns">
              <button type="button" class="nc-btn nc-btn--ghost" id="ncReviewCancel">Cancel</button>
              <button type="button" class="nc-btn nc-btn--primary" id="ncReviewStart">${modCount === 1 ? 'Start download of 1 mod' : `Start download of ${esc(modCount)} mods`}</button>
            </div>
          </div>
        </div>
      `;
      const $ = (s) => backdrop.querySelector(s);
      const close = this.registerModal(backdrop, null, { abortValue: 'abort', initialFocus: '#ncReviewStart' });
      $('#ncReviewCloseX').addEventListener('click', () => close());
      $('#ncReviewCancel').addEventListener('click', () => close());
      $('#ncReviewStart').addEventListener('click', () => close('start'));
      return close.promise;
    }

    openResumeDialog(resumeCount, totalCount) {
      const esc = NC.DOM.escapeHtml;
      const backdrop = document.createElement('div');
      backdrop.className = 'nc-modal-backdrop';
      backdrop.setAttribute('data-nc-ui', 'collection-modal');
      backdrop.innerHTML = `
        <div class="nc-modal nc-modal--decision">
          <div class="nc-modal__header">
            <h3 id="ncResumeTitle">Resume this tier?</h3>
            <button type="button" class="nc-btn nc-btn--ghost nc-btn--icon" id="ncResumeCloseX" aria-label="Close resume dialog">×</button>
          </div>
          <div class="nc-modal__body">
            <p class="nc-decision-text">${esc(resumeCount)} of ${esc(totalCount)} mods in this tier are already in your saved progress.</p>
            <ul class="nc-decision-options">
              <li><strong>Skip ${esc(resumeCount)} already-downloaded mods</strong> — they will not be downloaded again in this batch.</li>
              <li><strong>Start over</strong> — saved progress for this tier is cleared at the first successful hand-off, and all ${esc(totalCount)} mods are downloaded again.</li>
            </ul>
          </div>
          <div class="nc-modal__footer">
            <span class="nc-hint">Choose how to handle the already-downloaded mods.</span>
            <div class="nc-modal__footer-btns">
              <button type="button" class="nc-btn nc-btn--ghost" id="ncResumeStartOver">Start over — re-download all ${esc(totalCount)} mods</button>
              <button type="button" class="nc-btn nc-btn--primary" id="ncResumeSkip">Skip ${esc(resumeCount)} already-downloaded mods</button>
            </div>
          </div>
        </div>
      `;
      const $ = (s) => backdrop.querySelector(s);
      const close = this.registerModal(backdrop, null, { abortValue: 'abort', initialFocus: '#ncResumeSkip' });
      $('#ncResumeCloseX').addEventListener('click', () => close());
      $('#ncResumeStartOver').addEventListener('click', () => close('start-over'));
      $('#ncResumeSkip').addEventListener('click', () => close('skip'));
      return close.promise;
    }

    openFailureDialog(mod) {
      const esc = NC.DOM.escapeHtml;
      const modName = mod?.file?.mod?.name || mod?.file?.name || 'Unknown mod';
      const fileName = mod?.file?.name || modName;
      const backdrop = document.createElement('div');
      backdrop.className = 'nc-modal-backdrop';
      backdrop.setAttribute('data-nc-ui', 'collection-modal');
      backdrop.innerHTML = `
        <div class="nc-modal nc-modal--decision">
          <div class="nc-modal__header">
            <h3 id="ncFailTitle">A mod failed to download</h3>
            <button type="button" class="nc-btn nc-btn--ghost nc-btn--icon" id="ncFailCloseX" aria-label="Close failure dialog">×</button>
          </div>
          <div class="nc-modal__body">
            <p class="nc-decision-text"><strong>${esc(modName)}</strong> could not be downloaded.</p>
            <p class="nc-decision-text nc-hint">File: ${esc(fileName)}</p>
            <p class="nc-decision-text">Continue collecting the rest of this batch, or stop the batch here. If you continue, later failures in this batch are collected and named in the finish summary instead of opening this dialog again.</p>
          </div>
          <div class="nc-modal__footer">
            <span class="nc-hint">The failed mod stays in the failed list either way.</span>
            <div class="nc-modal__footer-btns">
              <button type="button" class="nc-btn nc-btn--ghost" id="ncFailStopBtn">Stop batch</button>
              <button type="button" class="nc-btn nc-btn--primary" id="ncFailContinueBtn">Continue collecting the rest</button>
            </div>
          </div>
        </div>
      `;
      const $ = (s) => backdrop.querySelector(s);
      const close = this.registerModal(backdrop, null, { abortValue: 'abort', initialFocus: '#ncFailContinueBtn' });
      $('#ncFailCloseX').addEventListener('click', () => close());
      $('#ncFailStopBtn').addEventListener('click', () => close('stop'));
      $('#ncFailContinueBtn').addEventListener('click', () => close('continue'));
      return close.promise;
    }

    openClearHistoryDialog() {
      const backdrop = document.createElement('div');
      backdrop.className = 'nc-modal-backdrop';
      backdrop.setAttribute('data-nc-ui', 'collection-modal');
      backdrop.innerHTML = `
        <div class="nc-modal nc-modal--decision">
          <div class="nc-modal__header">
            <h3 id="ncClearTitle">Clear saved progress?</h3>
            <button type="button" class="nc-btn nc-btn--ghost nc-btn--icon" id="ncClearCloseX" aria-label="Close clear saved progress dialog">×</button>
          </div>
          <div class="nc-modal__body">
            <p class="nc-decision-text">This forgets your saved downloaded history for this collection. Mods you already downloaded may be downloaded again the next time you start a tier. This cannot be undone.</p>
          </div>
          <div class="nc-modal__footer">
            <span class="nc-hint">Saved progress for this collection only.</span>
            <div class="nc-modal__footer-btns">
              <button type="button" class="nc-btn nc-btn--ghost" id="ncClearKeepBtn">Keep saved progress</button>
              <button type="button" class="nc-btn nc-btn--danger" id="ncClearConfirmBtn">Clear saved progress</button>
            </div>
          </div>
        </div>
      `;
      const $ = (s) => backdrop.querySelector(s);
      const close = this.registerModal(backdrop, null, { abortValue: 'keep', destructive: true, initialFocus: '#ncClearKeepBtn' });
      $('#ncClearCloseX').addEventListener('click', () => close());
      $('#ncClearKeepBtn').addEventListener('click', () => close('keep'));
      $('#ncClearConfirmBtn').addEventListener('click', () => close('clear'));
      return close.promise;
    }

    clearFinishSummary() {
      if (!this.summaryEl) return;
      this.summaryEl.innerHTML = '';
      this.summaryEl.classList.add('nc-hidden');
    }

    dismissFinishSummary() {
      this.clearFinishSummary();
      this.setQueueStatus('idle');
      this.focusElement(this.root?.querySelector('#ncDownloadAllBtn'));
    }

    continueFromSummary(subset, sourceName) {
      const batch = this.lastBatch;
      if (!subset?.length) return;
      this.downloadQueue([...subset], batch.tier, {
        source: sourceName,
        carriedBuckets: this.bucketsCarriedForward(batch, subset),
        fullScopeMods: [...batch.mods],
        indexOffset: batch.indexOffset || 0,
        startOverPending: !!batch.startOverPending,
      });
    }

    retryFailedFromSummary() {
      this.continueFromSummary(this.lastBatch?.retryMods, 'retry-failed');
    }

    resumeRemainingFromSummary() {
      this.continueFromSummary(this.lastBatch?.remainder, 'resume-remaining');
    }

    renderFinishSummary() {
      const batch = this.lastBatch;
      if (!batch || !this.summaryEl) return;
      const esc = NC.DOM.escapeHtml;
      const destinationLabel =
        batch.destinationLabel ||
        (getCfg().collectionDownloader.downloadMethod === 'vortex'
          ? 'Mod Manager (Vortex / MO2)'
          : 'Browser Direct');
      const buckets = batch.buckets || {};
      const titles = {
        clean: 'Batch finished',
        'with-failures': 'Batch finished with failures',
        stopped: 'Batch stopped',
        halted: 'Batch halted',
      };
      const lines = [];
      lines.push(`<li>Handed off to ${esc(destinationLabel)}: <strong>${esc(buckets.handedOff || 0)}</strong></li>`);
      lines.push(`<li>Skipped (already downloaded): <strong>${esc(buckets.historySkipped || 0)}</strong></li>`);
      lines.push(`<li>Skipped (Skip To): <strong>${esc(buckets.skipToSkipped || 0)}</strong></li>`);
      if (batch.failures?.length) {
        const names = batch.failures
          .map((m) => `<li>${esc(m?.file?.mod?.name || m?.file?.name || 'Unknown mod')}</li>`)
          .join('');
        lines.push(`<li>Failed: <strong>${esc(batch.failures.length)}</strong><ul class="nc-col-summary__names">${names}</ul></li>`);
      } else {
        lines.push(`<li>Failed: <strong>0</strong></li>`);
      }
      if (batch.haltedMod) {
        const haltedName = esc(batch.haltedMod?.file?.mod?.name || batch.haltedMod?.file?.name || 'Unknown mod');
        const haltCauses = {
          'not-logged-in': 'you are not logged in to Nexus Mods. Log in, then resume remaining.',
          suspended: 'Nexus Mods temporarily suspended requests. Wait for the suspension to clear, then resume remaining.',
          cloudflare: 'Nexus Mods rate-limited the download (Cloudflare check). Open the mod page to clear verification, then resume remaining.',
        };
        const cause =
          haltCauses[batch.haltedReason] ||
          (batch.haltedReason ? `Reason: ${esc(batch.haltedReason)}. Resume remaining to try this mod again.` : 'Resume remaining to try this mod again.');
        lines.push(`<li>Halted at <strong>${haltedName}</strong>: ${cause}</li>`);
      }
      const remainingCount =
        batch.terminalKind === 'with-failures' ? batch.retryMods?.length || 0 : batch.remainder?.length || 0;
      if (remainingCount > 0) {
        lines.push(
          `<li>Remaining: <strong>${esc(remainingCount)}</strong> ${
            batch.terminalKind === 'with-failures' ? 'failed mod(s) ready to retry.' : 'mod(s) not yet handed off.'
          }</li>`
        );
      }
      const isClean = batch.terminalKind === 'clean';
      const primaryLabel =
        batch.terminalKind === 'with-failures'
          ? `Retry failed (${esc(batch.retryMods.length)})`
          : isClean
            ? 'Dismiss'
            : `Resume remaining (${esc(batch.remainder.length)})`;
      this.summaryEl.innerHTML = `
        <div class="nc-col-summary__title">${esc(titles[batch.terminalKind] || 'Batch finished')}</div>
        <ul class="nc-col-summary__list">${lines.join('')}</ul>
        <div class="nc-col-summary__actions">
          <button type="button" class="nc-btn nc-btn--primary" id="ncSummaryActionBtn">${primaryLabel}</button>
          ${isClean ? '' : '<button type="button" class="nc-btn nc-btn--ghost" id="ncSummaryDismissBtn">Dismiss</button>'}
        </div>
      `;
      const actionBtn = this.summaryEl.querySelector('#ncSummaryActionBtn');
      const dismissBtn = this.summaryEl.querySelector('#ncSummaryDismissBtn');
      dismissBtn?.addEventListener('click', () => this.dismissFinishSummary());
      if (batch.terminalKind === 'with-failures') {
        actionBtn?.addEventListener('click', () => this.retryFailedFromSummary());
      } else if (batch.terminalKind === 'stopped' || batch.terminalKind === 'halted') {
        actionBtn?.addEventListener('click', () => this.resumeRemainingFromSummary());
      } else {
        actionBtn?.addEventListener('click', () => this.dismissFinishSummary());
      }
      this.summaryEl.classList.remove('nc-hidden');
      this.focusElement(actionBtn);
    }

    registerModal(backdrop, cleanupExtra = null, options = {}) {
      const abortValue = 'abortValue' in options ? options.abortValue : null;
      const dialogEl = backdrop.querySelector('.nc-modal') || backdrop;
      dialogEl.setAttribute('role', 'dialog');
      dialogEl.setAttribute('aria-modal', 'true');
      const heading = dialogEl.querySelector('h1, h2, h3, h4');
      if (heading) {
        if (!heading.id) heading.id = `nc-modal-title-${++modalTitleSeq}`;
        dialogEl.setAttribute('aria-labelledby', heading.id);
      }

      const menuToggleFor = (el) => {
        const menuEl = el?.closest?.('.nc-dropdown__menu');
        if (!menuEl) return null;
        const wrap = menuEl.closest('.nc-dropdown');
        return wrap?.querySelector('[aria-haspopup]') || wrap?.querySelector('button') || null;
      };
      const resolveTrigger = (candidate) => {
        const usable = (el) =>
          el &&
          el !== document.body &&
          el.isConnected &&
          !backdrop.contains(el) &&
          !el.closest('.nc-hidden');
        if (candidate && candidate.isConnected && candidate !== document.body) {
          const toggle = menuToggleFor(candidate);
          if (toggle) return toggle;
          if (usable(candidate)) return candidate;
        }
        const active = document.activeElement;
        if (active && active !== document.body && active.isConnected && !backdrop.contains(active)) {
          const toggle = menuToggleFor(active);
          if (toggle) return toggle;
          if (usable(active)) return active;
        }
        return this.root?.querySelector('#ncColMenuBtn') || null;
      };
      const capturedTrigger = resolveTrigger(options.trigger || null);

      const { promise: resultPromise, resolve: resolveResult } = Promise.withResolvers();

      const focusableSelector =
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
      const isFocusable = (el) =>
        !el.disabled && el.tabIndex >= 0 && el.getClientRects().length > 0;
      const getFocusables = () =>
        Array.from(backdrop.querySelectorAll(focusableSelector)).filter(isFocusable);

      const panelEl = this.root;
      let hadInert = false;
      const setPanelInert = (on) => {
        if (!panelEl) return;
        if (on) {
          hadInert = panelEl.hasAttribute('inert') || panelEl.inert === true;
          panelEl.inert = true;
          panelEl.setAttribute('inert', '');
        } else if (!hadInert) {
          panelEl.inert = false;
          panelEl.removeAttribute('inert');
        }
      };

      let closed = false;
      const close = (...args) => {
        if (closed) return;
        closed = true;
        const value = args.length && !(args[0] instanceof Event) ? args[0] : abortValue;
        backdrop.remove();
        document.removeEventListener('keydown', onKey);
        setPanelInert(false);
        this.openModals.delete(close);
        try {
          if (cleanupExtra) cleanupExtra();
        } finally {
          resolveResult(value);
          if (!this.destroyed) {
            let target = capturedTrigger;
            if (
              !target ||
              !target.isConnected ||
              target.closest('.nc-hidden') ||
              target.getClientRects().length === 0
            ) {
              target = this.root?.querySelector('#ncColMenuBtn') || null;
            }
            if (target && target.isConnected) {
              this.focusElement(target);
            }
          }
        }
      };
      close.promise = resultPromise;

      const onKey = (e) => {
        if (closed) return;
        if (e.key === 'Escape') {
          const openMenu = backdrop.querySelector('.nc-dropdown__menu:not(.nc-hidden)');
          if (openMenu) {
            const toggle = menuToggleFor(openMenu);
            this._setMenuOpen(openMenu, toggle, false);
            toggle?.focus();
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }
          close();
          return;
        }
        if (e.key !== 'Tab') return;
        const nodes = backdrop.querySelectorAll(focusableSelector);
        let first = null;
        let last = null;
        for (let i = 0; i < nodes.length && !first; i++) {
          if (isFocusable(nodes[i])) first = nodes[i];
        }
        for (let i = nodes.length - 1; i >= 0 && !last; i--) {
          if (isFocusable(nodes[i])) last = nodes[i];
        }
        if (!first || !last) {
          e.preventDefault();
          return;
        }
        const active = document.activeElement;
        if (!backdrop.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
          return;
        }
        if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      };
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) close();
      });
      document.addEventListener('keydown', onKey);
      this.openModals.add(close);
      document.body.appendChild(backdrop);
      setPanelInert(true);

      const focusables = getFocusables();
      let initialFocus = null;
      if (options.initialFocus) {
        const requested =
          typeof options.initialFocus === 'string'
            ? backdrop.querySelector(options.initialFocus)
            : options.initialFocus;
        if (requested && backdrop.contains(requested) && focusables.includes(requested)) {
          initialFocus = requested;
        }
      }
      if (!initialFocus && options.destructive) {
        initialFocus =
          focusables.find((el) =>
            /cancel|close|keep|abort/i.test(`${el.id} ${el.className} ${el.textContent || ''}`)
          ) || null;
      }
      if (!initialFocus) initialFocus = focusables[0] || null;
      if (initialFocus) {
        this.focusElement(initialFocus);
      } else {
        dialogEl.tabIndex = -1;
        dialogEl.focus();
      }
      return close;
    }

    openSelectModsModal(trigger = null, initialSelectedIds = null) {
      const esc = NC.DOM.escapeHtml;
      const backdrop = document.createElement('div');
      backdrop.className = 'nc-modal-backdrop';
      backdrop.setAttribute('data-nc-ui', 'collection-modal');

      backdrop.innerHTML = `
        <div class="nc-modal nc-modal--wide">
          <div class="nc-modal__header">
            <h3 id="ncSelTitle">Select Mods to Download</h3>
            <div class="nc-modal__header-right">
              <span class="nc-pill" id="ncSelectedCount">0 selected</span>
              <div class="nc-dropdown">
                <button type="button" class="nc-btn nc-btn--ghost" id="ncSelMenuBtn" aria-haspopup="true" aria-expanded="false">Actions ▾</button>
                <div class="nc-dropdown__menu nc-hidden" id="ncSelMenu">
                  <button type="button" class="nc-dropdown__item" id="ncSelAll">Select all</button>
                  <button type="button" class="nc-dropdown__item" id="ncSelNone">Deselect all</button>
                  <button type="button" class="nc-dropdown__item" id="ncSelInvert">Invert selection</button>
                  <div class="nc-dropdown__sep"></div>
                  <button type="button" class="nc-dropdown__item" id="ncSelExport">Export selection (.json)</button>
                  <button type="button" class="nc-dropdown__item" id="ncSelImport">Import selection (.json)</button>
                  <button type="button" class="nc-dropdown__item" id="ncSelMissing">Select missing (compare folder)</button>
                </div>
              </div>
              <button type="button" class="nc-btn nc-btn--ghost nc-btn--icon" id="ncSelCloseX" aria-label="Close Select Mods dialog">×</button>
            </div>
          </div>

          <div class="nc-modal__filters">
            <label class="nc-field nc-sel-search">
              <span>Search mods</span>
              <input type="search" id="ncSelSearch" class="nc-input" placeholder="Search mod or file name...">
            </label>
            <label class="nc-field">
              <span>Sort by</span>
              <select id="ncSelSort" class="nc-select">
                <option value="mod_asc">Mod Name (A → Z)</option>
                <option value="mod_desc">Mod Name (Z → A)</option>
                <option value="file_asc">File Name (A → Z)</option>
                <option value="file_desc">File Name (Z → A)</option>
                <option value="size_asc">Size (Smallest first)</option>
                <option value="size_desc">Size (Largest first)</option>
              </select>
            </label>
          </div>

          <div class="nc-table-head">
            <span class="nc-col-check"></span>
            <span class="nc-col-idx">#</span>
            <span class="nc-col-name">Mod</span>
            <span class="nc-col-file">File</span>
            <span class="nc-col-size">Size</span>
            <span class="nc-col-req">Type</span>
          </div>
          <div class="nc-table-body" id="ncSelList"></div>
          <div class="nc-sel-empty nc-hidden" id="ncSelEmpty">
            <span class="nc-empty-msg">No mods match your search.</span>
            <button type="button" class="nc-btn nc-btn--ghost" id="ncSelClearSearch">Clear search</button>
          </div>

          <div class="nc-modal__footer">
            <span class="nc-hint">Tip: Hold Shift and click, or press Shift+Space, to select a range.</span>
            <div class="nc-modal__footer-btns">
              <button type="button" class="nc-btn nc-btn--ghost" id="ncSelCancel">Cancel</button>
              <button type="button" class="nc-btn nc-btn--primary" id="ncSelStart">Download selected</button>
            </div>
          </div>
        </div>
      `;

      const $ = (s) => backdrop.querySelector(s);
      const selectedIds = new Set(initialSelectedIds || []);
      let currentView = [...this.mods.all];
      let lastClickedIdx = null;
      let pendingRange = false;

      const menuBtn = $('#ncSelMenuBtn');
      const menu = $('#ncSelMenu');
      const setSelMenuOpen = (open) => this._setMenuOpen(menu, menuBtn, open);
      const closeSelMenu = () => setSelMenuOpen(false);
      const onDocClick = (e) => {
        if (!menu.contains(e.target) && !menuBtn.contains(e.target)) {
          closeSelMenu();
        }
      };
      document.addEventListener('click', onDocClick);

      const close = this.registerModal(
        backdrop,
        () => {
          document.removeEventListener('click', onDocClick);
        },
        {
          trigger,
        }
      );

      const updateCount = () => {
        $('#ncSelectedCount').textContent = `${selectedIds.size} selected`;
      };

      const updateBulkLabels = () => {
        const filtering = $('#ncSelSearch').value.trim().length > 0;
        $('#ncSelAll').textContent = filtering ? 'Select All Shown' : 'Select All';
        $('#ncSelNone').textContent = filtering ? 'Deselect All Shown' : 'Deselect All';
        $('#ncSelInvert').textContent = filtering ? 'Invert Shown Selection' : 'Invert Selection';
      };

      const applyFilterAndSort = () => {
        const query = $('#ncSelSearch').value.trim().toLowerCase();
        const sortBy = $('#ncSelSort').value;

        let list = this.mods.all.filter((m) => {
          if (!query) return true;
          return (
            m.file.mod.name.toLowerCase().includes(query) ||
            m.file.name.toLowerCase().includes(query)
          );
        });

        const comparators = {
          mod_asc: (a, b) => a.file.mod.name.localeCompare(b.file.mod.name),
          mod_desc: (a, b) => b.file.mod.name.localeCompare(a.file.mod.name),
          file_asc: (a, b) => a.file.name.localeCompare(b.file.name),
          file_desc: (a, b) => b.file.name.localeCompare(a.file.name),
          size_asc: (a, b) => (a.file.size || 0) - (b.file.size || 0),
          size_desc: (a, b) => (b.file.size || 0) - (a.file.size || 0),
        };
        list.sort(comparators[sortBy] || comparators.mod_asc);
        currentView = list;
        lastClickedIdx = null;
        pendingRange = false;
        updateBulkLabels();
        renderRows();
      };

      const renderRows = () => {
        const listEl = $('#ncSelList');

        const activeEl = document.activeElement;
        let restoreFid = null;
        let restoreIdx = null;
        if (activeEl && listEl.contains(activeEl) && activeEl.classList.contains('nc-row-check')) {
          const activeRow = activeEl.closest('.nc-table-row');
          if (activeRow) {
            restoreFid = activeRow.dataset.fid ?? null;
            restoreIdx = Number(activeRow.dataset.index);
          }
        }

        listEl.innerHTML = '';
        const frag = document.createDocumentFragment();

        currentView.forEach((mod, idx) => {
          const fid = mod.file.fileId;
          const row = document.createElement('label');
          row.className = 'nc-table-row';
          row.dataset.index = String(idx);
          row.dataset.fid = String(fid);
          row.innerHTML = `
            <span class="nc-col-check"><input type="checkbox" class="nc-row-check" data-fid="${esc(fid)}" aria-label="Select ${esc(mod.file.mod.name)}" ${selectedIds.has(fid) ? 'checked' : ''}></span>
            <span class="nc-col-idx">#${idx + 1}</span>
            <span class="nc-col-name">${esc(mod.file.mod.name)}</span>
            <span class="nc-col-file">${esc(mod.file.name)}</span>
            <span class="nc-col-size">${esc(NC.DOM.formatSizeKB(mod.file.size))}</span>
            <span class="nc-col-req"><span class="nc-tag ${mod.optional ? 'nc-tag--muted' : 'nc-tag--solid'}">${mod.optional ? 'Optional' : 'Mandatory'}</span></span>
          `;
          frag.appendChild(row);
        });

        listEl.appendChild(frag);

        const query = $('#ncSelSearch').value.trim();
        const emptyEl = $('#ncSelEmpty');
        emptyEl.classList.toggle('nc-hidden', currentView.length > 0);
        if (!currentView.length) {
          emptyEl.querySelector('.nc-empty-msg').textContent = query
            ? 'No mods match your search.'
            : 'No mods in this collection.';
          $('#ncSelClearSearch').classList.toggle('nc-hidden', !query);
        }

        updateCount();

        if (restoreIdx !== null) {
          let targetRow =
            restoreFid !== null
              ? Array.from(listEl.children).find((r) => r.dataset.fid === String(restoreFid)) || null
              : null;
          if (!targetRow && currentView.length) {
            const clamped = Math.min(Math.max(restoreIdx, 0), currentView.length - 1);
            targetRow = listEl.children[clamped] || null;
          }
          targetRow?.querySelector('.nc-row-check')?.focus();
        }
      };

      const rowIndexOf = (el) => {
        const row = el.closest?.('.nc-table-row');
        return row ? Number(row.dataset.index) : null;
      };

      // Shift+click and Shift+Space only flag the gesture; the native checkbox
      // toggle stays the single toggle path and the change handler below
      // applies the endpoint's toggled state across the anchored range.
      $('#ncSelList').addEventListener('click', (ev) => {
        if (!ev.shiftKey || ev.detail === 0) return;
        if (lastClickedIdx === null) return;
        if (rowIndexOf(ev.target) === null) return;
        pendingRange = true;
      });

      $('#ncSelList').addEventListener('keydown', (ev) => {
        if (ev.key !== ' ' && ev.key !== 'Spacebar') return;
        if (!ev.shiftKey) return;
        if (!ev.target.classList?.contains('nc-row-check')) return;
        if (lastClickedIdx === null) return;
        pendingRange = true;
      });

      $('#ncSelList').addEventListener('change', (ev) => {
        const checkbox = ev.target;
        if (!checkbox.classList?.contains('nc-row-check')) return;
        const idx = rowIndexOf(checkbox);
        if (idx === null || !currentView[idx]) return;

        const targetState = checkbox.checked;
        if (pendingRange && lastClickedIdx !== null) {
          const start = Math.min(lastClickedIdx, idx);
          const end = Math.max(lastClickedIdx, idx);
          const rows = $('#ncSelList').children;
          for (let i = start; i <= end; i++) {
            const rangeFid = currentView[i].file.fileId;
            if (targetState) selectedIds.add(rangeFid);
            else selectedIds.delete(rangeFid);
            const rangeCheckbox = rows[i]?.querySelector('.nc-row-check');
            if (rangeCheckbox) rangeCheckbox.checked = targetState;
          }
        } else {
          const fid = currentView[idx].file.fileId;
          if (targetState) selectedIds.add(fid);
          else selectedIds.delete(fid);
        }

        pendingRange = false;
        lastClickedIdx = idx;
        updateCount();
      });

      menuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setSelMenuOpen(menu.classList.contains('nc-hidden'));
      });

      const applyBulkSelection = (mutate) => {
        const rows = $('#ncSelList').children;
        currentView.forEach((m, i) => {
          mutate(m.file.fileId);
          const checkbox = rows[i]?.querySelector('.nc-row-check');
          if (checkbox) checkbox.checked = selectedIds.has(m.file.fileId);
        });
        closeSelMenu();
        updateCount();
        menuBtn.focus();
      };

      $('#ncSelAll').addEventListener('click', () =>
        applyBulkSelection((fid) => selectedIds.add(fid))
      );

      $('#ncSelNone').addEventListener('click', () =>
        applyBulkSelection((fid) => selectedIds.delete(fid))
      );

      $('#ncSelInvert').addEventListener('click', () =>
        applyBulkSelection((fid) => {
          if (selectedIds.has(fid)) selectedIds.delete(fid);
          else selectedIds.add(fid);
        })
      );

      $('#ncSelExport').addEventListener('click', () => {
        closeSelMenu();
        menuBtn.focus();
        const chosen = this.mods.all.filter((m) => selectedIds.has(m.file.fileId));
        if (!chosen.length) {
          NC.Logger.toast('Select at least one mod to export.', 'info');
          return;
        }
        const blob = new Blob([JSON.stringify(chosen, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `nextended_selection_${this.gameDomain}_${this.collectionSlug}_${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
      });

      $('#ncSelImport').addEventListener('click', () => {
        closeSelMenu();
        menuBtn.focus();
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.addEventListener('change', () => {
          const file = input.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const arr = JSON.parse(String(reader.result || '[]'));
              if (!Array.isArray(arr)) throw new Error('Invalid JSON');
              const validIds = new Set(this.mods.all.map((m) => m.file.fileId));
              let added = 0;
              arr.forEach((item) => {
                const id = item?.file?.fileId ?? item?.fileId;
                if (validIds.has(id)) {
                  selectedIds.add(id);
                  added++;
                }
              });
              renderRows();
              NC.Logger.toast(`Imported ${added} selected mod(s).`, 'info');
            } catch {
              NC.Logger.toast('Failed to parse selection JSON file.', 'error');
            }
          };
          reader.readAsText(file);
        });
        input.click();
      });

      // Fixed version of Select Missing (compare against local folder)
      $('#ncSelMissing').addEventListener('click', () => {
        closeSelMenu();
        menuBtn.focus();
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.addEventListener('change', () => {
          const localFiles = Array.from(input.files || []);
          const alreadyHave = new Set(
            this.mods.all
              .filter((m) => localFiles.some((f) => m.file.uri && f.name.includes(m.file.uri)))
              .map((m) => m.file.fileId)
          );
          selectedIds.clear();
          const missing = this.mods.all.filter((m) => !alreadyHave.has(m.file.fileId));
          missing.forEach((m) => selectedIds.add(m.file.fileId));
          renderRows();
          NC.Logger.toast(
            missing.length === 0
              ? 'All mods in this collection are already present in your folder.'
              : `Selected ${missing.length} missing mod(s).`,
            'info'
          );
        });
        input.click();
      });

      $('#ncSelSearch').addEventListener('input', applyFilterAndSort);
      $('#ncSelClearSearch').addEventListener('click', () => {
        const searchEl = $('#ncSelSearch');
        searchEl.value = '';
        applyFilterAndSort();
        searchEl.focus();
      });
      $('#ncSelSort').addEventListener('change', applyFilterAndSort);
      $('#ncSelCloseX').addEventListener('click', close);
      $('#ncSelCancel').addEventListener('click', close);
      $('#ncSelStart').addEventListener('click', () => {
        const chosen = this.mods.all.filter((m) => selectedIds.has(m.file.fileId));
        if (!chosen.length) {
          NC.Logger.toast('Select at least one mod first.', 'info');
          return;
        }
        close(chosen);
        this.downloadQueue(chosen, null, { source: 'select', selectedIds: new Set(selectedIds) });
      });

      applyFilterAndSort();
      return close.promise;
    }

    async openUpdateRevisionModal(trigger = null) {
      const esc = NC.DOM.escapeHtml;
      const backdrop = document.createElement('div');
      backdrop.className = 'nc-modal-backdrop';
      backdrop.setAttribute('data-nc-ui', 'collection-modal');

      backdrop.innerHTML = `
        <div class="nc-modal nc-modal--wide">
          <div class="nc-modal__header">
            <h3 id="ncUpdTitle">Update Collection — Revision Diff</h3>
            <button type="button" class="nc-btn nc-btn--ghost nc-btn--icon" id="ncUpdCloseX" aria-label="Close update collection dialog">×</button>
          </div>
          <div id="ncUpdBody" class="nc-modal__body">
            <div class="nc-col-loading"><span class="nc-spinner"></span><span>Fetching revisions…</span></div>
          </div>
          <div class="nc-modal__footer">
            <span class="nc-hint">Removed mods are listed for reference only and will not be deleted automatically.</span>
            <div class="nc-modal__footer-btns">
              <button type="button" class="nc-btn nc-btn--ghost" id="ncUpdCancel">Cancel</button>
              <button type="button" class="nc-btn nc-btn--primary nc-hidden" id="ncUpdStart">Download updated and added</button>
            </div>
          </div>
        </div>
      `;

      const $ = (s) => backdrop.querySelector(s);
      const close = this.registerModal(backdrop, null, { trigger });
      $('#ncUpdCloseX').addEventListener('click', close);
      $('#ncUpdCancel').addEventListener('click', close);

      let modsToDownload = [];
      $('#ncUpdStart').addEventListener('click', () => {
        if (!modsToDownload.length) return;
        close(modsToDownload);
        this.downloadQueue(modsToDownload, null, { source: 'revision' });
      });

      let diffSeq = 0;

      const computeDiff = async () => {
        const mySeq = ++diffSeq;
        const fromSel = $('#ncFromRev');
        const toSel = $('#ncToRev');
        const diffBox = $('#ncDiffResult');
        const startBtn = $('#ncUpdStart');
        if (!fromSel || !toSel || !diffBox || !startBtn) return;

        const fromValue = fromSel.value;
        const toValue = toSel.value;
        modsToDownload = [];
        startBtn.classList.add('nc-hidden');

        if (!fromValue || !toValue) {
          diffBox.innerHTML = '';
          return;
        }

        if (fromValue === toValue) {
          diffBox.innerHTML =
            '<p class="nc-empty-msg">Both revisions are the same. Choose a different target revision to compare.</p>';
          return;
        }

        diffBox.innerHTML =
          '<div class="nc-col-loading"><span class="nc-spinner"></span><span>Comparing revisions…</span></div>';

        let oldRev = null;
        let newRev = null;
        try {
          [oldRev, newRev] = await Promise.all([
            fetchCollectionRevisionMods(this.collectionSlug, parseInt(fromValue, 10)),
            fetchCollectionRevisionMods(this.collectionSlug, parseInt(toValue, 10)),
          ]);
        } catch {
          oldRev = null;
          newRev = null;
        }

        if (mySeq !== diffSeq || !backdrop.isConnected) return;

        if (!oldRev || !newRev) {
          diffBox.innerHTML = `
            <div class="nc-col-error-box">
              <span>Failed to fetch revision details.</span>
              <button type="button" class="nc-btn nc-btn--ghost" id="ncDiffRetryBtn">Retry</button>
            </div>
          `;
          $('#ncDiffRetryBtn')?.addEventListener('click', computeDiff);
          return;
        }

        const groupByMod = (files) =>
          files.reduce((acc, m) => {
            const key = m.file.mod.modId;
            (acc[key] = acc[key] || []).push(m);
            return acc;
          }, {});

        const oldMap = groupByMod(oldRev.modFiles);
        const newMap = groupByMod(newRev.modFiles);

        const updated = [];
        const added = [];
        const removed = [];

        for (const [modId, newFiles] of Object.entries(newMap)) {
          const oldFiles = oldMap[modId] || [];
          newFiles.forEach((nf) => {
            const match = oldFiles.find(
              (of) => of.fileId === nf.fileId || of.file.name === nf.file.name
            );
            if (!match) added.push(nf);
            else if (match.file.version !== nf.file.version) updated.push(nf);
          });
          oldFiles.forEach((of) => {
            const stillPresent = newFiles.some(
              (nf) => nf.fileId === of.fileId || nf.file.name === of.file.name
            );
            if (!stillPresent) removed.push(of);
          });
        }

        // Also capture mods completely removed from newMap
        for (const [modId, oldFiles] of Object.entries(oldMap)) {
          if (!newMap[modId]) removed.push(...oldFiles);
        }

        modsToDownload = [...added, ...updated];

        if (!updated.length && !added.length && !removed.length) {
          diffBox.innerHTML = `<p class="nc-empty-msg">No differences between Rev ${esc(fromValue)} and Rev ${esc(toValue)}.</p>`;
          return;
        }

        const renderCol = (title, cls, items) => `
          <div class="nc-diff-col">
            <h4 class="${cls}">${title} <span>(${items.length})</span></h4>
            <div class="nc-diff-list">
              ${
                items.length
                  ? items
                      .map(
                        (m) =>
                          `<div class="nc-diff-item">${esc(m.file.mod.name)} <span class="nc-log-dim">${esc(m.file.version || '')}</span></div>`
                      )
                      .join('')
                  : '<div class="nc-diff-empty">None</div>'
              }
            </div>
          </div>
        `;

        diffBox.innerHTML = `
          <div class="nc-diff-grid">
            ${renderCol('Updated', 'nc-diff-title--upd', updated)}
            ${renderCol('Added', 'nc-diff-title--add', added)}
            ${renderCol('Removed', 'nc-diff-title--rem', removed)}
          </div>
        `;

        if (modsToDownload.length > 0) {
          startBtn.textContent = `Download ${modsToDownload.length} Updated & Added`;
          startBtn.classList.remove('nc-hidden');
        }
      };

      const loadRevisions = async () => {
        $('#ncUpdBody').innerHTML =
          '<div class="nc-col-loading"><span class="nc-spinner"></span><span>Fetching revisions…</span></div>';

        let revisions = null;
        try {
          revisions = await fetchCollectionRevisionsList(this.gameDomain, this.collectionSlug);
        } catch {
          revisions = null;
        }
        if (!backdrop.isConnected) return;

        if (!revisions || !revisions.length) {
          $('#ncUpdBody').innerHTML = `
            <div class="nc-col-error-box">
              <span>Could not load revisions for this collection.</span>
              <button type="button" class="nc-btn nc-btn--ghost" id="ncUpdRetryBtn">Retry</button>
            </div>
          `;
          $('#ncUpdRetryBtn')?.addEventListener('click', () => loadRevisions());
          return;
        }

        const optionsHtml = [
          '<option value="">Select a revision…</option>',
          ...revisions.map((r) => {
            const mb = (Number(r.totalSize || 0) / (1024 * 1024)).toFixed(1);
            const date = new Date(r.createdAt).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            });
            return `<option value="${esc(r.revisionNumber)}">Rev ${esc(r.revisionNumber)} — ${esc(r.modCount)} mods · ${esc(mb)} MB · ${esc(date)}</option>`;
          }),
        ].join('');

        $('#ncUpdBody').innerHTML = `
          <div class="nc-diff-selectors">
            <label class="nc-field nc-field--stack">
              <span>Your Current Revision</span>
              <select id="ncFromRev" class="nc-select">${optionsHtml}</select>
            </label>
            <label class="nc-field nc-field--stack">
              <span>Target Revision</span>
              <select id="ncToRev" class="nc-select">${optionsHtml}</select>
            </label>
          </div>
          <div id="ncDiffResult" class="nc-diff-result"></div>
        `;

        $('#ncFromRev').addEventListener('change', computeDiff);
        $('#ncToRev').addEventListener('change', computeDiff);
      };

      loadRevisions();
      return close.promise;
    }

    destroy() {
      this.destroyed = true;
      this.status = 'stopped';
      for (const closeFn of [...this.openModals]) {
        try { closeFn(); } catch {}
      }
      this.openModals.clear();
      this.docClickHandlers.forEach((fn) => document.removeEventListener('click', fn));
      this.docClickHandlers = [];
      this.docKeyHandlers.forEach((fn) => document.removeEventListener('keydown', fn));
      this.docKeyHandlers = [];
      this.root?.remove();
    }
  }

  function unmountActiveController() {
    if (activeController) {
      activeController.destroy();
      activeController = null;
    }
    activeRouteKey = null;
  }

  function reconcileCollectionPanel() {
    if (!mounted) return;
    const route = NC.DOM.parseCollectionRoute(location.pathname);

    if (!route) {
      unmountActiveController();
      return;
    }

    const key = `${route.gameDomain}/${route.collectionSlug}/${route.revisionNumber ?? 'latest'}`;
    if (activeRouteKey === key && activeController) {
      // Re-attach if Next.js hydration detached the container
      if (!activeController.root.isConnected) {
        const container = findCollectionMountPoint();
        if (container) container.appendChild(activeController.root);
      }
      return;
    }

    const container = findCollectionMountPoint();
    if (!container) return;

    unmountActiveController();
    activeRouteKey = key;
    activeController = new CollectionController(
      route.gameDomain,
      route.collectionSlug,
      route.revisionNumber
    );
    container.appendChild(activeController.root);
    activeController.init();
  }

  NC.Modules.collectionDownloader = {
    id: 'collectionDownloader',

    mount() {
      if (mounted) return;
      mounted = true;
      reconcileCollectionPanel();
      NC.Logger.debug('CollectionDownloader', 'Mounted');
    },

    teardown() {
      if (!mounted) return;
      mounted = false;
      unmountActiveController();
      NC.Logger.debug('CollectionDownloader', 'Torn down');
    },

    onRouteChange() {
      if (!mounted) return;
      reconcileCollectionPanel();
    },

    onDomUpdate() {
      if (!mounted) return;
      reconcileCollectionPanel();
    },

    onConfigChange() {
      if (!mounted) return;
      activeController?.syncConfigToUI();
    },
  };
})(globalThis);
