/**
 * The Midely Unbalanced Group - App
 * Handles: theme, shared data (bucket list + todos), localStorage, and GitHub sync.
 */
(() => {
  'use strict';

  // ---------------------------
  // Constants & Storage Keys
  // ---------------------------
  const STORAGE = {
    theme: 'tmug_theme',
    data: 'tmug_data',
    settings: 'tmug_settings',
    sha: 'tmug_data_sha'
  };

  const DEFAULT_DATA = {
    bucketList: [
      { id: 'b1', text: 'Plan an epic group trip', done: false },
      { id: 'b2', text: 'Try a ridiculously spicy food challenge', done: false },
      { id: 'b3', text: 'Make a group time capsule', done: false }
    ],
    todos: [
      { id: 't1', text: 'Pick the next hangout date', done: false },
      { id: 't2', text: 'Add more ideas to the bucket list', done: false }
    ]
  };

  // ---------------------------
  // Utilities
  // ---------------------------
  const $ = (id) => document.getElementById(id);
  const q = (sel, ctx = document) => ctx.querySelector(sel);
  const qa = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  function uid(prefix = 'id') {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clampHex(hex) {
    if (typeof hex !== 'string') return '#7c6cff';
    const clean = hex.trim();
    return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean.toLowerCase() : '#7c6cff';
  }

  function hexToRgb(hex) {
    const h = clampHex(hex).slice(1);
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16)
    };
  }

  function darkenHex(hex, amount = 0.18) {
    const { r, g, b } = hexToRgb(hex);
    const d = (c) => Math.max(0, Math.min(255, Math.round(c * (1 - amount))));
    const to = (c) => d(c).toString(16).padStart(2, '0');
    return '#' + to(r) + to(g) + to(b);
  }

  function showToast(message) {
    const el = $('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function normalizeData(data) {
    const safe = (data && typeof data === 'object') ? data : {};
    const normList = (list) => Array.isArray(list)
      ? list
          .filter(it => it && typeof it === 'object' && typeof it.text === 'string' && it.text.trim())
          .map(it => ({
            id: typeof it.id === 'string' ? it.id : uid('i'),
            text: String(it.text).slice(0, 200),
            done: Boolean(it.done)
          }))
      : [];
    const out = {
      bucketList: normList(safe.bucketList),
      todos: normList(safe.todos)
    };
    if (typeof safe.theme === 'string' && /^#[0-9a-fA-F]{6}$/.test(safe.theme.trim())) {
      out.theme = safe.theme.trim().toLowerCase();
    }
    return out;
  }

  // ---------------------------
  // Settings (GitHub sync config)
  // ---------------------------
  function getSettings() {
    const s = loadJSON(STORAGE.settings, {});
    return {
      owner: typeof s.owner === 'string' ? s.owner.trim() : '',
      repo: typeof s.repo === 'string' ? s.repo.trim() : '',
      branch: typeof s.branch === 'string' && s.branch.trim() ? s.branch.trim() : 'main',
      token: typeof s.token === 'string' ? s.token.trim() : ''
    };
  }

  function saveSettings(settings) {
    saveJSON(STORAGE.settings, settings);
  }

  function hasSyncConfig(s) {
    return Boolean(s.owner && s.repo && s.branch && s.token);
  }

  // ---------------------------
  // Theme
  // ---------------------------
  function applyTheme(color) {
    const hex = clampHex(color);
    const { r, g, b } = hexToRgb(hex);
    const root = document.documentElement;
    root.style.setProperty('--accent', hex);
    root.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
    root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.12)`);
    root.style.setProperty('--accent-softer', `rgba(${r}, ${g}, ${b}, 0.07)`);
    root.style.setProperty('--accent-ink', darkenHex(hex, 0.18));

    const picker = $('colorPicker');
    if (picker && picker.value.toLowerCase() !== hex) picker.value = hex;

    qa('.preset').forEach(btn => {
      btn.classList.toggle('active', clampHex(btn.dataset.color) === hex);
    });

    // update meta theme-color
    let meta = q('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = hex;
  }

  function getTheme() {
    return clampHex(localStorage.getItem(STORAGE.theme) || '#7c6cff');
  }

  function setTheme(color, options = {}) {
    const hex = clampHex(color);
    localStorage.setItem(STORAGE.theme, hex);
    applyTheme(hex);
    if (options.persistRemote) {
      scheduleSave('Theme updated');
    }
  }

  // ---------------------------
  // Data (lists)
  // ---------------------------
  function getData() {
    const raw = loadJSON(STORAGE.data, null);
    if (!raw) return structuredCloneSafe(DEFAULT_DATA);
    return normalizeData(raw);
  }

  function setData(data) {
    const normalized = normalizeData(data);
    saveJSON(STORAGE.data, normalized);
    return normalized;
  }

  function structuredCloneSafe(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  // ---------------------------
  // GitHub Sync
  // ---------------------------
  const DATA_PATH = 'data.json';
  let saveTimer = null;
  let saving = false;
  let pendingSave = false;

  function setSyncStatus(message, state) {
    const el = $('syncStatus');
    if (el) {
      el.textContent = message || '';
      el.className = 'sync-status' + (state ? ' ' + state : '');
    }
    const hint = $('saveHint');
    if (hint) {
      if (state === 'ok') { hint.textContent = 'Saved to GitHub'; hint.className = 'save-hint synced'; }
      else if (state === 'err') { hint.textContent = 'Save failed (kept locally)'; hint.className = 'save-hint error'; }
      else if (state === 'saving') { hint.textContent = 'Saving...'; hint.className = 'save-hint saving'; }
      else { hint.textContent = 'Saved locally'; hint.className = 'save-hint'; }
    }
  }

  function ghHeaders(token) {
    return {
      'Accept': 'application/vnd.github+json',
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
  }

  function encodeContent(obj) {
    const json = JSON.stringify(obj, null, 2) + '\n';
    // base64 encode unicode-safe
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  function decodeContent(base64) {
    const clean = String(base64).replace(/\n/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  }

  async function githubGetData(settings) {
    const url = `https://api.github.com/repos/${encodeURIComponent(settings.owner)}/${encodeURIComponent(settings.repo)}/contents/${DATA_PATH}?ref=${encodeURIComponent(settings.branch)}`;
    const res = await fetch(url, { headers: ghHeaders(settings.token), cache: 'no-store' });
    if (res.status === 404) return { data: null, sha: null };
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`GitHub read failed (${res.status}): ${txt.slice(0, 120)}`);
    }
    const payload = await res.json();
    const content = decodeContent(payload.content || '');
    if (payload.sha) localStorage.setItem(STORAGE.sha, payload.sha);
    return { data: normalizeData(content), sha: payload.sha || null };
  }

  async function githubPutData(settings, data, message) {
    // Get latest SHA first to avoid conflicts
    let sha = localStorage.getItem(STORAGE.sha) || null;
    try {
      const latest = await githubGetData(settings);
      if (latest.sha) sha = latest.sha;
    } catch (_) {
      // proceed with stored sha if read fails
    }

    const url = `https://api.github.com/repos/${encodeURIComponent(settings.owner)}/${encodeURIComponent(settings.repo)}/contents/${DATA_PATH}`;
    const body = {
      message: message || 'Update group data',
      content: encodeContent(normalizeData(data)),
      branch: settings.branch
    };
    if (sha) body.sha = sha;

    const res = await fetch(url, {
      method: 'PUT',
      headers: ghHeaders(settings.token),
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      // If SHA conflict, retry once with fresh sha
      if (res.status === 409) {
        localStorage.removeItem(STORAGE.sha);
        const fresh = await githubGetData(settings);
        const retryBody = { ...body, sha: fresh.sha };
        if (!retryBody.sha) delete retryBody.sha;
        const res2 = await fetch(url, { method: 'PUT', headers: ghHeaders(settings.token), body: JSON.stringify(retryBody) });
        if (!res2.ok) {
          const t2 = await res2.text().catch(() => '');
          throw new Error(`GitHub save failed after retry (${res2.status}): ${t2.slice(0, 120)}`);
        }
        const p2 = await res2.json();
        if (p2.content && p2.content.sha) localStorage.setItem(STORAGE.sha, p2.content.sha);
        return p2;
      }
      throw new Error(`GitHub save failed (${res.status}): ${txt.slice(0, 120)}`);
    }

    const payload = await res.json();
    if (payload.content && payload.content.sha) localStorage.setItem(STORAGE.sha, payload.content.sha);
    return payload;
  }

  async function syncFromGitHub(options = {}) {
    const settings = getSettings();
    if (!hasSyncConfig(settings)) {
      if (options.manual) showToast('Add GitHub settings first (in Theme).');
      setSyncStatus('Local only (no GitHub sync configured).', '');
      return null;
    }
    setSyncStatus('Syncing...', 'saving');
    try {
      const remote = await githubGetData(settings);
      if (remote.data) {
        const local = getData();
        // Merge strategy: if remote exists, use remote as source of truth on load,
        // but if local was modified more recently in this session we keep local when options.preferLocal.
        const chosen = options.preferLocal ? local : remote.data;
        // Also apply theme from remote if present
        if (chosen.theme) {
          localStorage.setItem(STORAGE.theme, clampHex(chosen.theme));
          applyTheme(chosen.theme);
        }
        const merged = { bucketList: chosen.bucketList, todos: chosen.todos };
        setData(merged);
        if (options.preferLocal) {
          await githubPutData(settings, buildPayload(merged), 'Sync local changes');
        }
        setSyncStatus('Synced with GitHub.', 'ok');
        return merged;
      } else {
        // No remote data.json yet: push local
        const local = getData();
        await githubPutData(settings, buildPayload(local), 'Initialize group data');
        setSyncStatus('Created data.json on GitHub.', 'ok');
        return local;
      }
    } catch (err) {
      console.error(err);
      setSyncStatus('Sync error: ' + (err.message || 'unknown'), 'err');
      if (options.manual) showToast('Could not sync with GitHub. Changes are still saved locally.');
      return null;
    }
  }

  function buildPayload(data) {
    return {
      theme: getTheme(),
      bucketList: normalizeData(data).bucketList,
      todos: normalizeData(data).todos,
      updatedAt: new Date().toISOString()
    };
  }

  async function saveToGitHub(message) {
    const settings = getSettings();
    if (!hasSyncConfig(settings)) {
      setSyncStatus('Saved locally (GitHub not configured).', '');
      return;
    }
    if (saving) { pendingSave = true; return; }
    saving = true;
    setSyncStatus('Saving to GitHub...', 'saving');
    try {
      const data = getData();
      await githubPutData(settings, buildPayload(data), message || 'Update group data');
      setSyncStatus('Saved to GitHub.', 'ok');
    } catch (err) {
      console.error(err);
      setSyncStatus('GitHub save failed (kept locally).', 'err');
    } finally {
      saving = false;
      if (pendingSave) {
        pendingSave = false;
        saveToGitHub('Update group data');
      }
    }
  }

  function scheduleSave(message) {
    clearTimeout(saveTimer);
    setSyncStatus('Saving...', 'saving');
    saveTimer = setTimeout(() => { saveToGitHub(message); }, 700);
  }

  // ---------------------------
  // Rendering
  // ---------------------------
  let bucketFilter = 'all';
  let todoFilter = 'all';

  function getFilteredItems(items, filter) {
    if (filter === 'active') return items.filter(i => !i.done);
    if (filter === 'done') return items.filter(i => i.done);
    return items;
  }

  function renderList(listName) {
    const isBucket = listName === 'bucket';
    const data = getData();
    const items = isBucket ? data.bucketList : data.todos;
    const filter = isBucket ? bucketFilter : todoFilter;
    const ul = $(isBucket ? 'bucketList' : 'todoList');
    const empty = $(isBucket ? 'bucketEmpty' : 'todoEmpty');
    const progress = $(isBucket ? 'bucketProgress' : 'todoProgress');
    const bar = $(isBucket ? 'bucketProgressBar' : 'todoProgressBar');
    if (!ul) return;

    const filtered = getFilteredItems(items, filter);
    const doneCount = items.filter(i => i.done).length;

    if (progress) progress.textContent = `${doneCount} of ${items.length} done`;
    if (bar) bar.style.width = items.length ? `${Math.round((doneCount / items.length) * 100)}%` : '0%';

    ul.innerHTML = filtered.map(item => `
      <li class="item ${item.done ? 'done' : ''}" data-id="${escapeHtml(item.id)}">
        <input class="item-check" type="checkbox" ${item.done ? 'checked' : ''} aria-label="Mark as done" data-action="toggle" />
        <span class="item-text">${escapeHtml(item.text)}</span>
        <div class="item-actions">
          <button class="item-btn delete" type="button" data-action="delete" aria-label="Delete item" title="Delete">✕</button>
        </div>
      </li>
    `).join('');

    if (empty) empty.hidden = filtered.length !== 0;

    // update filter active state
    const filterWrap = $(isBucket ? 'bucketFilters' : 'todoFilters');
    if (filterWrap) {
      qa('.filter-btn', filterWrap).forEach(btn => {
        btn.classList.toggle('active', btn.dataset.filter === filter);
      });
    }
  }

  function renderHomeStats() {
    const data = getData();
    const bucketTotal = data.bucketList.length;
    const bucketDone = data.bucketList.filter(i => i.done).length;
    const todoTotal = data.todos.length;
    const todoDone = data.todos.filter(i => i.done).length;
    const totalDone = bucketDone + todoDone;

    const bucketCount = $('bucketCount');
    const todoCount = $('todoCount');
    const statBucket = $('statBucket');
    const statTodo = $('statTodo');
    const statDone = $('statDone');

    if (bucketCount) bucketCount.textContent = `${bucketTotal} dream${bucketTotal === 1 ? '' : 's'} · ${bucketDone} done`;
    if (todoCount) todoCount.textContent = `${todoTotal} task${todoTotal === 1 ? '' : 's'} · ${todoDone} done`;
    if (statBucket) statBucket.textContent = String(bucketTotal);
    if (statTodo) statTodo.textContent = String(todoTotal);
    if (statDone) statDone.textContent = String(totalDone);
  }

  function renderAll() {
    renderList('bucket');
    renderList('todo');
    renderHomeStats();
  }

  // ---------------------------
  // List mutations
  // ---------------------------
  function addItem(listName, text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const data = getData();
    const list = listName === 'bucket' ? data.bucketList : data.todos;
    list.unshift({ id: uid(listName === 'bucket' ? 'b' : 't'), text: clean.slice(0, 160), done: false });
    setData(data);
    renderAll();
    scheduleSave(`Add ${listName} item`);
  }

  function toggleItem(listName, id) {
    const data = getData();
    const list = listName === 'bucket' ? data.bucketList : data.todos;
    const item = list.find(i => i.id === id);
    if (!item) return;
    item.done = !item.done;
    setData(data);
    renderAll();
    scheduleSave(`Update ${listName} item`);
  }

  function deleteItem(listName, id) {
    const data = getData();
    const key = listName === 'bucket' ? 'bucketList' : 'todos';
    const before = data[key].length;
    data[key] = data[key].filter(i => i.id !== id);
    if (data[key].length === before) return;
    setData(data);
    renderAll();
    scheduleSave(`Remove ${listName} item`);
  }

  function setupListPage(listName) {
    const isBucket = listName === 'bucket';
    const form = $(isBucket ? 'bucketForm' : 'todoForm');
    const input = $(isBucket ? 'bucketInput' : 'todoInput');
    const listEl = $(isBucket ? 'bucketList' : 'todoList');
    const filters = $(isBucket ? 'bucketFilters' : 'todoFilters');

    if (form && input) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = input.value.trim();
        if (!val) { input.focus(); return; }
        addItem(listName, val);
        input.value = '';
        input.focus();
      });
    }

    if (listEl) {
      listEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        const row = e.target.closest('.item');
        if (!row) return;
        const id = row.getAttribute('data-id');
        if (!id) return;
        if (btn && btn.dataset.action === 'delete') {
          deleteItem(listName, id);
          return;
        }
      });
      listEl.addEventListener('change', (e) => {
        const target = e.target;
        if (!(target instanceof HTMLInputElement)) return;
        if (target.dataset.action !== 'toggle') return;
        const row = target.closest('.item');
        if (!row) return;
        const id = row.getAttribute('data-id');
        if (id) toggleItem(listName, id);
      });
    }

    if (filters) {
      filters.addEventListener('click', (e) => {
        const btn = e.target.closest('.filter-btn');
        if (!btn) return;
        const val = btn.dataset.filter || 'all';
        if (isBucket) bucketFilter = val; else todoFilter = val;
        renderList(listName);
      });
    }
  }

  // ---------------------------
  // Modal & Nav
  // ---------------------------
  function openModal() {
    const modal = $('themeModal');
    if (!modal) return;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    populateSettingsForm();
    const picker = $('colorPicker');
    if (picker) picker.focus({ preventScroll: true });
  }

  function closeModal() {
    const modal = $('themeModal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  function populateSettingsForm() {
    const s = getSettings();
    const owner = $('ghOwner');
    const repo = $('ghRepo');
    const branch = $('ghBranch');
    const token = $('ghToken');
    if (owner) owner.value = s.owner;
    if (repo) repo.value = s.repo;
    if (branch) branch.value = s.branch || 'main';
    if (token) token.value = s.token;
  }

  function readSettingsForm() {
    return {
      owner: ($('ghOwner')?.value || '').trim(),
      repo: ($('ghRepo')?.value || '').trim(),
      branch: ($('ghBranch')?.value || '').trim() || 'main',
      token: ($('ghToken')?.value || '').trim()
    };
  }

  function setupModal() {
    const openers = [$('themeBtn'), $('themeBtnInline')].filter(Boolean);
    openers.forEach(btn => btn.addEventListener('click', (e) => { e.preventDefault(); openModal(); }));

    $('modalClose')?.addEventListener('click', closeModal);
    $('modalBackdrop')?.addEventListener('click', closeModal);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });

    // Color picker
    const picker = $('colorPicker');
    if (picker) {
      picker.addEventListener('input', (e) => {
        setTheme(e.target.value, { persistRemote: false });
      });
      picker.addEventListener('change', (e) => {
        setTheme(e.target.value, { persistRemote: true });
        showToast('Theme colour updated.');
      });
    }

    // Presets
    qa('.preset').forEach(btn => {
      btn.addEventListener('click', () => {
        const color = btn.dataset.color;
        if (color) {
          setTheme(color, { persistRemote: true });
          showToast('Theme colour updated.');
        }
      });
    });

    // Save settings
    $('saveSettingsBtn')?.addEventListener('click', () => {
      const s = readSettingsForm();
      saveSettings(s);
      showToast('Settings saved in this browser.');
      setSyncStatus(s.token ? 'Settings saved. Ready to sync.' : 'Saved locally (no token).', s.token ? '' : '');
    });

    // Sync now (push current local state to GitHub)
    $('syncNowBtn')?.addEventListener('click', async () => {
      const s = readSettingsForm();
      saveSettings(s);
      await saveToGitHub('Manual sync from website');
      showToast('Sync attempted. See status below.');
    });
  }

  function setupNav() {
    const toggle = $('menuToggle');
    const nav = $('siteNav');
    if (!toggle || !nav) return;
    toggle.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      toggle.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
    });
    // Close menu when clicking a nav link (mobile)
    qa('a.nav-link', nav).forEach(a => {
      a.addEventListener('click', () => {
        nav.classList.remove('open');
        toggle.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // ---------------------------
  // Init
  // ---------------------------
  async function init() {
    applyTheme(getTheme());
    setupNav();
    setupModal();
    setupListPage('bucket');
    setupListPage('todo');
    renderAll();

    // Sync on load: pull remote data (source of truth for shared lists)
    const settings = getSettings();
    // Prefill owner/repo defaults based on common setup if empty
    if (!settings.owner && !settings.repo) {
      // Leave empty - user can configure. Do not guess.
    }
    if (hasSyncConfig(settings)) {
      await syncFromGitHub({ preferLocal: false, manual: false });
      renderAll();
    } else {
      setSyncStatus('Saved locally (GitHub not configured).', '');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
