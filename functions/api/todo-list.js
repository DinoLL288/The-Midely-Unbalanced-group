function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}

function githubHeaders(token) {
  const headers = { 'Accept': 'application/vnd.github+json', 'User-Agent': 'cf-pages-todo-list' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

function decodeContent(content) {
  const binary = atob((content || '').replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeContent(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function cleanText(value) {
  return String(value || '').trim().slice(0, 200);
}

function isValidDate(value) {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function normalizeTime(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!m) return '';
  const h = Number(m[1]), min = Number(m[2]);
  if (h > 23 || min > 59) return '';
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

function normalizeItem(value) {
  if (!value || typeof value !== 'object') return null;
  const text = cleanText(value.text);
  if (!text) return null;
  const date = typeof value.date === 'string' && isValidDate(value.date) ? value.date : '';
  return {
    id: typeof value.id === 'string' && value.id ? value.id : newId(),
    text,
    done: value.done === true,
    addedBy: String(value.addedBy || '').trim().slice(0, 40),
    date,
    startTime: date ? normalizeTime(value.startTime) : '',
    endTime: date ? normalizeTime(value.endTime) : ''
  };
}

const STORE_PATH = 'data/todo-list.json';

async function getStore(env) {
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  if (!repo || !token) throw new Error('Missing GITHUB_REPO or GITHUB_TOKEN');
  const url = `https://api.github.com/repos/${repo}/contents/${STORE_PATH}?ref=${encodeURIComponent(branch)}`;
  const response = await fetch(url, { headers: githubHeaders(token) });
  if (response.status === 404) return { items: [], sha: null, branch, repo, token };
  if (!response.ok) throw new Error(`GitHub read failed (${response.status})`);
  const json = await response.json();
  let data;
  try { data = JSON.parse(decodeContent(json.content)); } catch { throw new Error(`Could not parse ${STORE_PATH}`); }
  const items = Array.isArray(data.items) ? data.items.map(normalizeItem).filter(Boolean) : [];
  return { items, sha: json.sha, branch, repo, token };
}

async function saveStore(store, message) {
  const content = encodeContent(JSON.stringify({ items: store.items }, null, 2) + '\n');
  const body = { message, content, branch: store.branch };
  if (store.sha) body.sha = store.sha;
  const response = await fetch(`https://api.github.com/repos/${store.repo}/contents/${STORE_PATH}`, {
    method: 'PUT',
    headers: { ...githubHeaders(store.token), 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(json.message || 'GitHub API error');
  return json.content?.sha || null;
}

export async function onRequestGet(context) {
  try {
    const store = await getStore(context.env);
    return jsonResponse({ items: store.items });
  } catch (e) {
    return jsonResponse({ items: [], error: e.message }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  let body;
  try { body = await request.json(); } catch { return jsonResponse({ error: 'Invalid JSON' }, 400); }
  if (!body || typeof body !== 'object') return jsonResponse({ error: 'Invalid request body' }, 400);
  // Two people saving at the same moment used to fail with a version
  // mismatch — re-read the latest file and try the save again instead.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await handlePost(env, body);
    } catch (e) {
      if (!/does not match/i.test(e.message || '') || attempt === 2) {
        return jsonResponse({ error: e.message || 'Internal server error' }, 500);
      }
    }
  }
}

async function handlePost(env, body) {
  try {

    const store = await getStore(env);
    const action = body.action || '';

    if (action === 'add') {
      const text = cleanText(body.text);
      if (!text) return jsonResponse({ error: 'Text required' }, 400);
      const date = typeof body.date === 'string' && isValidDate(body.date.trim()) ? body.date.trim() : '';
      const startTime = date ? normalizeTime(body.startTime) : '';
      const endTime = date ? normalizeTime(body.endTime) : '';
      if (startTime && endTime && endTime <= startTime) return jsonResponse({ error: 'End time must be after start time' }, 400);
      const item = { id: newId(), text, done: false, addedBy: String(body.addedBy || '').trim().slice(0, 40), date, startTime, endTime };
      store.items.push(item);
      await saveStore(store, `Add to-do item: ${text}`);
      return jsonResponse({ ok: true, items: store.items });
    }

    if (action === 'toggle') {
      const item = store.items.find(v => v && v.id === body.id);
      if (!item) return jsonResponse({ error: 'Item not found' }, 404);
      item.done = body.done === true;
      await saveStore(store, `${item.done ? 'Tick' : 'Untick'} to-do item: ${item.text}`);
      return jsonResponse({ ok: true, items: store.items });
    }

    if (action === 'remove') {
      const index = store.items.findIndex(v => v && v.id === body.id);
      if (index === -1) return jsonResponse({ error: 'Item not found' }, 404);
      const [removed] = store.items.splice(index, 1);
      await saveStore(store, `Remove to-do item: ${removed.text}`);
      return jsonResponse({ ok: true, items: store.items });
    }

    return jsonResponse({ error: 'Unknown action' }, 400);
  } catch (e) {
    throw e;
  }
}
