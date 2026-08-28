// ==UserScript==
// @name         ChatGPT Conversation Vault - CheeseTa Integrated
// @namespace    https://chatgpt.com/
// @version      2026.08.28.1
// @description  ChatGPT local conversation vault: auto/manual save, JSON/Markdown/HTML/ZIP export, import, project snapshots, search, and continuation context.
// @author       CheeseTa
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_download
// @license      MIT
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  const APP = {
    name: 'ChatGPT Conversation Vault - CheeseTa',
    author: 'CheeseTa',
    updatedAt: '2026-08-28',
    dbName: 'ct_chatgpt_conversation_vault',
    dbVersion: 1,
    storagePrefix: 'ctVault:',
    rootId: 'ct-vault-root',
    buttonId: 'ct-vault-button',
    panelId: 'ct-vault-panel',
    pageLimit: 100,
    baseDelay: 180,
    jitter: 120,
    maxNameLength: 90,
    autoSaveDelay: 2600,
    routeCheckInterval: 1300,
    currentSaveMinInterval: 12000,
    downloadUrlRevokeDelay: 30 * 60 * 1000,
    nativeDownloadConfirmDelay: 1600,
  };

  const TXT = {
    button: '档案馆',
    title: 'ChatGPT 本地档案馆',
    subtitle: 'By CheeseTa',
    saveCurrent: '保存当前',
    exportCurrent: '导出当前',
    backupRemote: '备份官方历史',
    exportLocal: '导出本地库',
    importFiles: '导入文件',
    search: '搜索标题 / 正文 / 项目 / 账号',
    autoSave: '自动保存',
    includeProjects: '包含项目',
    includeArchived: '包含归档',
    recentRoot: '最近根对话',
    allRoot: '全部根对话',
    accountLabel: '账号标签',
    ready: '准备就绪',
    saving: '保存中',
    saved: '已保存',
    failed: '失败',
    tokenFail: '无法获取 Access Token。请刷新页面，或打开任意一个对话后再试。',
    noCurrent: '当前页面没有检测到对话 ID。',
    noRecords: '本地档案库还没有记录。',
    clearLocal: '清空',
  };

  const ICONS = {
    download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a1 1 0 0 1 1 1v8.59l2.3-2.3a1 1 0 1 1 1.4 1.42l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.42l2.3 2.3V4a1 1 0 0 1 1-1z"></path><path d="M5 17a1 1 0 0 1 1 1v1h12v-1a1 1 0 1 1 2 0v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1z"></path></svg>',
    wechat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.3 5C5.8 5 3 7.2 3 10c0 1.6.9 3 2.4 3.9l-.6 1.8 2.1-1.1c.7.2 1.5.4 2.4.4 3.5 0 6.3-2.2 6.3-5S12.8 5 9.3 5zm-2.1 3.8a.8.8 0 1 1 0-1.6.8.8 0 0 1 0 1.6zm4.1 0a.8.8 0 1 1 0-1.6.8.8 0 0 1 0 1.6z"></path><path d="M21 13.1c0-2.5-2.5-4.5-5.5-4.7.3.6.4 1.1.4 1.8 0 3.1-3 5.6-6.8 5.6h-.6c1 1.1 2.7 1.8 4.6 1.8.7 0 1.4-.1 2-.3l1.8.9-.5-1.5c1.4-.8 2.6-2.1 2.6-3.6zm-7.3-1a.7.7 0 1 1 0-1.4.7.7 0 0 1 0 1.4zm3.7 0a.7.7 0 1 1 0-1.4.7.7 0 0 1 0 1.4z"></path></svg>',
    spinner: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="none" opacity="0.25"></circle><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"></path></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2l-3.5-3.5L4 14.2 9 19l11-11-1.5-1.5z"></path></svg>',
    error: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 21h22L12 2 1 21zm12-3h-2v2h2v-2zm0-8h-2v6h2v-6z"></path></svg>',
  };

  const DEFAULT_SETTINGS = {
    autoSave: true,
    includeProjects: true,
    includeArchived: true,
    accountLabel: '默认账号',
    remoteRootMode: 'recent',
    remoteRootLimit: 20,
    compactExport: true,
    exportMarkdown: false,
    exportHtml: false,
    exportRawJson: false,
  };

  const state = {
    accessToken: null,
    capturedWorkspaceIds: new Set(),
    booted: false,
    ui: null,
    db: null,
    settings: { ...DEFAULT_SETTINGS },
    panelOpen: false,
    searchKeyword: '',
    routeTimer: null,
    observer: null,
    lastUrl: location.href,
    saveStateById: new Map(),
  };

  boot();

  async function boot() {
    installNetworkInterceptors();
    bootButton();
    await initStorage();
    await loadSettings();
    startAutoSaveWatchers();
    setTimeout(() => scheduleAutoSave('initial'), 3000);
  }

  /*************************************************************************
   * UI
   *************************************************************************/

  function bootButton() {
    if (state.booted) return;
    let attempts = 0;
    let timer = null;
    let observer = null;
    const cleanup = () => {
      if (timer) clearInterval(timer);
      if (observer) observer.disconnect();
    };
    const tryBoot = () => {
      attempts++;
      if (renderButton()) {
        state.booted = true;
        cleanup();
        return true;
      }
      if (attempts >= 160) cleanup();
      return false;
    };
    timer = setInterval(tryBoot, 400);
    if (typeof MutationObserver !== 'undefined' && document.documentElement) {
      observer = new MutationObserver(tryBoot);
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', tryBoot, { once: true });
    }
    window.addEventListener('load', tryBoot, { once: true });
    tryBoot();
  }

  function renderButton() {
    try {
      if (!document || !document.documentElement) return false;
      let host = document.getElementById(APP.rootId);
      if (!host) {
        host = document.createElement('div');
        host.id = APP.rootId;
        host.style.cssText = [
          'position:fixed!important',
          'right:22px!important',
          'bottom:22px!important',
          'z-index:2147483647!important',
          'pointer-events:auto!important',
        ].join(';');
        (document.body || document.documentElement).appendChild(host);
      }
      const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
      if (!shadow.getElementById(APP.buttonId)) {
        shadow.innerHTML = getUiMarkup();
        shadow.getElementById(APP.buttonId).addEventListener('click', togglePanel);
        shadow.addEventListener('click', handlePanelClick);
        shadow.addEventListener('input', handlePanelInput);
        shadow.addEventListener('change', handlePanelInput);
      }
      state.ui = {
        host,
        shadow,
        button: shadow.getElementById(APP.buttonId),
        icon: shadow.getElementById('ct-vault-btn-icon'),
        label: shadow.getElementById('ct-vault-btn-label'),
      };
      return true;
    } catch (error) {
      console.warn(`[${APP.name}] render failed`, error);
      return false;
    }
  }

  function getUiMarkup() {
    return `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box; }
        button, input, select { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important; }
        .sr-only { position: absolute !important; width: 1px !important; height: 1px !important; padding: 0 !important; margin: -1px !important; overflow: hidden !important; clip: rect(0,0,0,0) !important; white-space: nowrap !important; border: 0 !important; }
        .vault-btn {
          --prog: 0%;
          appearance: none !important;
          border: 1px solid rgba(255,255,255,.32) !important;
          border-radius: 16px !important;
          min-width: 122px !important;
          height: 48px !important;
          padding: 0 14px !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 8px !important;
          color: #fff !important;
          font: 760 13px/1 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
          letter-spacing: 0 !important;
          cursor: pointer !important;
          background: linear-gradient(90deg, #0f766e 0%, #0f766e var(--prog), #1d4ed8 var(--prog), #111827 100%) !important;
          box-shadow: 0 18px 42px rgba(15,23,42,.22), 0 8px 18px rgba(15,118,110,.18) !important;
          transition: transform .18s ease, filter .18s ease, box-shadow .18s ease !important;
          user-select: none !important;
        }
        .vault-btn:hover { transform: translateY(-2px) !important; filter: saturate(1.05) !important; box-shadow: 0 22px 48px rgba(15,23,42,.26), 0 10px 22px rgba(15,118,110,.22) !important; }
        .vault-btn:disabled { opacity: .9 !important; cursor: default !important; transform: none !important; }
        .vault-icon { width: 26px !important; height: 26px !important; border-radius: 8px !important; background: rgba(255,255,255,.16) !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; flex: 0 0 auto !important; }
        .vault-icon svg { width: 18px !important; height: 18px !important; fill: currentColor !important; }
        .vault-btn.is-loading .vault-icon svg { animation: ct-spin .9s linear infinite !important; }
        .vault-label { font-variant-numeric: tabular-nums !important; white-space: nowrap !important; }
        .panel { position: fixed !important; right: 22px !important; bottom: 84px !important; width: 460px !important; max-width: calc(100vw - 32px) !important; height: min(780px, calc(100vh - 112px)) !important; display: none !important; flex-direction: column !important; color: #111827 !important; background: #ffffff !important; border: 1px solid rgba(15,23,42,.10) !important; border-radius: 16px !important; box-shadow: 0 28px 72px rgba(15,23,42,.24) !important; overflow: hidden !important; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important; }
        .panel.open { display: flex !important; }
        .head { padding: 17px 17px 15px !important; color: #fff !important; background: linear-gradient(135deg, #111827 0%, #0f766e 54%, #1d4ed8 100%) !important; display: flex !important; justify-content: space-between !important; gap: 14px !important; align-items: flex-start !important; }
        .brand { display: flex !important; gap: 11px !important; min-width: 0 !important; align-items: flex-start !important; }
        .mark { width: 38px !important; height: 38px !important; border-radius: 11px !important; background: rgba(255,255,255,.15) !important; border: 1px solid rgba(255,255,255,.22) !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; flex: 0 0 auto !important; }
        .mark svg { width: 20px !important; height: 20px !important; fill: currentColor !important; }
        .head h2 { margin: 0 0 5px !important; font-size: 17px !important; line-height: 1.25 !important; font-weight: 780 !important; color: #fff !important; letter-spacing: 0 !important; }
        .head p { margin: 0 !important; color: rgba(255,255,255,.78) !important; font-size: 12px !important; line-height: 1.45 !important; }
        .subline { display: flex !important; align-items: center !important; gap: 8px !important; flex-wrap: wrap !important; color: rgba(255,255,255,.80) !important; font-size: 12px !important; line-height: 1.45 !important; }
        .wechat-mini { width: 14px !important; height: 14px !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; color: #86efac !important; }
        .wechat-mini svg { width: 14px !important; height: 14px !important; fill: currentColor !important; }
        .x { width: 30px !important; height: 30px !important; border-radius: 10px !important; border: 1px solid rgba(255,255,255,.24) !important; background: rgba(255,255,255,.12) !important; color: #fff !important; cursor: pointer !important; font-size: 18px !important; line-height: 1 !important; flex: 0 0 auto !important; }
        .body { padding: 14px !important; overflow: auto !important; flex: 1 !important; background: #f8fafc !important; }
        .surface { background: #fff !important; border: 1px solid #e5e7eb !important; border-radius: 12px !important; padding: 12px !important; margin-bottom: 10px !important; }
        .row { display: flex !important; gap: 8px !important; margin-bottom: 8px !important; align-items: center !important; }
        .row:last-child { margin-bottom: 0 !important; }
        .grid { display: grid !important; grid-template-columns: 1fr 1fr !important; gap: 8px !important; }
        .btn { border: 1px solid #d1d5db !important; background: #fff !important; color: #111827 !important; border-radius: 8px !important; min-height: 38px !important; padding: 8px 10px !important; cursor: pointer !important; font-size: 12px !important; font-weight: 740 !important; white-space: nowrap !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; gap: 7px !important; }
        .btn:hover { border-color: #94a3b8 !important; background: #f8fafc !important; }
        .btn.primary { background: #111827 !important; color: #fff !important; border-color: #111827 !important; box-shadow: 0 8px 18px rgba(15,23,42,.18) !important; }
        .btn.warn { background: #f0fdfa !important; color: #0f766e !important; border-color: #99f6e4 !important; }
        .btn.icon-btn { min-width: 38px !important; padding: 8px !important; }
        .btn svg { width: 15px !important; height: 15px !important; fill: currentColor !important; flex: 0 0 auto !important; }
        .input, .select { width: 100% !important; min-height: 38px !important; border: 1px solid #d1d5db !important; border-radius: 8px !important; background: #fff !important; color: #111827 !important; padding: 8px 10px !important; font-size: 12px !important; outline: none !important; }
        .input:focus, .select:focus { border-color: #0f766e !important; box-shadow: 0 0 0 3px rgba(15,118,110,.12) !important; }
        .toggle-strip { display: grid !important; grid-template-columns: repeat(3, 1fr) !important; gap: 6px !important; }
        .toggle-strip.export { grid-template-columns: repeat(4, 1fr) !important; margin-top: 7px !important; }
        .toggle { min-height: 34px !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; gap: 6px !important; color: #374151 !important; font-size: 12px !important; white-space: nowrap !important; border: 1px solid #e5e7eb !important; border-radius: 8px !important; background: #fff !important; padding: 0 8px !important; }
        .toggle input { accent-color: #0f766e !important; }
        .status { min-height: 20px !important; margin: 9px 0 0 !important; color: #475569 !important; font-size: 12px !important; line-height: 1.45 !important; padding: 8px 10px !important; border: 1px solid #e5e7eb !important; border-radius: 8px !important; background: #fff !important; }
        .section-title { margin: 2px 0 9px !important; color: #334155 !important; font-size: 12px !important; font-weight: 780 !important; display: flex !important; align-items: center !important; justify-content: space-between !important; }
        .section-title span { color: #64748b !important; font-weight: 650 !important; }
        .clear-btn { border: 1px solid #fecdd3 !important; border-radius: 7px !important; background: #fff1f2 !important; color: #be123c !important; padding: 4px 8px !important; cursor: pointer !important; font-size: 11px !important; font-weight: 740 !important; }
        .clear-btn:hover { background: #ffe4e6 !important; border-color: #fda4af !important; }
        .list { display: flex !important; flex-direction: column !important; gap: 8px !important; }
        .card { border: 1px solid #e5e7eb !important; border-radius: 10px !important; padding: 11px !important; background: #fff !important; box-shadow: 0 1px 2px rgba(15,23,42,.04) !important; }
        .card-title { font-size: 13px !important; font-weight: 780 !important; color: #111827 !important; line-height: 1.35 !important; margin-bottom: 5px !important; word-break: break-word !important; }
        .card-meta { font-size: 11px !important; color: #64748b !important; line-height: 1.45 !important; margin-bottom: 9px !important; }
        .actions { display: flex !important; flex-wrap: wrap !important; gap: 6px !important; }
        .mini { border: 1px solid #e5e7eb !important; border-radius: 7px !important; background: #f8fafc !important; color: #111827 !important; padding: 5px 7px !important; cursor: pointer !important; font-size: 11px !important; }
        .mini:hover { border-color: #cbd5e1 !important; background: #fff !important; }
        .file-input { display: none !important; }
        @media (max-width: 520px) {
          .panel { right: 12px !important; bottom: 76px !important; max-width: calc(100vw - 24px) !important; }
          .grid { grid-template-columns: 1fr !important; }
          .toggle-strip { grid-template-columns: 1fr !important; }
        }
        @keyframes ct-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      </style>
      <button id="${APP.buttonId}" class="vault-btn" type="button" title="${TXT.title}">
        <span id="ct-vault-btn-icon" class="vault-icon">${ICONS.download}</span>
        <span id="ct-vault-btn-label" class="vault-label">${TXT.button}</span>
      </button>
      <section id="${APP.panelId}" class="panel" aria-label="${TXT.title}">
        <div class="head">
          <div class="brand">
            <span class="mark">${ICONS.download}</span>
            <div>
              <h2>${TXT.title}</h2>
              <p class="subline"><span>${TXT.subtitle}</span><span class="wechat-mini">${ICONS.wechat}</span><span>反馈</span><span>Leyu377</span></p>
            </div>
          </div>
          <button class="x" data-action="close" type="button" title="关闭">&times;</button>
        </div>
        <div class="body">
          <div class="surface">
            <div class="grid">
              <button class="btn primary" data-action="save-current" type="button">${TXT.saveCurrent}</button>
              <button class="btn" data-action="export-current-zip" type="button">${TXT.exportCurrent}</button>
              <button class="btn warn" data-action="backup-remote" type="button">${TXT.backupRemote}</button>
              <button class="btn" data-action="export-local-zip" type="button">${TXT.exportLocal}</button>
            </div>
          </div>
          <div class="surface">
            <div class="row">
              <button class="btn" data-action="import-files" type="button">${TXT.importFiles}</button>
              <input class="input" data-setting="accountLabel" placeholder="${TXT.accountLabel}">
            </div>
            <div class="toggle-strip">
              <label class="toggle"><input data-setting="autoSave" type="checkbox"> ${TXT.autoSave}</label>
              <label class="toggle"><input data-setting="includeProjects" type="checkbox"> ${TXT.includeProjects}</label>
              <label class="toggle"><input data-setting="includeArchived" type="checkbox"> ${TXT.includeArchived}</label>
            </div>
            <div class="section-title" style="margin-top:10px!important">导出设置 <span>小体积默认开启</span></div>
            <div class="toggle-strip export">
              <label class="toggle"><input data-setting="compactExport" type="checkbox"> 小体积</label>
              <label class="toggle"><input data-setting="exportMarkdown" type="checkbox"> MD</label>
              <label class="toggle"><input data-setting="exportHtml" type="checkbox"> HTML</label>
              <label class="toggle"><input data-setting="exportRawJson" type="checkbox"> 原始JSON</label>
            </div>
          </div>
          <div class="surface">
            <div class="row">
              <select class="select" data-setting="remoteRootMode">
                <option value="recent">${TXT.recentRoot}</option>
                <option value="all">${TXT.allRoot}</option>
              </select>
              <input class="input" data-setting="remoteRootLimit" type="number" min="1" max="9999" value="20">
            </div>
            <input class="input" data-action="search" placeholder="${TXT.search}">
            <div class="status" data-role="status">${TXT.ready}</div>
          </div>
          <input class="file-input" data-action="file-input" type="file" multiple accept=".json,.md,.markdown,.html,.htm,.zip">
          <div class="surface">
            <div class="section-title">本地历史 <span>最多保留最新 100 条</span><button class="clear-btn" data-action="clear-local" type="button">${TXT.clearLocal}</button></div>
            <div class="list" data-role="history-list"></div>
          </div>
        </div>
      </section>
    `;
  }

  async function togglePanel() {
    if (!state.ui) renderButton();
    const panel = state.ui.shadow.getElementById(APP.panelId);
    state.panelOpen = !state.panelOpen;
    panel.classList.toggle('open', state.panelOpen);
    syncSettingsToUi();
    if (state.panelOpen) await renderHistoryList();
  }

  function closePanel() {
    if (!state.ui) return;
    state.panelOpen = false;
    state.ui.shadow.getElementById(APP.panelId)?.classList.remove('open');
  }

  function setStatus(text) {
    if (!state.ui) return;
    const el = state.ui.shadow.querySelector('[data-role="status"]');
    if (el) el.textContent = text;
  }

  function syncSettingsToUi() {
    if (!state.ui) return;
    const root = state.ui.shadow;
    setInput(root, '[data-setting="autoSave"]', state.settings.autoSave);
    setInput(root, '[data-setting="includeProjects"]', state.settings.includeProjects);
    setInput(root, '[data-setting="includeArchived"]', state.settings.includeArchived);
    setInput(root, '[data-setting="accountLabel"]', state.settings.accountLabel);
    setInput(root, '[data-setting="remoteRootMode"]', state.settings.remoteRootMode);
    setInput(root, '[data-setting="remoteRootLimit"]', state.settings.remoteRootLimit);
    setInput(root, '[data-setting="compactExport"]', state.settings.compactExport !== false);
    setInput(root, '[data-setting="exportMarkdown"]', Boolean(state.settings.exportMarkdown));
    setInput(root, '[data-setting="exportHtml"]', Boolean(state.settings.exportHtml));
    setInput(root, '[data-setting="exportRawJson"]', Boolean(state.settings.exportRawJson));
  }

  function setInput(root, selector, value) {
    const el = root.querySelector(selector);
    if (!el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value == null ? '' : String(value);
  }

  async function handlePanelClick(event) {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    try {
      if (action === 'close') closePanel();
      if (action === 'save-current') await saveCurrentConversation('manual');
      if (action === 'export-current-zip') await exportCurrentZip();
      if (action === 'backup-remote') await backupRemoteHistory();
      if (action === 'export-local-zip') await exportLocalVaultZip();
      if (action === 'import-files') state.ui.shadow.querySelector('[data-action="file-input"]')?.click();
      if (action === 'copy-context') await copyContinuationContext(actionEl.dataset.id);
      if (action === 'copy-full') await copyFullConversation(actionEl.dataset.id);
      if (action === 'download-json') await downloadStoredConversation(actionEl.dataset.id, 'json');
      if (action === 'download-md') await downloadStoredConversation(actionEl.dataset.id, 'md');
      if (action === 'download-html') await downloadStoredConversation(actionEl.dataset.id, 'html');
      if (action === 'delete-local') await deleteStoredConversation(actionEl.dataset.id);
      if (action === 'clear-local') await clearLocalVault();
    } catch (error) {
      console.error(`[${APP.name}] action failed`, error);
      setButtonState('error', TXT.failed, 0);
      setStatus(`操作失败：${error && error.message ? error.message : error}`);
      resetButtonSoon();
    }
  }

  const debouncedSearch = debounce(async value => {
    state.searchKeyword = value.trim();
    await renderHistoryList();
  }, 220);

  async function handlePanelInput(event) {
    const el = event.target;
    const settingName = el.dataset.setting;
    const action = el.dataset.action;
    if (settingName) {
      let value = el.type === 'checkbox' ? el.checked : el.value;
      if (settingName === 'remoteRootLimit') value = Math.max(1, parseInt(value || '20', 10) || 20);
      await saveSettings({ [settingName]: value });
    }
    if (action === 'search') debouncedSearch(el.value || '');
    if (action === 'file-input' && el.files && el.files.length) {
      await importFiles(Array.from(el.files));
      el.value = '';
    }
  }

  async function renderHistoryList() {
    if (!state.ui || !state.db) return;
    const list = state.ui.shadow.querySelector('[data-role="history-list"]');
    if (!list) return;
    const keyword = state.searchKeyword.toLowerCase();
    const items = (await dbGetAll('conversations'))
      .filter(item => {
        if (!keyword) return true;
        const text = [
          item.title,
          item.accountLabel,
          item.workspaceId,
          item.projectTitle,
          item.status,
          ...(item.tags || []),
          ...((item.messages || []).slice(0, 20).map(msg => msg.content)),
        ].join('\n').toLowerCase();
        return text.includes(keyword);
      })
      .sort((a, b) => String(b.updatedAt || b.savedAt || '').localeCompare(String(a.updatedAt || a.savedAt || '')))
      .slice(0, 100);

    if (!items.length) {
      list.innerHTML = `<div class="card"><div class="card-meta">${TXT.noRecords}</div></div>`;
      return;
    }

    list.innerHTML = items.map(item => {
      const meta = [
        item.projectTitle ? `项目：${item.projectTitle}` : '普通对话',
        item.status || 'active',
        item.accountLabel || '',
        `${item.messageCount || 0} 条消息`,
        formatTime(item.updatedAt || item.savedAt),
      ].filter(Boolean).join(' · ');
      return `
        <article class="card">
          <div class="card-title">${escapeHtml(item.title || 'Untitled Conversation')}</div>
          <div class="card-meta">${escapeHtml(meta)}</div>
          <div class="actions">
            <button class="mini" data-action="copy-context" data-id="${escapeHtml(item.id)}" type="button">复制续聊</button>
            <button class="mini" data-action="copy-full" data-id="${escapeHtml(item.id)}" type="button">复制全文</button>
            <button class="mini" data-action="download-json" data-id="${escapeHtml(item.id)}" type="button">JSON</button>
            <button class="mini" data-action="download-md" data-id="${escapeHtml(item.id)}" type="button">MD</button>
            <button class="mini" data-action="download-html" data-id="${escapeHtml(item.id)}" type="button">HTML</button>
            <button class="mini" data-action="delete-local" data-id="${escapeHtml(item.id)}" type="button">删除</button>
          </div>
        </article>
      `;
    }).join('');
  }

  function setButtonState(kind, label, progress) {
    if (!state.ui || !state.ui.button) renderButton();
    if (!state.ui || !state.ui.button) return;
    state.ui.button.classList.toggle('is-loading', kind === 'loading');
    state.ui.button.disabled = kind === 'loading';
    if (state.ui.icon) {
      state.ui.icon.innerHTML = kind === 'loading' ? ICONS.spinner : kind === 'done' ? ICONS.check : kind === 'error' ? ICONS.error : ICONS.download;
    }
    if (state.ui.label && label) state.ui.label.textContent = label;
    if (typeof progress === 'number') {
      state.ui.button.style.setProperty('--prog', `${clamp(progress, 0, 100)}%`);
    }
  }

  function resetButtonSoon() {
    setTimeout(() => setButtonState('idle', TXT.button, 0), 2200);
  }

  /*************************************************************************
   * Storage
   *************************************************************************/

  async function initStorage() {
    state.db = await openDB();
    await migrateIndexedDbToScriptStorage();
  }

  function openDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(APP.dbName, APP.dbVersion);
      request.onupgradeneeded = event => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('projects')) {
          const store = db.createObjectStore('projects', { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
          store.createIndex('workspaceId', 'workspaceId', { unique: false });
        }
        if (!db.objectStoreNames.contains('conversations')) {
          const store = db.createObjectStore('conversations', { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
          store.createIndex('projectId', 'projectId', { unique: false });
          store.createIndex('workspaceId', 'workspaceId', { unique: false });
        }
        if (!db.objectStoreNames.contains('imports')) {
          db.createObjectStore('imports', { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function txStore(storeName, mode = 'readonly') {
    return state.db.transaction(storeName, mode).objectStore(storeName);
  }

  async function dbGet(storeName, key) {
    if (hasScriptStorage()) {
      return GM_getValue(storageKey(storeName, key), null);
    }
    return new Promise((resolve, reject) => {
      const request = txStore(storeName).get(key);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  async function dbGetAll(storeName) {
    if (hasScriptStorage()) {
      const prefix = storagePrefix(storeName);
      return GM_listValues()
        .filter(key => key.startsWith(prefix))
        .map(key => GM_getValue(key, null))
        .filter(Boolean);
    }
    return new Promise((resolve, reject) => {
      const request = txStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async function dbPut(storeName, value) {
    if (hasScriptStorage()) {
      const key = value.key || value.id;
      if (!key) throw new Error(`Missing key for ${storeName}`);
      GM_setValue(storageKey(storeName, key), value);
      return value;
    }
    return new Promise((resolve, reject) => {
      const request = txStore(storeName, 'readwrite').put(value);
      request.onsuccess = () => resolve(value);
      request.onerror = () => reject(request.error);
    });
  }

  async function dbDelete(storeName, key) {
    if (hasScriptStorage()) {
      GM_deleteValue(storageKey(storeName, key));
      return;
    }
    return new Promise((resolve, reject) => {
      const request = txStore(storeName, 'readwrite').delete(key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  function hasScriptStorage() {
    return typeof GM_getValue === 'function' &&
      typeof GM_setValue === 'function' &&
      typeof GM_deleteValue === 'function' &&
      typeof GM_listValues === 'function';
  }

  function storagePrefix(storeName) {
    return `${APP.storagePrefix}${storeName}:`;
  }

  function storageKey(storeName, key) {
    return `${storagePrefix(storeName)}${String(key)}`;
  }

  async function migrateIndexedDbToScriptStorage() {
    if (!hasScriptStorage() || !state.db) return;
    const marker = `${APP.storagePrefix}migration:indexeddb:v1`;
    if (GM_getValue(marker, false)) return;
    for (const storeName of ['settings', 'projects', 'conversations', 'imports']) {
      let items = [];
      try {
        items = await new Promise((resolve, reject) => {
          const request = txStore(storeName).getAll();
          request.onsuccess = () => resolve(request.result || []);
          request.onerror = () => reject(request.error);
        });
      } catch (_) {
        items = [];
      }
      for (const item of items) {
        const key = item && (item.key || item.id);
        if (key && GM_getValue(storageKey(storeName, key), null) == null) {
          GM_setValue(storageKey(storeName, key), item);
        }
      }
    }
    GM_setValue(marker, true);
  }

  async function loadSettings() {
    const saved = await dbGet('settings', 'app');
    state.settings = { ...DEFAULT_SETTINGS, ...(saved ? saved.value : {}) };
  }

  async function saveSettings(patch) {
    state.settings = { ...state.settings, ...patch };
    await dbPut('settings', { key: 'app', value: state.settings, updatedAt: nowIso() });
  }

  async function upsertStoredConversation(conversation) {
    const existing = await dbGet('conversations', conversation.id);
    const merged = {
      ...(existing || {}),
      ...conversation,
      savedAt: nowIso(),
      messageCount: conversation.messages ? conversation.messages.length : conversation.messageCount || 0,
    };
    await dbPut('conversations', merged);
    await pruneLocalHistory(100);
    if (merged.projectId) {
      await dbPut('projects', {
        id: merged.projectId,
        workspaceId: merged.workspaceId || null,
        title: merged.projectTitle || 'Untitled Project',
        accountLabel: merged.accountLabel || state.settings.accountLabel,
        updatedAt: merged.updatedAt || nowIso(),
        savedAt: nowIso(),
        metadata: merged.projectMetadata || {},
      });
    }
    return merged;
  }

  /*************************************************************************
   * ChatGPT API
   *************************************************************************/

  function installNetworkInterceptors() {
    try {
      if (window.__ctVaultInterceptorsInstalled) return;
      window.__ctVaultInterceptorsInstalled = true;
      if (typeof window.fetch === 'function') {
        const rawFetch = window.fetch;
        window.fetch = function (resource, options) {
          try {
            if (isSameOriginResource(resource)) {
              if (resource && typeof Request !== 'undefined' && resource instanceof Request) captureHeaders(resource.headers);
              if (options && options.headers) captureHeaders(options.headers);
            }
          } catch (_) {}
          return rawFetch.apply(this, arguments);
        };
      }
      if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype) {
        const rawOpen = XMLHttpRequest.prototype.open;
        const rawSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
        XMLHttpRequest.prototype.open = function (method, url) {
          try { this.__ctVaultUrl = url; } catch (_) {}
          return rawOpen.apply(this, arguments);
        };
        XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
          try {
            if (isSameOriginResource(this.__ctVaultUrl || location.href)) {
              const lower = String(name || '').toLowerCase();
              if (lower === 'authorization') tryCaptureToken(value);
              if (lower === 'chatgpt-account-id' && value) state.capturedWorkspaceIds.add(value);
            }
          } catch (_) {}
          return rawSetRequestHeader.apply(this, arguments);
        };
      }
    } catch (error) {
      console.warn(`[${APP.name}] interceptor disabled`, error);
    }
  }

  function isSameOriginResource(res) {
    try {
      const rawUrl = typeof res === 'string' ? res : res && res.url;
      const url = new URL(rawUrl || location.href, location.href);
      return url.origin === location.origin;
    } catch (_) {
      return true;
    }
  }

  function captureHeaders(headersLike) {
    tryCaptureToken(getHeaderValue(headersLike, 'Authorization'));
    const workspaceId = getHeaderValue(headersLike, 'ChatGPT-Account-Id');
    if (workspaceId) state.capturedWorkspaceIds.add(workspaceId);
  }

  function getHeaderValue(headersLike, name) {
    if (!headersLike) return null;
    const lower = name.toLowerCase();
    try {
      if (typeof Headers !== 'undefined' && headersLike instanceof Headers) return headersLike.get(name) || headersLike.get(lower);
      if (Array.isArray(headersLike)) {
        const found = headersLike.find(item => Array.isArray(item) && String(item[0]).toLowerCase() === lower);
        return found ? found[1] : null;
      }
      if (typeof headersLike === 'object') {
        for (const [key, value] of Object.entries(headersLike)) {
          if (String(key).toLowerCase() === lower) return value;
        }
      }
      if (typeof headersLike === 'string' && lower === 'authorization') return headersLike;
    } catch (_) {}
    return null;
  }

  function tryCaptureToken(headerLike) {
    const header = typeof headerLike === 'string' ? headerLike : getHeaderValue(headerLike, 'Authorization');
    if (header && /^Bearer\s+(.+)/i.test(header)) {
      const token = header.replace(/^Bearer\s+/i, '').trim();
      if (token && token.toLowerCase() !== 'dummy') state.accessToken = token;
    }
  }

  async function ensureAccessToken() {
    if (state.accessToken) return state.accessToken;
    try {
      const res = await fetch('/api/auth/session?unstable_client=true', { credentials: 'include' });
      if (!res.ok) throw new Error(`session ${res.status}`);
      const session = await res.json();
      if (session && session.accessToken) {
        state.accessToken = session.accessToken;
        return state.accessToken;
      }
    } catch (_) {}
    throw new Error(TXT.tokenFail);
  }

  function buildHeaders(workspaceId) {
    const headers = {};
    if (state.accessToken) headers.Authorization = `Bearer ${state.accessToken}`;
    const did = getCookie('oai-did');
    if (did) headers['oai-device-id'] = did;
    if (workspaceId) headers['ChatGPT-Account-Id'] = workspaceId;
    return headers;
  }

  async function fetchWithRetry(input, init, retries = 3) {
    let attempt = 0;
    while (true) {
      try {
        const res = await fetch(input, init);
        if (res.ok) return res;
        if (attempt < retries && (res.status === 429 || res.status >= 500)) {
          await sleep(APP.baseDelay * Math.pow(2, attempt) + Math.random() * APP.jitter);
          attempt++;
          continue;
        }
        return res;
      } catch (error) {
        if (attempt < retries) {
          await sleep(APP.baseDelay * Math.pow(2, attempt) + Math.random() * APP.jitter);
          attempt++;
          continue;
        }
        throw error;
      }
    }
  }

  async function getConversation(id, workspaceId, errors) {
    const res = await fetchWithRetry(`/backend-api/conversation/${encodeURIComponent(id)}`, {
      headers: buildHeaders(workspaceId),
      credentials: 'include',
    });
    if (!res.ok) {
      pushError(errors, 'conversation:get', `${id} failed (${res.status})`);
      return null;
    }
    try {
      const data = await res.json();
      if (!data || !data.mapping) {
        pushError(errors, 'conversation:shape', `${id} missing mapping`);
        return null;
      }
      return data;
    } catch (error) {
      pushError(errors, 'conversation:parse', `${id} JSON parse failed: ${error.message}`);
      return null;
    }
  }

  async function collectConversationsMeta(workspaceId, includeProjects, includeArchived, errors) {
    const headers = buildHeaders(workspaceId);
    const metaMap = new Map();
    const upsert = meta => {
      const existing = metaMap.get(meta.id);
      if (!existing) metaMap.set(meta.id, meta);
      else if (meta.source === 'project' && existing.source !== 'project') metaMap.set(meta.id, { ...existing, ...meta });
      else if ((meta.updatedAt || 0) > (existing.updatedAt || 0)) metaMap.set(meta.id, { ...existing, updatedAt: meta.updatedAt });
    };

    for (const archived of includeArchived ? [false, true] : [false]) {
      let offset = 0;
      let hasMore = true;
      while (hasMore) {
        const url = `/backend-api/conversations?offset=${offset}&limit=${APP.pageLimit}&order=updated${archived ? '&is_archived=true' : ''}`;
        const res = await fetchWithRetry(url, { headers, credentials: 'include' });
        if (!res.ok) {
          pushError(errors, 'root:list', `${archived ? 'archived' : 'active'} conversations failed (${res.status})`);
          break;
        }
        const data = await res.json();
        const items = data.items || [];
        if (!items.length) break;
        items.forEach(item => {
          if (!item || !item.id) return;
          upsert({
            id: item.id,
            title: item.title || '',
            updatedAt: toEpoch(item.update_time || item.updated_time || item.updated_at || item.update_at || item.create_time),
            source: 'root',
            status: archived ? 'archived' : 'active',
          });
        });
        hasMore = items.length === APP.pageLimit;
        offset += items.length;
        await sleep(jitter());
      }
    }

    const projects = includeProjects ? await getProjects(workspaceId, errors) : [];
    for (const project of projects) {
      let cursor = '0';
      while (cursor) {
        const res = await fetchWithRetry(`/backend-api/gizmos/${project.id}/conversations?cursor=${encodeURIComponent(cursor)}`, {
          headers,
          credentials: 'include',
        });
        if (!res.ok) {
          pushError(errors, 'project:list', `${project.title} failed (${res.status})`);
          break;
        }
        const data = await res.json();
        const items = data.items || [];
        if (!items.length) break;
        items.forEach(item => {
          if (!item || !item.id) return;
          upsert({
            id: item.id,
            title: item.title || '',
            updatedAt: toEpoch(item.update_time || item.updated_time || item.updated_at || item.update_at || item.create_time),
            source: 'project',
            status: item.is_archived ? 'archived' : 'active',
            projectId: project.id,
            projectTitle: project.title,
            projectMetadata: project.raw || {},
          });
        });
        cursor = data.cursor;
        await sleep(jitter());
      }
    }

    const all = Array.from(metaMap.values());
    return {
      rootMeta: all.filter(item => item.source === 'root'),
      projectMeta: all.filter(item => item.source === 'project'),
      projects,
    };
  }

  async function getProjects(workspaceId, errors) {
    const res = await fetchWithRetry('/backend-api/gizmos/snorlax/sidebar', {
      headers: buildHeaders(workspaceId),
      credentials: 'include',
    });
    if (!res.ok) {
      pushError(errors, 'projects:list', `projects failed (${res.status})`);
      return [];
    }
    const data = await res.json();
    const projects = [];
    (data.items || []).forEach(item => {
      if (item && item.gizmo && item.gizmo.id) {
        projects.push({
          id: item.gizmo.id,
          title: item.gizmo.display && item.gizmo.display.name ? item.gizmo.display.name : item.gizmo.id,
          raw: item.gizmo,
        });
      }
    });
    return projects;
  }

  function detectAllWorkspaceIds() {
    const ids = new Set(state.capturedWorkspaceIds);
    try {
      const raw = document.getElementById('__NEXT_DATA__')?.textContent || '{}';
      const data = JSON.parse(raw);
      const accounts = data?.props?.pageProps?.user?.accounts;
      if (accounts) {
        Object.values(accounts).forEach(acc => {
          if (acc?.account?.id) ids.add(acc.account.id);
        });
      }
    } catch (_) {}
    return Array.from(ids);
  }

  /*************************************************************************
   * Save / backup workflows
   *************************************************************************/

  async function saveCurrentConversation(trigger) {
    await ensureAccessToken();
    const id = getCurrentConversationId();
    if (!id) throw new Error(TXT.noCurrent);
    const workspaceId = detectLikelyWorkspaceId();
    setButtonState('loading', TXT.saving, 20);
    setStatus(`正在保存当前对话：${id}`);
    const errors = [];
    const raw = await getConversation(id, workspaceId, errors);
    if (!raw) throw new Error(errors[0]?.detail || '当前对话读取失败');
    const meta = {
      id,
      source: 'current',
      status: raw.is_archived ? 'archived' : 'active',
      workspaceId,
    };
    const stored = normalizeConversationForVault(raw, meta);
    stored.saveTrigger = trigger;
    const hash = simpleHash(JSON.stringify({
      title: stored.title,
      updatedAt: stored.updatedAt,
      messages: stored.messages.map(m => [m.role, m.content, m.createdAt]),
    }));
    const previous = state.saveStateById.get(stored.id);
    if (previous && previous.hash === hash && trigger === 'auto') {
      setStatus('内容未变化，跳过自动保存');
      setButtonState('done', TXT.saved, 100);
      resetButtonSoon();
      return stored;
    }
    await upsertStoredConversation(stored);
    state.saveStateById.set(stored.id, { hash, time: Date.now() });
    setStatus(`已保存：${stored.title}`);
    setButtonState('done', TXT.saved, 100);
    resetButtonSoon();
    if (state.panelOpen) await renderHistoryList();
    return stored;
  }

  async function exportCurrentZip() {
    const stored = await saveCurrentConversation('manual-export');
    const zip = new SimpleZip();
    const options = getExportOptions();
    const exportRecord = compactConversationForExport(stored, options.includeRaw);
    if (options.compact) zip.file('vault/conversations.json', JSON.stringify([exportRecord]));
    else addConversationToZip(zip, stored, 'current', options);
    zip.file('manifest.json', JSON.stringify(buildZipManifest([stored], [], 'current', options), null, 2));
    const filename = `chatgpt_vault_current_${safeFileName(stored.title)}_${dateStamp()}.zip`;
    const blob = await zip.generateBlob({ compress: true });
    setStatus(`当前对话已打包：${formatBytes(blob.size)}，正在发起下载...`);
    await downloadFile(blob, filename);
    setStatus(`已发起当前对话下载：${filename}（${formatBytes(blob.size)}）`);
  }

  async function backupRemoteHistory() {
    await ensureAccessToken();
    const errors = [];
    const workspaceIds = detectAllWorkspaceIds();
    const workspaceId = workspaceIds.length === 1 ? workspaceIds[0] : null;
    const includeProjects = Boolean(state.settings.includeProjects);
    const includeArchived = Boolean(state.settings.includeArchived);
    setButtonState('loading', '扫描中', 5);
    setStatus('正在扫描官方历史和项目...');
    const { rootMeta, projectMeta, projects } = await collectConversationsMeta(workspaceId, includeProjects, includeArchived, errors);
    rootMeta.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    projectMeta.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const selectedRoot = state.settings.remoteRootMode === 'all' ? rootMeta : rootMeta.slice(0, Number(state.settings.remoteRootLimit || 20));
    const metaList = selectedRoot.concat(projectMeta);
    if (!metaList.length) throw new Error('未找到可备份的对话');

    const zip = new SimpleZip();
    const options = getExportOptions();
    const storedList = [];
    const compactRecords = [];
    for (let i = 0; i < metaList.length; i++) {
      const meta = metaList[i];
      setButtonState('loading', `${i + 1}/${metaList.length}`, 8 + Math.round(((i + 1) / metaList.length) * 82));
      const raw = await getConversation(meta.id, workspaceId, errors);
      if (!raw) {
        await sleep(jitter());
        continue;
      }
      const stored = normalizeConversationForVault(raw, { ...meta, workspaceId });
      await upsertStoredConversation(stored);
      storedList.push(stored);
      if (options.compact) {
        compactRecords.push(compactConversationForExport(stored, options.includeRaw));
      } else {
        const folder = stored.projectId ? `projects/${safeFileName(stored.projectTitle || stored.projectId)}` : `root/${stored.status || 'active'}`;
        addConversationToZip(zip, stored, folder, options);
      }
      await sleep(jitter());
    }
    if (options.compact) zip.file('vault/conversations.json', JSON.stringify(compactRecords));
    zip.file('manifest.json', JSON.stringify(buildZipManifest(storedList, projects, 'remote-backup', options), null, 2));
    zip.file('projects/project-index.json', JSON.stringify(projects));
    if (errors.length) zip.file('export-errors.json', JSON.stringify(errors, null, 2));
    setButtonState('loading', '打包中', 94);
    const filename = `chatgpt_vault_${workspaceId ? `workspace_${safeFileName(workspaceId)}_` : 'personal_'}${dateStamp()}_${state.settings.remoteRootMode}_${includeProjects ? 'with_projects' : 'no_projects'}.zip`;
    const blob = await zip.generateBlob({ compress: true });
    setStatus(`官方历史已打包：${storedList.length}/${metaList.length} 条，${formatBytes(blob.size)}，正在发起下载...`);
    await downloadFile(blob, filename);
    setButtonState('done', '完成', 100);
    resetButtonSoon();
    setStatus(`已发起下载：${filename}（${formatBytes(blob.size)}）。备份完成：${storedList.length}/${metaList.length} 条对话${errors.length ? '，有错误报告' : ''}`);
    if (state.panelOpen) await renderHistoryList();
  }

  async function exportLocalVaultZip() {
    const conversations = await dbGetAll('conversations');
    const projects = await dbGetAll('projects');
    if (!conversations.length) throw new Error('本地档案库为空');
    const zip = new SimpleZip();
    const options = getExportOptions();
    if (!options.compact) {
      conversations.forEach(item => {
        const folder = item.projectId ? `projects/${safeFileName(item.projectTitle || item.projectId)}` : `root/${item.status || 'active'}`;
        addConversationToZip(zip, item, folder, options);
      });
    }
    const exportConversations = conversations.map(item => compactConversationForExport(item, options.includeRaw));
    zip.file('manifest.json', JSON.stringify(buildZipManifest(conversations, projects, 'local-vault', options), null, 2));
    zip.file('vault/conversations.json', JSON.stringify(exportConversations));
    zip.file('vault/projects.json', JSON.stringify(projects));
    zip.file('index.html', buildIndexHtml(conversations, projects));
    const filename = `chatgpt_vault_local_${dateStamp()}.zip`;
    const blob = await zip.generateBlob({ compress: true });
    setStatus(`本地档案库已打包：${conversations.length} 条，${formatBytes(blob.size)}，正在发起下载...`);
    await downloadFile(blob, filename);
    setStatus(`已发起本地档案库下载：${filename}（${formatBytes(blob.size)}）`);
  }

  function addConversationToZip(zip, stored, folder, options = getExportOptions()) {
    const filenameBase = `${safeFileName(stored.title)}_${safeFileName(stored.id)}_${compactStamp(stored.createdAt || stored.savedAt)}`;
    zip.file(`${folder}/${filenameBase}.json`, JSON.stringify(compactConversationForExport(stored, options.includeRaw)));
    if (options.markdown) zip.file(`${folder}/${filenameBase}.md`, conversationToMarkdown(stored));
    if (options.html) zip.file(`${folder}/${filenameBase}.html`, conversationToHtml(stored));
  }

  function getExportOptions() {
    return {
      compact: state.settings.compactExport !== false,
      markdown: Boolean(state.settings.exportMarkdown),
      html: Boolean(state.settings.exportHtml),
      includeRaw: Boolean(state.settings.exportRawJson),
    };
  }

  function compactConversationForExport(stored, includeRaw) {
    if (includeRaw) return stored;
    const compact = { ...stored };
    delete compact.raw;
    delete compact.rawHtml;
    delete compact.projectMetadata;
    compact.files = (compact.files || []).map(file => {
      const item = { ...file };
      delete item.metadata;
      return item;
    });
    compact.metadata = { ...(compact.metadata || {}), rawOmitted: true };
    return compact;
  }

  async function downloadStoredConversation(id, format) {
    const item = await dbGet('conversations', id);
    if (!item) throw new Error('未找到本地记录');
    const base = `${safeFileName(item.title)}_${safeFileName(item.id)}_${dateStamp()}`;
    if (format === 'json') downloadTextFile(`${base}.json`, JSON.stringify(item, null, 2), 'application/json;charset=utf-8');
    if (format === 'md') downloadTextFile(`${base}.md`, conversationToMarkdown(item), 'text/markdown;charset=utf-8');
    if (format === 'html') downloadTextFile(`${base}.html`, conversationToHtml(item), 'text/html;charset=utf-8');
  }

  async function deleteStoredConversation(id) {
    if (!confirm('确定要删除这条本地档案吗？不会影响 ChatGPT 官方历史。')) return;
    await dbDelete('conversations', id);
    await cleanupOrphanProjects();
    setStatus('已删除本地记录');
    await renderHistoryList();
  }

  async function clearLocalVault() {
    if (!confirm('确定要清空本地历史吗？这只会删除浏览器本地档案，不会影响 ChatGPT 官方历史。')) return;
    const stores = ['conversations', 'projects', 'imports'];
    for (const storeName of stores) {
      const items = await dbGetAll(storeName);
      for (const item of items) {
        await dbDelete(storeName, item.id || item.key);
      }
    }
    state.saveStateById.clear();
    setStatus('本地历史已清空');
    await renderHistoryList();
  }

  async function pruneLocalHistory(maxCount) {
    const limit = Number(maxCount) || 100;
    const conversations = await dbGetAll('conversations');
    if (conversations.length <= limit) return;
    const sorted = conversations.sort((a, b) => getConversationTime(b) - getConversationTime(a));
    const stale = sorted.slice(limit);
    for (const item of stale) {
      await dbDelete('conversations', item.id);
      state.saveStateById.delete(item.id);
    }
    await cleanupOrphanProjects();
  }

  async function cleanupOrphanProjects() {
    const conversations = await dbGetAll('conversations');
    const usedProjectIds = new Set(conversations.map(item => item.projectId).filter(Boolean));
    const projects = await dbGetAll('projects');
    for (const project of projects) {
      if (!usedProjectIds.has(project.id)) await dbDelete('projects', project.id);
    }
  }

  function getConversationTime(item) {
    const raw = item && (item.updatedAt || item.savedAt || item.createdAt);
    const time = raw ? Date.parse(raw) : 0;
    return Number.isFinite(time) ? time : 0;
  }

  async function copyContinuationContext(id) {
    const item = await dbGet('conversations', id);
    if (!item) throw new Error('未找到本地记录');
    const clipped = buildContinuationMarkdown(item, 22000);
    const prompt = [
      '以下是我之前保存的一段 ChatGPT 历史对话。请先理解上下文，然后从最后的问题继续帮助我。',
      '',
      clipped,
      '',
      '请基于以上历史上下文继续回答。',
    ].join('\n');
    await navigator.clipboard.writeText(prompt);
    setStatus('已复制续聊上下文到剪贴板：优先保留最近消息');
  }

  async function copyFullConversation(id) {
    const item = await dbGet('conversations', id);
    if (!item) throw new Error('未找到本地记录');
    await navigator.clipboard.writeText(conversationToMarkdown(item));
    setStatus('已复制完整对话到剪贴板');
  }

  function buildContinuationMarkdown(item, maxChars) {
    const messages = item.messages || [];
    const header = [
      `# ${item.title || 'Untitled Conversation'}`,
      '',
      `**Conversation ID:** \`${item.id || 'Unknown'}\``,
      item.projectTitle ? `**Project:** ${item.projectTitle}` : '',
      `**Status:** ${item.status || 'unknown'}`,
      item.updatedAt ? `**Updated:** ${formatTime(item.updatedAt)}` : '',
      '',
      '---',
      '',
    ].filter(line => line !== '').join('\n');

    const full = conversationToMarkdown(item);
    if (full.length <= maxChars) return full;

    const selected = [];
    let used = header.length + 160;
    for (let i = messages.length - 1; i >= 0; i--) {
      const block = messageToMarkdownBlock(messages[i]);
      if (selected.length && used + block.length > maxChars) break;
      selected.unshift(block);
      used += block.length;
    }

    return [
      header,
      '[续聊上下文已自动精简：保留对话元信息和最近消息。需要完整内容请点击“复制全文”或导出 Markdown。]',
      '',
      selected.join('\n---\n\n'),
    ].join('\n');
  }

  function messageToMarkdownBlock(msg) {
    const role = formatRole(msg.role);
    const time = msg.createdAt ? ` (${formatTime(msg.createdAt)})` : '';
    return `## ${role}${time}\n\n${msg.content || ''}\n\n`;
  }

  /*************************************************************************
   * Import
   *************************************************************************/

  async function importFiles(files) {
    let imported = 0;
    setStatus(`正在导入 ${files.length} 个文件...`);
    for (const file of files) {
      try {
        if (/\.zip$/i.test(file.name)) imported += await importZipFile(file);
        else if (/\.json$/i.test(file.name)) imported += await importJsonText(await file.text(), file.name);
        else if (/\.md|\.markdown$/i.test(file.name)) imported += await importMarkdownText(await file.text(), file.name);
        else if (/\.html?$/i.test(file.name)) imported += await importHtmlText(await file.text(), file.name);
      } catch (error) {
        console.warn(`[${APP.name}] import failed`, file.name, error);
        await dbPut('imports', { id: uuid('import_error'), filename: file.name, status: 'failed', error: error.message, importedAt: nowIso() });
      }
    }
    setStatus(`导入完成：${imported} 条记录`);
    await renderHistoryList();
  }

  async function importZipFile(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const entries = await readStoredZip(bytes);
    let count = 0;
    const bundledJson = entries.filter(entry => /(^|\/)vault\/conversations\.json$/i.test(entry.path));
    const importableJson = entries.filter(entry =>
      /\.json$/i.test(entry.path) &&
      !/(^|\/)(manifest|project-index|export-errors|projects|conversations)\.json$/i.test(entry.path)
    );
    const importableFallback = entries.filter(entry => /\.(md|markdown|html?)$/i.test(entry.path));
    const targets = bundledJson.length ? bundledJson : (importableJson.length ? importableJson : importableFallback);
    for (const entry of targets) {
      if (/\.json$/i.test(entry.path)) {
        const text = new TextDecoder().decode(entry.bytes);
        count += await importJsonText(text, `${file.name}/${entry.path}`);
      } else if (/\.md$/i.test(entry.path)) {
        const text = new TextDecoder().decode(entry.bytes);
        count += await importMarkdownText(text, `${file.name}/${entry.path}`);
      } else if (/\.html?$/i.test(entry.path)) {
        const text = new TextDecoder().decode(entry.bytes);
        count += await importHtmlText(text, `${file.name}/${entry.path}`);
      }
    }
    await dbPut('imports', { id: uuid('import'), filename: file.name, status: 'ok', count, importedAt: nowIso() });
    return count;
  }

  async function importJsonText(text, filename) {
    const data = JSON.parse(text);
    const records = [];
    if (Array.isArray(data)) records.push(...data);
    else if (Array.isArray(data.conversations)) records.push(...data.conversations);
    else if (data.mapping || data.messages || data.schemaVersion || data.schema_version) records.push(data);
    else return 0;

    let count = 0;
    for (const record of records) {
      const stored = record.mapping
        ? normalizeConversationForVault(record, { source: 'imported_chatgpt_json', status: record.is_archived ? 'archived' : 'imported' })
        : normalizeImportedArchive(record, filename);
      await upsertStoredConversation(stored);
      count++;
    }
    await dbPut('imports', { id: uuid('import'), filename, status: 'ok', count, importedAt: nowIso() });
    return count;
  }

  async function importMarkdownText(text, filename) {
    const title = text.match(/^#\s+(.+)$/m)?.[1]?.trim() || stripExt(filename);
    const stored = {
      schemaVersion: '1.0',
      id: uuid('imported_md'),
      source: 'imported_markdown',
      title,
      accountLabel: '导入文件',
      workspaceId: null,
      projectId: null,
      projectTitle: null,
      status: 'imported',
      sourceUrl: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      savedAt: nowIso(),
      messages: [{ id: uuid('msg'), role: 'imported_markdown', content: normalizeText(text), createdAt: null, model: null, metadata: { filename } }],
      tags: ['imported', 'markdown'],
      raw: null,
      metadata: { filename },
    };
    await upsertStoredConversation(stored);
    await dbPut('imports', { id: uuid('import'), filename, status: 'ok', count: 1, importedAt: nowIso() });
    return 1;
  }

  async function importHtmlText(text, filename) {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    const title = doc.querySelector('title')?.textContent?.trim() || stripExt(filename);
    const stored = {
      schemaVersion: '1.0',
      id: uuid('imported_html'),
      source: 'imported_html',
      title,
      accountLabel: '导入文件',
      workspaceId: null,
      projectId: null,
      projectTitle: null,
      status: 'imported',
      sourceUrl: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      savedAt: nowIso(),
      messages: [{ id: uuid('msg'), role: 'imported_html', content: normalizeText(doc.body?.innerText || text), createdAt: null, model: null, metadata: { filename } }],
      tags: ['imported', 'html'],
      rawHtml: text,
      metadata: { filename },
    };
    await upsertStoredConversation(stored);
    await dbPut('imports', { id: uuid('import'), filename, status: 'ok', count: 1, importedAt: nowIso() });
    return 1;
  }

  function normalizeImportedArchive(record, filename) {
    const messages = Array.isArray(record.messages) ? record.messages.map((msg, index) => ({
      id: msg.id || uuid(`msg_${index}`),
      role: msg.role || 'unknown',
      content: normalizeText(msg.content || msg.text || ''),
      createdAt: normalizeTime(msg.createdAt || msg.created_at || msg.createTime || msg.create_time),
      model: msg.model || '',
      metadata: msg.metadata || {},
    })).filter(msg => msg.content) : [];
    return {
      schemaVersion: record.schemaVersion || record.schema_version || '1.0',
      id: record.id || record.conversationId || record.conversation_id || uuid('imported_json'),
      source: record.source || 'imported_json',
      title: record.title || 'Imported Conversation',
      accountLabel: record.accountLabel || record.account_label || '导入文件',
      workspaceId: record.workspaceId || record.workspace_id || null,
      projectId: record.projectId || record.project_id || null,
      projectTitle: record.projectTitle || record.project_name || record.projectName || null,
      status: record.status || 'imported',
      sourceUrl: record.sourceUrl || record.url || null,
      createdAt: normalizeTime(record.createdAt || record.created_at || record.createTime || record.create_time) || nowIso(),
      updatedAt: normalizeTime(record.updatedAt || record.updated_at || record.updateTime || record.update_time) || nowIso(),
      savedAt: nowIso(),
      messages,
      tags: record.tags || ['imported', 'json'],
      raw: record.raw || null,
      metadata: { ...(record.metadata || {}), filename },
    };
  }

  /*************************************************************************
   * Normalization and rendering
   *************************************************************************/

  function normalizeConversationForVault(raw, meta) {
    const parsed = parseConversation(raw);
    return {
      schemaVersion: '1.0',
      id: raw.conversation_id || meta.id || uuid('conversation'),
      source: meta.source || 'chatgpt_api',
      title: parsed.title,
      accountLabel: state.settings.accountLabel,
      workspaceId: meta.workspaceId || null,
      projectId: meta.projectId || raw.gizmo_id || null,
      projectTitle: meta.projectTitle || null,
      projectMetadata: meta.projectMetadata || null,
      status: meta.status || (raw.is_archived ? 'archived' : 'active'),
      sourceUrl: `https://chatgpt.com/c/${raw.conversation_id || meta.id || ''}`,
      createdAt: normalizeTime(raw.create_time || parsed.createTime) || nowIso(),
      updatedAt: normalizeTime(raw.update_time || parsed.updateTime || meta.updatedAt) || nowIso(),
      savedAt: nowIso(),
      model: parsed.model || raw.default_model_slug || '',
      messages: parsed.messages,
      files: collectFileManifest(raw),
      tags: [
        meta.source === 'project' || meta.projectId ? 'project' : 'root',
        meta.status || (raw.is_archived ? 'archived' : 'active'),
      ],
      raw,
      metadata: {
        exporter: APP.name,
        author: APP.author,
        updatedAt: APP.updatedAt,
        isArchived: Boolean(raw.is_archived),
        currentNode: raw.current_node || null,
      },
    };
  }

  function parseConversation(convData) {
    const messages = [];
    const mapping = convData.mapping || {};
    Object.keys(mapping).forEach(key => {
      const node = mapping[key];
      const message = node && node.message;
      if (!message || !message.content) return;
      const role = message.author && message.author.role;
      if (role !== 'user' && role !== 'assistant') return;
      const content = extractMessageContent(message.content);
      if (!content.trim()) return;
      messages.push({
        id: message.id || key,
        role,
        content: normalizeText(content),
        createdAt: normalizeTime(message.create_time),
        updatedAt: normalizeTime(message.update_time),
        model: (message.metadata && (message.metadata.model_slug || message.metadata.model_slug_override || message.metadata.default_model_slug)) || '',
        metadata: {
          status: message.status || null,
          endTurn: message.end_turn,
          parent: node.parent || null,
        },
      });
    });
    messages.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    return {
      title: convData.title || 'Untitled Conversation',
      createTime: convData.create_time,
      updateTime: convData.update_time,
      conversationId: convData.conversation_id,
      model: convData.default_model_slug || '',
      messages,
    };
  }

  function extractMessageContent(content) {
    if (!content) return '';
    if (Array.isArray(content.parts)) return content.parts.map(stringifyPart).join('\n');
    if (typeof content.text === 'string') return content.text;
    if (typeof content.content === 'string') return content.content;
    return stringifyPart(content);
  }

  function stringifyPart(part) {
    if (typeof part === 'string') return part;
    if (part == null) return '';
    if (typeof part === 'number' || typeof part === 'boolean') return String(part);
    if (typeof part === 'object') {
      if (typeof part.text === 'string') return part.text;
      if (typeof part.content === 'string') return part.content;
      if (typeof part.url === 'string') return part.url;
      try { return '```json\n' + JSON.stringify(part, null, 2) + '\n```'; } catch (_) {}
    }
    return String(part);
  }

  function collectFileManifest(raw) {
    const files = [];
    try {
      const seen = new Set();
      JSON.stringify(raw, (key, value) => {
        if (value && typeof value === 'object') {
          const name = value.name || value.filename || value.file_name;
          const id = value.file_id || value.id;
          if (name && id && /file|attachment|upload/i.test(JSON.stringify(Object.keys(value)))) {
            const marker = `${id}:${name}`;
            if (!seen.has(marker)) {
              seen.add(marker);
              files.push({
                id,
                name,
                mimeType: value.mime_type || value.mimeType || null,
                size: value.size || null,
                captureStatus: 'metadata_only',
                metadata: value,
              });
            }
          }
        }
        return value;
      });
    } catch (_) {}
    return files;
  }

  function conversationToMarkdown(item) {
    let md = `# ${item.title || 'Untitled Conversation'}\n\n`;
    md += `**Conversation ID:** \`${item.id || 'Unknown'}\`\n\n`;
    md += `**Account:** ${item.accountLabel || ''}\n\n`;
    if (item.projectTitle) md += `**Project:** ${item.projectTitle}\n\n`;
    md += `**Status:** ${item.status || 'unknown'}\n\n`;
    md += `**Exporter:** ${APP.name}\n\n`;
    if (item.model) md += `**Model:** ${item.model}\n\n`;
    if (item.createdAt) md += `**Created:** ${formatTime(item.createdAt)}\n\n`;
    if (item.updatedAt) md += `**Updated:** ${formatTime(item.updatedAt)}\n\n`;
    md += '---\n\n';
    (item.messages || []).forEach((msg, index) => {
      const role = formatRole(msg.role);
      const time = msg.createdAt ? ` (${formatTime(msg.createdAt)})` : '';
      md += `## ${role}${time}\n\n${msg.content || ''}\n\n`;
      if (index < item.messages.length - 1) md += '---\n\n';
    });
    if (item.files && item.files.length) {
      md += '\n---\n\n## Files\n\n';
      item.files.forEach(file => {
        md += `- ${file.name || file.id || 'file'} (${file.captureStatus || 'metadata_only'})\n`;
      });
    }
    return md;
  }

  function conversationToHtml(item) {
    const messages = (item.messages || []).map(msg => {
      const time = msg.createdAt ? formatTime(msg.createdAt) : '';
      return `<section class="message ${escapeHtml(msg.role)}"><header><strong>${escapeHtml(formatRole(msg.role))}</strong>${time ? `<span>${escapeHtml(time)}</span>` : ''}</header><div>${renderMessageHtml(msg.content)}</div></section>`;
    }).join('\n');
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="generator" content="${escapeHtml(APP.name)}">
<title>${escapeHtml(item.title || 'Untitled Conversation')}</title>
<style>
body{margin:0;background:#f4f6f8;color:#202123;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;line-height:1.65;padding:24px}
.wrap{max-width:940px;margin:0 auto;background:#fff;border:1px solid #e5e7eb;border-radius:14px;box-shadow:0 18px 45px rgba(15,23,42,.12);overflow:hidden}
.top{background:linear-gradient(135deg,#0f766e,#2563eb);color:#fff;padding:30px}.top h1{font-size:25px;line-height:1.3;margin:0 0 12px}.meta{font-size:13px;opacity:.92}
.content{padding:24px}.message{margin-bottom:22px;padding:20px;border-radius:10px;border:1px solid #e5e7eb}.message.user{background:#eef6ff;border-left:4px solid #2563eb}.message.assistant{background:#f8fafc;border-left:4px solid #0f766e}
header{display:flex;gap:8px;margin-bottom:12px}header span{margin-left:auto;color:#64748b;font-size:12px}pre{background:#111827;color:#f9fafb;padding:15px;border-radius:8px;overflow:auto}code{font-family:Consolas,monospace;font-size:13px}a{color:#2563eb}.foot{color:#64748b;font-size:12px;padding:0 24px 24px}
</style>
</head>
<body>
<main class="wrap">
<div class="top"><h1>${escapeHtml(item.title || 'Untitled Conversation')}</h1><div class="meta">ID: ${escapeHtml(item.id || 'Unknown')}<br>Project: ${escapeHtml(item.projectTitle || 'Root')}<br>Status: ${escapeHtml(item.status || 'unknown')}<br>Updated: ${escapeHtml(formatTime(item.updatedAt))}</div></div>
<div class="content">${messages}</div>
<div class="foot">Exported by ${escapeHtml(APP.name)}.</div>
</main>
</body>
</html>`;
  }

  function renderMessageHtml(content) {
    const blocks = [];
    const links = [];
    let text = String(content || '').replace(/```(\w+)?\n([\s\S]*?)```/g, (_, lang, code) => {
      const id = blocks.length;
      blocks.push(`<pre><code class="language-${escapeHtml(lang || 'text')}">${escapeHtml(code.trim())}</code></pre>`);
      return `@@CT_BLOCK_${id}@@`;
    });
    text = text.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, label, href) => {
      const id = links.length;
      const safe = sanitizeHref(href);
      links.push(safe ? `<a href="${escapeHtml(safe)}" target="_blank" rel="noreferrer noopener">${escapeHtml(label)}</a>` : escapeHtml(`${label} (${href})`));
      return `@@CT_LINK_${id}@@`;
    });
    let html = escapeHtml(text);
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\n/g, '<br>');
    html = html.replace(/@@CT_LINK_(\d+)@@/g, (_, id) => links[Number(id)] || '');
    html = html.replace(/@@CT_BLOCK_(\d+)@@/g, (_, id) => blocks[Number(id)] || '');
    return html;
  }

  function buildZipManifest(conversations, projects, kind, options = getExportOptions()) {
    return {
      schemaVersion: '1.0',
      kind,
      exporter: APP.name,
      author: APP.author,
      updatedAt: APP.updatedAt,
      exportedAt: nowIso(),
      settings: {
        includeProjects: state.settings.includeProjects,
        includeArchived: state.settings.includeArchived,
        accountLabel: state.settings.accountLabel,
        export: {
          compact: options.compact,
          markdown: options.markdown,
          html: options.html,
          rawJson: options.includeRaw,
          zipCompression: typeof CompressionStream === 'function',
        },
      },
      counts: {
        conversations: conversations.length,
        projects: projects.length,
      },
      projects: projects.map(project => ({
        id: project.id,
        title: project.title || project.name,
        updatedAt: project.updatedAt || null,
      })),
      conversations: conversations.map(item => ({
        id: item.id,
        title: item.title,
        projectId: item.projectId || null,
        projectTitle: item.projectTitle || null,
        status: item.status,
        updatedAt: item.updatedAt,
        messageCount: item.messageCount || (item.messages || []).length,
      })),
    };
  }

  function buildIndexHtml(conversations, projects) {
    const rows = conversations.map(item => `<tr><td>${escapeHtml(item.title)}</td><td>${escapeHtml(item.projectTitle || 'Root')}</td><td>${escapeHtml(item.status || '')}</td><td>${escapeHtml(formatTime(item.updatedAt))}</td><td>${(item.messages || []).length}</td></tr>`).join('');
    return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>ChatGPT Vault Index</title><style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:24px;color:#111827}table{border-collapse:collapse;width:100%}td,th{border:1px solid #e5e7eb;padding:8px;text-align:left}th{background:#f8fafc}</style></head><body><h1>ChatGPT Vault Index</h1><p>${conversations.length} conversations, ${projects.length} projects.</p><table><thead><tr><th>Title</th><th>Project</th><th>Status</th><th>Updated</th><th>Messages</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
  }

  /*************************************************************************
   * Auto save
   *************************************************************************/

  const scheduleAutoSave = debounce(async trigger => {
    if (!state.settings.autoSave) return;
    const id = getCurrentConversationId();
    if (!id) return;
    const previous = state.saveStateById.get(id);
    if (previous && Date.now() - previous.time < APP.currentSaveMinInterval) return;
    try {
      await saveCurrentConversation(trigger || 'auto');
    } catch (error) {
      console.warn(`[${APP.name}] auto save failed`, error);
      setStatus(`自动保存失败：${error.message}`);
    }
  }, APP.autoSaveDelay);

  function startAutoSaveWatchers() {
    const start = () => {
      if (!document.body) return setTimeout(start, 400);
      if (state.observer) state.observer.disconnect();
      state.observer = new MutationObserver(() => scheduleAutoSave('dom'));
      state.observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      if (state.routeTimer) clearInterval(state.routeTimer);
      state.routeTimer = setInterval(() => {
        if (state.lastUrl !== location.href) {
          state.lastUrl = location.href;
          setTimeout(() => scheduleAutoSave('route'), 1200);
        }
      }, APP.routeCheckInterval);
      window.addEventListener('beforeunload', () => scheduleAutoSave('beforeunload'));
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') scheduleAutoSave('hidden');
      });
    };
    start();
  }

  /*************************************************************************
   * ZIP write/read
   *************************************************************************/

  class SimpleZip {
    constructor() {
      this.files = [];
      this.encoder = new TextEncoder();
    }
    file(path, content) {
      const cleanPath = String(path || 'file.txt').replace(/^\/+/, '').replace(/\\/g, '/');
      const bytes = content instanceof Uint8Array ? content : this.encoder.encode(String(content == null ? '' : content));
      this.files.push({ path: cleanPath, bytes, crc: crc32(bytes) });
    }
    async generateBlob(options = {}) {
      const parts = [];
      const central = [];
      let offset = 0;
      const { time, date } = dosDateTime(new Date());
      const compress = options.compress !== false && typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
      for (const file of this.files) {
        const name = this.encoder.encode(file.path);
        let payload = file.bytes;
        let method = 0;
        if (compress && file.bytes.length > 512) {
          try {
            payload = await deflateRaw(file.bytes);
            method = 8;
          } catch (error) {
            console.warn(`[${APP.name}] ZIP compression fallback`, file.path, error);
            payload = file.bytes;
            method = 0;
          }
        }
        const local = new Uint8Array(30 + name.length);
        const view = new DataView(local.buffer);
        writeU32(view, 0, 0x04034b50);
        writeU16(view, 4, 20);
        writeU16(view, 6, 0x0800);
        writeU16(view, 8, method);
        writeU16(view, 10, time);
        writeU16(view, 12, date);
        writeU32(view, 14, file.crc);
        writeU32(view, 18, payload.length);
        writeU32(view, 22, file.bytes.length);
        writeU16(view, 26, name.length);
        writeU16(view, 28, 0);
        local.set(name, 30);
        parts.push(local, payload);
        const cd = new Uint8Array(46 + name.length);
        const cdv = new DataView(cd.buffer);
        writeU32(cdv, 0, 0x02014b50);
        writeU16(cdv, 4, 20);
        writeU16(cdv, 6, 20);
        writeU16(cdv, 8, 0x0800);
        writeU16(cdv, 10, method);
        writeU16(cdv, 12, time);
        writeU16(cdv, 14, date);
        writeU32(cdv, 16, file.crc);
        writeU32(cdv, 20, payload.length);
        writeU32(cdv, 24, file.bytes.length);
        writeU16(cdv, 28, name.length);
        writeU16(cdv, 30, 0);
        writeU16(cdv, 32, 0);
        writeU16(cdv, 34, 0);
        writeU16(cdv, 36, 0);
        writeU32(cdv, 38, 0);
        writeU32(cdv, 42, offset);
        cd.set(name, 46);
        central.push(cd);
        offset += local.length + payload.length;
      }
      const centralOffset = offset;
      let centralSize = 0;
      central.forEach(item => {
        centralSize += item.length;
        parts.push(item);
      });
      const end = new Uint8Array(22);
      const ev = new DataView(end.buffer);
      writeU32(ev, 0, 0x06054b50);
      writeU16(ev, 4, 0);
      writeU16(ev, 6, 0);
      writeU16(ev, 8, this.files.length);
      writeU16(ev, 10, this.files.length);
      writeU32(ev, 12, centralSize);
      writeU32(ev, 16, centralOffset);
      writeU16(ev, 20, 0);
      parts.push(end);
      return new Blob(parts, { type: 'application/zip' });
    }
  }

  async function readStoredZip(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error('无法识别 ZIP 目录');
    const count = view.getUint16(eocd + 10, true);
    const centralOffset = view.getUint32(eocd + 16, true);
    const decoder = new TextDecoder();
    const entries = [];
    let offset = centralOffset;
    for (let i = 0; i < count; i++) {
      if (view.getUint32(offset, true) !== 0x02014b50) throw new Error('ZIP central directory 损坏');
      const method = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const nameLen = view.getUint16(offset + 28, true);
      const extraLen = view.getUint16(offset + 30, true);
      const commentLen = view.getUint16(offset + 32, true);
      const localOffset = view.getUint32(offset + 42, true);
      const path = decoder.decode(bytes.slice(offset + 46, offset + 46 + nameLen));
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const payload = bytes.slice(dataStart, dataStart + compressedSize);
      if (method === 0) entries.push({ path, bytes: payload });
      else if (method === 8) entries.push({ path, bytes: await inflateRaw(payload) });
      offset += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  async function deflateRaw(bytes) {
    return streamBytes(bytes, new CompressionStream('deflate-raw'));
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream !== 'function') throw new Error('当前浏览器不支持解压压缩 ZIP');
    return streamBytes(bytes, new DecompressionStream('deflate-raw'));
  }

  async function streamBytes(bytes, stream) {
    const response = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await response.arrayBuffer());
  }

  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function writeU16(view, offset, value) { view.setUint16(offset, value & 0xffff, true); }
  function writeU32(view, offset, value) { view.setUint32(offset, value >>> 0, true); }
  function dosDateTime(date) {
    const year = Math.max(1980, date.getFullYear());
    return {
      time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
      date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
    };
  }

  /*************************************************************************
   * Small utilities
   *************************************************************************/

  function getCurrentConversationId() {
    const match = location.pathname.match(/\/c\/([a-f0-9-]{10,}|[^/?#]+)/i);
    return match ? decodeURIComponent(match[1]) : null;
  }

  function detectLikelyWorkspaceId() {
    const ids = detectAllWorkspaceIds();
    return ids.length === 1 ? ids[0] : null;
  }

  function getCookie(name) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`));
    return match ? decodeURIComponent(match[1]) : null;
  }

  function pushError(errors, stage, detail) {
    errors.push({ stage, detail, time: nowIso() });
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function jitter() {
    return APP.baseDelay + Math.random() * APP.jitter;
  }

  function uuid(prefix = 'id') {
    if (crypto && crypto.randomUUID) return `${prefix}_${crypto.randomUUID()}`;
    return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function normalizeText(text) {
    return String(text || '')
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function safeFileName(name) {
    return String(name || 'Untitled')
      .replace(/[\/\\?%*:|"<>]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, APP.maxNameLength) || 'Untitled';
  }

  function stripExt(filename) {
    return String(filename || 'Imported').replace(/\.[^.]+$/i, '');
  }

  function formatRole(role) {
    if (role === 'user') return 'User';
    if (role === 'assistant') return 'Assistant';
    return role || 'Message';
  }

  function normalizeTime(value) {
    if (!value) return null;
    if (typeof value === 'string' && /^\d{4}-/.test(value)) return value;
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    return new Date(n > 100000000000 ? n : n * 1000).toISOString();
  }

  function toEpoch(value) {
    if (!value) return 0;
    if (typeof value === 'string' && /^\d{4}-/.test(value)) return Math.floor(new Date(value).getTime() / 1000);
    return Number(value) || 0;
  }

  function formatTime(value) {
    if (!value) return '';
    try { return new Date(value).toLocaleString(); } catch (_) { return String(value); }
  }

  function dateStamp() {
    const d = new Date();
    return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
  }

  function compactStamp(value) {
    const d = value ? new Date(value) : new Date();
    if (Number.isNaN(d.getTime())) return dateStamp();
    return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function debounce(fn, delay) {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  }

  function simpleHash(input) {
    const str = String(input || '');
    let hash = 2166136261;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
    }
    return (hash >>> 0).toString(16);
  }

  function sanitizeHref(href) {
    try {
      const url = new URL(String(href || '').trim(), location.href);
      return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null;
    } catch (_) {
      return null;
    }
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function downloadTextFile(filename, content, mime) {
    return downloadFile(new Blob([content], { type: mime || 'text/plain;charset=utf-8' }), filename);
  }

  async function downloadFile(blob, filename) {
    const url = URL.createObjectURL(blob);
    let scheduledCleanup = false;
    try {
      if (typeof GM_download === 'function') {
        try {
          await downloadWithTampermonkey(url, filename);
          scheduledCleanup = true;
          scheduleObjectUrlCleanup(url);
          return;
        } catch (error) {
          console.warn(`[${APP.name}] GM_download failed, falling back to anchor download`, error);
        }
      }
      await downloadWithAnchor(url, filename);
      scheduledCleanup = true;
      scheduleObjectUrlCleanup(url);
    } catch (error) {
      if (!scheduledCleanup) URL.revokeObjectURL(url);
      throw error;
    }
  }

  function downloadWithTampermonkey(url, filename) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const settle = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(value);
      };
      const timer = setTimeout(() => settle(resolve), APP.nativeDownloadConfirmDelay);
      try {
        GM_download({
          url,
          name: filename,
          saveAs: false,
          onload: () => settle(resolve),
          ontimeout: details => settle(reject, new Error(`下载超时：${formatDownloadError(details)}`)),
          onerror: details => settle(reject, new Error(`下载失败：${formatDownloadError(details)}`)),
        });
      } catch (error) {
        settle(reject, error);
      }
    });
  }

  function downloadWithAnchor(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    return new Promise(resolve => {
      setTimeout(() => {
        a.click();
        setTimeout(() => {
          a.remove();
          resolve();
        }, APP.nativeDownloadConfirmDelay);
      }, 0);
    });
  }

  function scheduleObjectUrlCleanup(url) {
    setTimeout(() => URL.revokeObjectURL(url), APP.downloadUrlRevokeDelay);
  }

  function formatDownloadError(details) {
    if (!details) return 'unknown';
    if (typeof details === 'string') return details;
    return details.error || details.details || details.message || JSON.stringify(details);
  }

  function formatBytes(bytes) {
    const size = Number(bytes) || 0;
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
    return `${(size / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }
})();
