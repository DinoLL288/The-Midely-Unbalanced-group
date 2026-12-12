/**
 * The Midely Unbalanced Group
 * Shared data: calendar events, bucket list, todo list.
 * Stored locally in browser and optionally synced to data.json in the GitHub repo.
 */
(() => {
  'use strict';

  const STORAGE = {
    data: 'tmug_data_v2',
    settings: 'tmug_settings_v2',
    sha: 'tmug_data_sha_v2'
  };

  const DEFAULT_DATA = {
    events: [],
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

  const $ = (id) => document.getElementById(id);
  const esc = (str) => String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  function uid(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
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

  function normalizeList(list, prefix) {
    if (!Array.isArray(list)) return [];
    return list
      .filter(it => it && typeof it === 'object' && typeof it.text === 'string' && it.text.trim())
      .map(it => ({
        id: typeof it.id === 'string' ? it.id : uid(prefix),
        text: String(it.text).trim().slice(0, 200),
        done: Boolean(it.done)
      }));
  }

  function normalizeEvents(list) {
    if (!Array.isArray(list)) return [];
    return list
      .filter(it => it && typeof it === 'object' && typeof it.title === 'string' && typeof it.date === 'string')
      .map(it => ({
        id: typeof it.id === 'string' ? it.id : uid('e'),
        title: String(it.title).trim().slice(0, 120),
        date: String(it.date).slice(0, 10),
        time: typeof it.time === 'string' ? it.time.slice(0, 5) : '',
        notes: typeof it.notes === 'string' ? String(it.notes).trim().slice(0, 200) : ''
      }))
      .filter(it => it.title && /^\d{4}-\d{2}-\d{2}$/.test(it.date));
  }

  function normalizeData(data) {
    const safe = (data && typeof data === 'object') ? data : {};
    return {
      events: normalizeEvents(safe.events),
      bucketList: normalizeList(safe.bucketList, 'b'),
      todos: normalizeList(safe.todos, 't')
    };
  }

  function getData() {
    const raw = loadJSON(STORAGE.data, null);
    if (!raw) return normalizeData(DEFAULT_DATA);
    return normalizeData(raw);
  }

  function setData(data) {
    const normalized = normalizeData(data);
    saveJSON(STORAGE.data, normalized);
    return normalized;
  }

  function getSettings() {
    const s = loadJSON(STORAGE.settings, {});
    return {
      owner: typeof s.owner === 'string' ? s.owner.trim() : '',
      repo: typeof s.repo === 'string' ? s.repo.trim() : '',
      branch: typeof s.branch === 'string' && s.branch.trim() ? s.branch.trim() : 'main',
      token: typeof s.token === 'string' ? s.token.trim() : ''
    };
  }

  function saveSettings(settings) { saveJSON(STORAGE.settings, settings); }
  function hasSyncConfig(s) { return Boolean(s.owner && s.repo && s.branch && s.token); }

  function setStatus(message, state) {
    const sync = $('syncStatus');
    if (sync) {
      sync.textContent = message;
      sync.className = 'sync-status' + (state ? ' ' + state : '');
    }
    const page = $('pageStatus');
    if (page) {
      page.textContent = message;
      page.className = 'status' + (state ? ' ' + state : '');
    }
  }

  function formatDate(iso) {
    const d = new Date(iso + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }

  function monthKey(date) {
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
  }

  // ---------------------------
  // GitHub sync
  // ---------------------------
  const DATA_PATH = 'data.json';
  let saveTimer = null;
  let saving = false;
  let pendingSave = false;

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
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  async function githubGetData(settings) {
    const url = `https://api.github.com/repos/${encodeURIComponent(settings.owner)}/${encodeURIComponent(settings.repo)}/contents/${DATA_PATH}?ref=${encodeURIComponent(settings.branch)}`;
    const res = await fetch(url, { headers: ghHeaders(settings.token), cache: 'no-store' });
    if (res.status === 404) return { data: null, sha: null };
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`GitHub read failed (${res.status})`);
    }
    const payload = await res.json();
    const content = decodeContent(payload.content || '');
    if (payload.sha) localStorage.setItem(STORAGE.sha, payload.sha);
    return { data: normalizeData(content), sha: payload.sha || null };
  }

  async function githubPutData(settings, data, message) {
    let sha = localStorage.getItem(STORAGE.sha) || null;
    try {
      const latest = await githubGetData(settings);
      if (latest.sha) sha = latest.sha;
    } catch (_) { /* use stored sha */ }

    const url = `https://api.github.com/repos/${encodeURIComponent(settings.owner)}/${encodeURIComponent(settings.repo)}/contents/${DATA_PATH}`;
    const body = {
      message: message || 'Update shared data',
      content: encodeContent(data),
      branch: settings.branch
    };
    if (sha) body.sha = sha;

    const res = await fetch(url, {
      method: 'PUT',
      headers: ghHeaders(settings.token),
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      if (res.status === 409) {
        localStorage.removeItem(STORAGE.sha);
        const fresh = await githubGetData(settings);
        const retryBody = { ...body, sha: fresh.sha };
        if (!retryBody.sha) delete retryBody.sha;
        const res2 = await fetch(url, { method: 'PUT', headers: ghHeaders(settings.token), body: JSON.stringify(retryBody) });
        if (!res2.ok) throw new Error(`GitHub save failed (${res2.status})`);
        const p2 = await res2.json();
        if (p2.content && p2.content.sha) localStorage.setItem(STORAGE.sha, p2.content.sha);
        return p2;
      }
      throw new Error(`GitHub save failed (${res.status})`);
    }
    const payload = await res.json();
    if (payload.content && payload.content.sha) localStorage.setItem(STORAGE.sha, payload.content.sha);
    return payload;
  }

  function buildPayload(data) {
    const n = normalizeData(data);
    return {
      events: n.events,
      bucketList: n.bucketList,
      todos: n.todos,
      updatedAt: new Date().toISOString()
    };
  }

  async function syncFromGitHub(options = {}) {
    const settings = getSettings();
    if (!hasSyncConfig(settings)) {
      setStatus('Saved locally (GitHub sync not set up).', '');
      return null;
    }
    setStatus('Syncing…', 'busy');
    try {
      const remote = await githubGetData(settings);
      if (remote.data) {
        const chosen = options.preferLocal ? getData() : remote.data;
        setData(chosen);
        if (options.preferLocal) {
          await githubPutData(settings, buildPayload(chosen), 'Sync local changes');
        }
        setStatus('Synced with GitHub.', 'ok');
        return chosen;
      } else {
        const local = getData();
        await githubPutData(settings, buildPayload(local), 'Initialize shared data');
        setStatus('Created data.json on GitHub.', 'ok');
        return local;
      }
    } catch (err) {
      console.error(err);
      setStatus('Sync error (saved locally).', 'err');
      return null;
    }
  }

  async function saveToGitHub(message) {
    const settings = getSettings();
    if (!hasSyncConfig(settings)) {
      setStatus('Saved locally (GitHub sync not set up).', '');
      return;
    }
    if (saving) { pendingSave = true; return; }
    saving = true;
    setStatus('Saving to GitHub…', 'busy');
    try {
      await githubPutData(settings, buildPayload(getData()), message || 'Update shared data');
      setStatus('Saved to GitHub.', 'ok');
    } catch (err) {
      console.error(err);
      setStatus('Could not save to GitHub (saved locally).', 'err');
    } finally {
      saving = false;
      if (pendingSave) { pendingSave = false; saveToGitHub('Update shared data'); }
    }
  }

  function scheduleSave(message) {
    clearTimeout(saveTimer);
    setStatus('Saving…', 'busy');
    saveTimer = setTimeout(() => { saveToGitHub(message); }, 700);
  }

  // ---------------------------
  // Bucket & Todo rendering
  // ---------------------------
  function renderBucket() {
    const listEl = $('bucketList');
    if (!listEl) return;
    const items = getData().bucketList;
    const done = items.filter(i => i.done).length;
    const count = $('bucketCount');
    const bar = $('bucketProgress');
    if (count) count.textContent = `${done} of ${items.length} done`;
    if (bar) bar.style.width = items.length ? `${Math.round((done / items.length) * 100)}%` : '0%';

    const empty = $('bucketEmpty');
    if (empty) empty.hidden = items.length !== 0;
    listEl.innerHTML = items.map(item => `
      <div class="list-item ${item.done ? 'done' : ''}" data-id="${esc(item.id)}">
        <button class="tick" type="button" data-action="toggle" aria-label="${item.done ? 'Mark not done' : 'Mark done'}">${item.done ? '✓' : ''}</button>
        <div class="item-info">
          <span class="item-title">${esc(item.text)}</span>
        </div>
        <button class="btn btn-danger btn-small" type="button" data-action="delete">Remove</button>
      </div>
    `).join('');
  }

  function renderTodo() {
    const listEl = $('todoList');
    if (!listEl) return;
    const items = getData().todos;
    const done = items.filter(i => i.done).length;
    const count = $('todoCount');
    const bar = $('todoProgress');
    if (count) count.textContent = `${done} of ${items.length} done`;
    if (bar) bar.style.width = items.length ? `${Math.round((done / items.length) * 100)}%` : '0%';

    const empty = $('todoEmpty');
    if (empty) empty.hidden = items.length !== 0;
    listEl.innerHTML = items.map(item => `
      <div class="list-item ${item.done ? 'done' : ''}" data-id="${esc(item.id)}">
        <button class="tick" type="button" data-action="toggle" aria-label="${item.done ? 'Mark not done' : 'Mark done'}">${item.done ? '✓' : ''}</button>
        <div class="item-info">
          <span class="item-title">${esc(item.text)}</span>
        </div>
        <button class="btn btn-danger btn-small" type="button" data-action="delete">Remove</button>
      </div>
    `).join('');
  }

  function renderHome() {
    const data = getData();
    const cal = $('homeCalendarMeta');
    const bucket = $('homeBucketMeta');
    const todo = $('homeTodoMeta');
    if (cal) {
      const upcoming = data.events.filter(e => e.date >= todayISO()).length;
      cal.textContent = upcoming + ' upcoming event' + (upcoming === 1 ? '' : 's');
    }
    if (bucket) {
      const done = data.bucketList.filter(i => i.done).length;
      bucket.textContent = `${done} of ${data.bucketList.length} done`;
    }
    if (todo) {
      const done = data.todos.filter(i => i.done).length;
      todo.textContent = `${done} of ${data.todos.length} done`;
    }
  }

  function renderAll() {
    renderBucket();
    renderTodo();
    renderHome();
    renderCalendar();
    renderAgenda();
  }

  function addItem(listName, text) {
    const clean = String(text || '').trim();
    if (!clean) return false;
    const data = getData();
    const key = listName === 'bucket' ? 'bucketList' : 'todos';
    data[key].unshift({ id: uid(listName === 'bucket' ? 'b' : 't'), text: clean.slice(0, 200), done: false });
    setData(data);
    renderAll();
    scheduleSave(`Add ${listName} item`);
    return true;
  }

  function toggleItem(listName, id) {
    const data = getData();
    const key = listName === 'bucket' ? 'bucketList' : 'todos';
    const item = data[key].find(i => i.id === id);
    if (!item) return;
    item.done = !item.done;
    setData(data);
    renderAll();
    scheduleSave(`Update ${listName} item`);
  }

  function deleteItem(listName, id) {
    const data = getData();
    const key = listName === 'bucket' ? 'bucketList' : 'todos';
    data[key] = data[key].filter(i => i.id !== id);
    setData(data);
    renderAll();
    scheduleSave(`Remove ${listName} item`);
  }

  function wireList(listName) {
    const isBucket = listName === 'bucket';
    const input = $(isBucket ? 'bucketInput' : 'todoInput');
    const addBtn = $(isBucket ? 'bucketAddBtn' : 'todoAddBtn');
    const listEl = $(isBucket ? 'bucketList' : 'todoList');

    const doAdd = () => {
      if (!input) return;
      const ok = addItem(listName, input.value);
      if (ok) { input.value = ''; input.focus(); }
      else { input.focus(); }
    };

    if (addBtn) addBtn.addEventListener('click', doAdd);
    if (input) input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); doAdd(); }
    });

    if (listEl) {
      listEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        const row = e.target.closest('[data-id]');
        if (!btn || !row) return;
        const id = row.getAttribute('data-id');
        if (btn.dataset.action === 'toggle') toggleItem(listName, id);
        if (btn.dataset.action === 'delete') deleteItem(listName, id);
      });
    }
  }
