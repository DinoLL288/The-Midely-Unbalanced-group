function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}
function githubHeaders(token) {
  const headers = { 'Accept': 'application/vnd.github+json', 'User-Agent': 'cf-pages-suggestions' };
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
const STORE_PATH = 'data/suggestions.json';
const STATUSES = ['new', 'done', 'built', 'dismissed'];

function normalizeItem(item) {
  if (!item || typeof item !== 'object') return null;
  const text = String(item.text || '').trim().slice(0, 300);
  if (!text) return null;
  return {
    id: typeof item.id === 'string' && item.id ? item.id : newId(),
    text,
    by: String(item.by || '').trim().slice(0, 40),
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
    status: STATUSES.includes(item.status) ? item.status : 'new'
  };
}

async function getStore(env) {
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  if (!repo || !token) throw new Error('Missing GITHUB_REPO or GITHUB_TOKEN');
  const url = `https://api.github.com/repos/${repo}/contents/${STORE_PATH}?ref=${encodeURIComponent(branch)}`;
  const response = await fetch(url, { headers: githubHeaders(token) });
  if (response.status === 404) return { suggestions: [], sha: null, branch, repo, token };
  if (!response.ok) throw new Error(`GitHub read failed (${response.status})`);
  const json = await response.json();
  let data;
  try { data = JSON.parse(decodeContent(json.content)); } catch { throw new Error(`Could not parse ${STORE_PATH}`); }
  const suggestions = Array.isArray(data.suggestions) ? data.suggestions.map(normalizeItem).filter(Boolean) : [];
  return { suggestions, sha: json.sha, branch, repo, token };
}

async function saveStore(store, message) {
  const content = encodeContent(JSON.stringify({ suggestions: store.suggestions }, null, 2) + '\n');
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
    return jsonResponse({ suggestions: store.suggestions });
  } catch (e) {
    return jsonResponse({ suggestions: [], error: e.message }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  let body;
  try { body = await request.json(); } catch { return jsonResponse({ error: 'Invalid JSON' }, 400); }
  if (!body || typeof body !== 'object') return jsonResponse({ error: 'Invalid request body' }, 400);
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
  const store = await getStore(env);
  const action = body.action || '';

  if (action === 'add') {
    const item = normalizeItem({ text: body.text, by: body.by });
    if (!item) return jsonResponse({ error: 'Write your idea first' }, 400);
    store.suggestions.unshift(item);
    await saveStore(store, `Add suggestion: ${item.text.slice(0, 80)}`);
    return jsonResponse({ ok: true, suggestions: store.suggestions, suggestion: item });
  }

  if (action === 'status') {
    if (body.by !== 'u1') return jsonResponse({ error: 'Only Luke can do that' }, 403);
    const item = store.suggestions.find(v => v && v.id === body.id);
    if (!item) return jsonResponse({ error: 'Suggestion not found' }, 404);
    if (!STATUSES.includes(body.status)) return jsonResponse({ error: 'Unknown status' }, 400);
    item.status = body.status;
    const verb = body.status === 'done' ? 'Accept suggestion' : body.status === 'built' ? 'Build suggestion' : body.status === 'dismissed' ? 'Dismiss suggestion' : 'Reopen suggestion';
    await saveStore(store, `${verb}: ${item.text.slice(0, 80)} (Luke)`);
    return jsonResponse({ ok: true, suggestions: store.suggestions });
  }

  if (action === 'remove') {
    if (body.by !== 'u1') return jsonResponse({ error: 'Only Luke can do that' }, 403);
    const index = store.suggestions.findIndex(v => v && v.id === body.id);
    if (index === -1) return jsonResponse({ error: 'Suggestion not found' }, 404);
    const [removed] = store.suggestions.splice(index, 1);
    await saveStore(store, `Remove suggestion: ${removed.text.slice(0, 80)}`);
    return jsonResponse({ ok: true, suggestions: store.suggestions });
  }

  return jsonResponse({ error: 'Unknown action' }, 400);
}
