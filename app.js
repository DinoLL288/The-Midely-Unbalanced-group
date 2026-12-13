/**
 * The Mildly Unbalanced Group
 * Shared calendar, bucket list, and to-do list.
 * Data is stored in the GitHub repo via Cloudflare Pages Functions (/api/*).
 */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (str) => String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  // Tiny localStorage cache so a page can paint its last data straight
  // away (for example when coming back to it) while the fresh copy loads.
  // The data is shared by the group, so there is nothing per-account here.
  const cacheRead = (key) => {
    try { const raw = localStorage.getItem('mug-cache-' + key); return raw ? JSON.parse(raw) : null; } catch { return null; }
  };
  const cacheWrite = (key, value) => {
    try { localStorage.setItem('mug-cache-' + key, JSON.stringify(value)); } catch {}
  };

  function setStatus(message, type) {
    const el = $('pageStatus');
    if (!el) return;
    el.textContent = message || '';
    el.className = 'status' + (type ? ' ' + type : '');
  }

  async function api(path, options) {
    const res = await fetch(path, {
      headers: { 'content-type': 'application/json' },
      cache: 'no-store',
      ...options
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
    return json;
  }

  function formatDate(iso) {
    const d = new Date(iso + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }

  function todayISO() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // ---------------------------
  // Accounts (pick your name, no password)
  // ---------------------------
  const USER_KEY = 'mug-user';
  const USER_NAME_KEY = 'mug-user-name';
  let users = [];
  let usersReady = Promise.resolve();
  {
    const cached = cacheRead('users');
    if (cached && Array.isArray(cached.users)) users = cached.users;
  }
  const currentUserId = () => { try { return localStorage.getItem(USER_KEY) || ''; } catch { return ''; } };
  const userName = (id) => {
    const u = users.find(v => v.id === id);
    if (u) return u.name;
    if (id && id === currentUserId()) { try { return localStorage.getItem(USER_NAME_KEY) || id; } catch { return id; } }
    return id || '';
  };

  const AVATARS = ['🦊','🐼','🐸','🦉','🐙','🦄','🐢','🦋','🌸','⭐','🍓','🍕','🎮','🎧','⚽','🚀','🌈','🔥','💎','🎸','🐱','🐶','🦁','🐨'];
  const COLORS = ['#4aa8e0', '#f28bb4', '#9b7ede', '#5cb87a', '#f2994a', '#e05a5a', '#c9a24a', '#3fb8af'];
  const userAvatarImage = (id) => {
    const u = users.find(v => v.id === id);
    return u && u.avatarImage ? u.avatarImage : '';
  };
  const userAvatar = (id) => {
    const u = users.find(v => v.id === id);
    if (u && u.avatar) return u.avatar;
    if (id && id === currentUserId()) { try { return localStorage.getItem('mug-user-avatar') || '👤'; } catch { return '👤'; } }
    return '👤';
  };

  // Small round profile picture for shared lists and the calendar. Uses the
  // uploaded photo when there is one, otherwise the person's emoji avatar.
  const avatarBadge = (id, extraClass = '') => {
    const name = userName(id) || 'Someone';
    const img = userAvatarImage(id);
    if (img) {
      return `<img class="mini-pfp ${extraClass}" src="${esc(img)}" alt="${esc(name)}" title="${esc(name)}" loading="lazy">`;
    }
    const u = users.find(v => v.id === id);
    const emoji = (u && u.avatar) || userAvatar(id);
    const color = (u && u.color) || '#4aa8e0';
    return `<span class="mini-pfp mini-pfp-emoji ${extraClass}" style="background:${esc(color)}" title="${esc(name)}" aria-label="${esc(name)}">${esc(emoji)}</span>`;
  };
  const addedByLine = (id) => id
    ? `<span class="item-meta byline">${avatarBadge(id)}<span>added by ${esc(userName(id))}</span></span>`
    : '';

  function renderUserChip() {
    const chip = $('userChip');
    if (!chip) return;
    const id = currentUserId();
    if (!id) { chip.textContent = '👤 Sign in'; return; }
    const img = userAvatarImage(id);
    chip.innerHTML = (img
      ? `<img class="chip-pfp" src="${esc(img)}" alt="">`
      : esc(userAvatar(id))) + ' ' + esc(userName(id));
  }

  // Profile picture picker, in the same custom popup as the Charlotte- site.
  function openPfpPicker(user, onSaved) {
    let pickedAvatar = AVATARS.includes(user.avatar) ? user.avatar : AVATARS[0];
    let pickedColor = COLORS.includes(user.color) ? user.color : COLORS[0];

    const dialog = document.createElement('dialog');
    dialog.className = 'site-dialog';
    dialog.innerHTML = `
      <form class="site-dialog-form" method="dialog">
        <p class="site-dialog-eyebrow">Profile picture</p>
        <h2 class="site-dialog-title">Pick ${esc(user.name)}'s picture</h2>
        <div class="pfp-preview">
          <span class="user-avatar" id="pfpPreview"></span>
          <span class="user-name">${esc(user.name)}</span>
        </div>
        <div class="pfp-upload-row">
          <button class="site-dialog-button is-primary" type="button" id="pfpUploadBtn">📷 Upload a photo</button>
          ${user.avatarImage ? '<button class="site-dialog-button" type="button" id="pfpRemovePhoto">Remove photo</button>' : ''}
          <input type="file" id="pfpFile" accept="image/*" hidden>
        </div>
        <p class="site-dialog-message">…or pick an emoji and colour:</p>
        <div class="pfp-grid">
          ${AVATARS.map(a => `<button class="pfp-option" type="button" data-avatar="${a}" aria-label="Choose ${a}">${a}</button>`).join('')}
        </div>
        <div class="pfp-colors">
          ${COLORS.map(c => `<button class="pfp-color" type="button" data-color="${c}" style="background:${c}" aria-label="Choose colour ${c}"></button>`).join('')}
        </div>
        <div class="site-dialog-actions">
          <button class="site-dialog-button" type="button" id="pfpCancel">Cancel</button>
          <button class="site-dialog-button is-primary" type="submit">Save</button>
        </div>
      </form>`;
    document.body.appendChild(dialog);

    const preview = dialog.querySelector('#pfpPreview');
    const paint = () => {
      if (user.avatarImage) {
        preview.innerHTML = `<img class="pfp-preview-img" src="${esc(user.avatarImage)}" alt="">`;
        preview.style.background = 'none';
      } else {
        preview.textContent = pickedAvatar;
        preview.style.background = pickedColor;
      }
      dialog.querySelectorAll('[data-avatar]').forEach(b => b.classList.toggle('selected', b.dataset.avatar === pickedAvatar));
      dialog.querySelectorAll('[data-color]').forEach(b => b.classList.toggle('selected', b.dataset.color === pickedColor));
    };
    dialog.querySelectorAll('[data-avatar]').forEach(b => b.addEventListener('click', () => { pickedAvatar = b.dataset.avatar; paint(); }));
    dialog.querySelectorAll('[data-color]').forEach(b => b.addEventListener('click', () => { pickedColor = b.dataset.color; paint(); }));
    paint();

    const fileInput = dialog.querySelector('#pfpFile');
    dialog.querySelector('#pfpUploadBtn').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      try {
        setStatus('Uploading photo…');
        const base64 = await imageFileToBase64(file, { size: 256, square: true, type: 'image/jpeg' });
        const json = await api('/api/users', { method: 'POST', body: JSON.stringify({ action: 'avatar-image', id: user.id, image: base64 }) });
        users = Array.isArray(json.users) ? json.users : users;
        close();
        renderUserChip();
        if (onSaved) onSaved();
        setStatus('');
      } catch (err) { setStatus(err.message, 'err'); }
    });
    const removeBtn = dialog.querySelector('#pfpRemovePhoto');
    if (removeBtn) removeBtn.addEventListener('click', async () => {
      try {
        setStatus('Saving…');
        const json = await api('/api/users', { method: 'POST', body: JSON.stringify({ action: 'avatar-image-remove', id: user.id }) });
        users = Array.isArray(json.users) ? json.users : users;
        close();
        renderUserChip();
        if (onSaved) onSaved();
        setStatus('');
      } catch (err) { setStatus(err.message, 'err'); }
    });

    const close = () => { if (dialog.open) dialog.close(); dialog.remove(); };
    dialog.querySelector('#pfpCancel').addEventListener('click', close);
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    dialog.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        setStatus('Saving…');
        const json = await api('/api/users', { method: 'POST', body: JSON.stringify({ action: 'avatar', id: user.id, avatar: pickedAvatar, color: pickedColor }) });
        users = Array.isArray(json.users) ? json.users : users;
        if (user.id === currentUserId()) { try { localStorage.setItem('mug-user-avatar', pickedAvatar); } catch {} }
        close();
        renderUserChip();
        if (onSaved) onSaved();
        setStatus('');
      } catch (err) { setStatus(err.message, 'err'); }
    });
    dialog.showModal();
  }

  const THEMES = [
    { id: 'default', label: 'Light blue' },
    { id: 'black-blue', label: 'Black & blue' },
    { id: 'black-white', label: 'Black & white' },
    { id: 'custom', label: 'Make your own' }
  ];

  // The six colours a person actually picks. Everything else is derived.
  const DEFAULT_CUSTOM = {
    bg: '#edf8ff', surface: '#ffffff', ink: '#1c3850',
    inkSoft: '#52697b', line: '#d7e5ee', accent: '#2c6e92'
  };
  const CUSTOM_VARS = {
    bg: '--bg', bgDeep: '--bg-deep', surface: '--surface', surfaceSoft: '--surface-soft',
    ink: '--ink', inkSoft: '--ink-soft', inkFaint: '--ink-faint',
    line: '--line', lineStrong: '--line-strong',
    accent: '--accent', accentInk: '--accent-ink', accentSoft: '--accent-soft',
    onAccent: '--on-accent', danger: '--danger', dangerSoft: '--danger-soft',
    ok: '--ok', okSoft: '--ok-soft'
  };
  const HEX = /^#[0-9a-fA-F]{6}$/;

  function hexToRgb(hex) {
    const m = HEX.exec(String(hex || ''));
    if (!m) return { r: 0, g: 0, b: 0 };
    const n = parseInt(m[0].slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function rgbToHex(r, g, b) {
    const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }
  function mixHex(a, b, t) {
    const A = hexToRgb(a), B = hexToRgb(b);
    return rgbToHex(A.r + (B.r - A.r) * t, A.g + (B.g - A.g) * t, A.b + (B.b - A.b) * t);
  }
  function luminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function contrast(a, b) {
    const L1 = luminance(a), L2 = luminance(b);
    return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
  }
  // Expand the six picked colours into the full palette the stylesheet uses.
  function buildCustomTheme(base) {
    const pick = (key) => HEX.test((base && base[key]) || '') ? base[key] : DEFAULT_CUSTOM[key];
    const bg = pick('bg');
    const surface = pick('surface');
    const ink = pick('ink');
    const inkSoft = HEX.test((base && base.inkSoft) || '') ? base.inkSoft : mixHex(ink, bg, 0.35);
    const line = HEX.test((base && base.line) || '') ? base.line : mixHex(surface, ink, 0.14);
    const accent = pick('accent');
    const dark = luminance(bg) < 0.42;
    const danger = dark ? '#ff8a7a' : '#a1443a';
    const ok = dark ? '#5fd68f' : '#2f7553';
    return {
      bg,
      bgDeep: mixHex(bg, '#000000', dark ? 0.35 : 0.06),
      surface,
      surfaceSoft: mixHex(surface, bg, dark ? 0.22 : 0.5),
      ink,
      inkSoft,
      inkFaint: mixHex(inkSoft, bg, 0.45),
      line,
      lineStrong: mixHex(line, ink, 0.35),
      accent,
      accentInk: contrast(accent, bg) >= 3 ? accent : ink,
      accentSoft: mixHex(accent, surface, dark ? 0.75 : 0.85),
      onAccent: contrast(accent, '#ffffff') >= 3 ? '#ffffff' : '#0a1018',
      danger,
      dangerSoft: mixHex(bg, danger, dark ? 0.22 : 0.12),
      ok,
      okSoft: mixHex(bg, ok, dark ? 0.22 : 0.12)
    };
  }
  function clearCustomVars() {
    const root = document.documentElement;
    Object.values(CUSTOM_VARS).forEach(name => root.style.removeProperty(name));
    root.style.removeProperty('color-scheme');
  }
  function applyTheme(theme, customTheme) {
    const value = THEMES.some(t => t.id === theme) ? theme : 'default';
    clearCustomVars();
    document.documentElement.dataset.theme = value;
    if (value === 'custom' && customTheme) {
      const palette = buildCustomTheme(customTheme);
      Object.entries(CUSTOM_VARS).forEach(([key, name]) => {
        if (palette[key]) document.documentElement.style.setProperty(name, palette[key]);
      });
      const dark = luminance(palette.bg) < 0.42;
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
      try {
        localStorage.setItem('mug-custom-theme', JSON.stringify(palette));
        localStorage.setItem('mug-custom-dark', dark ? '1' : '0');
      } catch {}
    }
    try { localStorage.setItem('mug-theme', value); } catch {}
  }
  function applyMyTheme() {
    const me = users.find(v => v.id === currentUserId());
    if (me) applyTheme(me.theme || 'default', me.customTheme);
  }

  async function loadUsers() {
    try {
      const json = await api('/api/users');
      if (Array.isArray(json.users) && json.users.length) {
        users = json.users;
        cacheWrite('users', { users });
      }
    } catch { /* keep the cached list when the network is slow or down */ }
    applyMyTheme();
    renderUserChip();
  }

  function initLogin() {
    const grid = $('userGrid');
    if (!grid) return;
    const render = () => {
      const me = currentUserId();
      grid.innerHTML = users.map(u => `
        <div class="user-card ${u.id === me ? 'current' : ''}">
          <button class="user-pick" type="button" data-pick="${esc(u.id)}">
            ${u.avatarImage
              ? `<img class="user-avatar user-avatar-img" src="${esc(u.avatarImage)}" alt="${esc(u.name)}'s profile picture">`
              : `<span class="user-avatar" style="background:${esc(u.color || '#4aa8e0')}">${esc(u.avatar || '⭐')}</span>`}
            <span class="user-name">${esc(u.name)}</span>
            ${u.id === me ? '<span class="user-current-tag">Signed in</span>' : ''}
          </button>
          <button class="user-pfp-btn" type="button" data-pfp="${esc(u.id)}" aria-label="Change ${esc(u.name)}'s profile picture">🎨</button>
          <button class="user-rename" type="button" data-rename="${esc(u.id)}" aria-label="Rename ${esc(u.name)}">✏️</button>
        </div>
      `).join('');
      grid.querySelectorAll('[data-pick]').forEach(btn => {
        btn.addEventListener('click', () => {
          const u = users.find(v => v.id === btn.dataset.pick);
          if (!u) return;
          try {
            localStorage.setItem(USER_KEY, u.id);
            localStorage.setItem(USER_NAME_KEY, u.name);
            localStorage.setItem('mug-user-avatar', u.avatar || '👤');
            applyTheme(u.theme || 'default', u.customTheme);
          } catch {}
          window.location.href = 'index.html';
        });
      });
      grid.querySelectorAll('.user-avatar-img').forEach(img => {
        img.addEventListener('error', () => {
          const card = img.closest('.user-card');
          const pick = card ? card.querySelector('[data-pick]') : null;
          const u = pick ? users.find(v => v.id === pick.dataset.pick) : null;
          const span = document.createElement('span');
          span.className = 'user-avatar';
          span.style.background = (u && u.color) || '#4aa8e0';
          span.textContent = (u && u.avatar) || '⭐';
          img.replaceWith(span);
        }, { once: true });
      });
      grid.querySelectorAll('[data-pfp]').forEach(btn => {
        btn.addEventListener('click', () => {
          const u = users.find(v => v.id === btn.dataset.pfp);
          if (u) openPfpPicker(u, renderAll);
        });
      });
      grid.querySelectorAll('[data-rename]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const u = users.find(v => v.id === btn.dataset.rename);
          if (!u) return;
          const name = await window.siteDialog.prompt('What should this account be called?', {
            eyebrow: 'Rename account',
            title: 'Rename ' + u.name,
            defaultValue: u.name,
            maxLength: 30,
            confirmText: 'Save name'
          });
          if (name === null) return;
          const trimmed = name.trim();
          if (!trimmed || trimmed === u.name) return;
          try {
            setStatus('Saving…');
            const json = await api('/api/users', { method: 'POST', body: JSON.stringify({ action: 'rename', id: u.id, name: trimmed }) });
            users = Array.isArray(json.users) ? json.users : users;
            if (u.id === currentUserId()) { try { localStorage.setItem(USER_NAME_KEY, trimmed); } catch {} }
            render();
            setStatus('');
          } catch (e) { setStatus(e.message, 'err'); }
        });
      });
    };
    const openThemeEditor = (me, onSaved) => {
      const initial = buildCustomTheme(me.customTheme || DEFAULT_CUSTOM);
      const fields = [
        ['bg', 'Page background'],
        ['surface', 'Card background'],
        ['ink', 'Text'],
        ['inkSoft', 'Muted text'],
        ['accent', 'Accent & buttons'],
        ['line', 'Borders']
      ];
      const dialog = document.createElement('dialog');
      dialog.className = 'site-dialog theme-editor';
      dialog.innerHTML = `
        <form class="site-dialog-form" method="dialog">
          <p class="site-dialog-eyebrow">Make it yours</p>
          <h2 class="site-dialog-title">Custom theme</h2>
          <p class="site-dialog-message">Make your own theme.</p>
          <div class="theme-editor-grid">
            ${fields.map(([key, label]) => `
              <label class="theme-field">
                <input type="color" data-color="${key}" value="${esc(initial[key])}" aria-label="${label}">
                <span>${label}</span>
              </label>`).join('')}
          </div>
          <div class="theme-editor-preview" aria-hidden="true">
            <span class="tp-swatch"></span>
            <span class="tp-copy"><strong>Preview</strong><small>Your text, cards and buttons.</small></span>
            <span class="tp-button">Button</span>
          </div>
          <div class="site-dialog-actions">
            <button class="site-dialog-button" type="button" data-theme-cancel>Cancel</button>
            <button class="site-dialog-button is-primary" type="submit">Use this theme</button>
          </div>
        </form>`;
      document.body.appendChild(dialog);

      const read = () => {
        const base = {};
        dialog.querySelectorAll('[data-color]').forEach(input => { base[input.dataset.color] = input.value; });
        return buildCustomTheme(base);
      };
      const preview = () => {
        const palette = read();
        applyTheme('custom', palette);
        const swatch = dialog.querySelector('.tp-swatch');
        if (swatch) swatch.style.background = `linear-gradient(135deg, ${palette.bg} 50%, ${palette.accent} 50%)`;
        return palette;
      };
      dialog.querySelectorAll('[data-color]').forEach(input => input.addEventListener('input', preview));
      preview();

      const restore = () => applyTheme(me.theme || 'default', me.customTheme);
      const close = () => { if (dialog.open) dialog.close(); dialog.remove(); };
      dialog.querySelector('[data-theme-cancel]').addEventListener('click', () => { close(); restore(); });
      dialog.addEventListener('cancel', event => { event.preventDefault(); close(); restore(); });
      dialog.querySelector('form').addEventListener('submit', event => {
        event.preventDefault();
        const customTheme = read();
        close();
        applyTheme('custom', customTheme);
        me.theme = 'custom';
        me.customTheme = customTheme;
        onSaved(customTheme);
      });
      dialog.showModal();
    };

    const renderThemePicker = () => {
      const panel = $('themePanel');
      const row = $('themeRow');
      if (!panel || !row) return;
      const me = users.find(v => v.id === currentUserId());
      if (!me) { panel.hidden = true; return; }
      panel.hidden = false;
      const active = me.theme || 'default';
      row.innerHTML = THEMES.map(t => {
        const selected = active === t.id;
        let swatch;
        if (t.id === 'custom') {
          const palette = buildCustomTheme(me.customTheme || DEFAULT_CUSTOM);
          swatch = `<span class="theme-swatch" style="background:linear-gradient(135deg, ${esc(palette.bg)} 50%, ${esc(palette.accent)} 50%)"></span>`;
        } else {
          swatch = `<span class="theme-swatch ${t.id}"></span>`;
        }
        return `<button class="theme-option ${selected ? 'selected' : ''}" type="button" data-theme="${t.id}">${swatch}${t.label}</button>`;
      }).join('');
      const shared = users.filter(v => v.id !== me.id && v.customTheme && v.customTheme.bg && v.customTheme.accent);
      const sharedRow = $('themeSharedRow');
      const sharedPanel = $('themeSharedPanel');
      if (sharedRow) {
        if (shared.length) {
          sharedPanel.hidden = false;
          sharedRow.innerHTML = shared.map(v => {
            const palette = buildCustomTheme(v.customTheme);
            return `<button class="theme-option" type="button" data-shared-theme="${esc(v.id)}">
              <span class="theme-swatch" style="background:linear-gradient(135deg, ${esc(palette.bg)} 50%, ${esc(palette.accent)} 50%)"></span>${esc(v.name)}'s theme</button>`;
          }).join('');
          sharedRow.querySelectorAll('[data-shared-theme]').forEach(btn => {
            btn.addEventListener('click', async () => {
              const other = users.find(v => v.id === btn.dataset.sharedTheme);
              if (!other || !other.customTheme) return;
              const palette = buildCustomTheme(other.customTheme);
              applyTheme('custom', palette);
              me.theme = 'custom';
              me.customTheme = palette;
              renderThemePicker();
              setStatus('Saving…');
              try {
                await api('/api/users', { method: 'POST', body: JSON.stringify({ action: 'theme', id: me.id, theme: 'custom', customTheme: palette, by: currentUserId() }) });
                setStatus('');
              } catch (e) { setStatus(e.message, 'err'); }
            });
          });
        } else if (sharedPanel) sharedPanel.hidden = true;
      }
      row.querySelectorAll('[data-theme]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const theme = btn.dataset.theme;
          if (theme === 'custom') {
            openThemeEditor(me, async (customTheme) => {
              renderThemePicker();
              setStatus('Saving…');
              try {
                await api('/api/users', { method: 'POST', body: JSON.stringify({ action: 'theme', id: me.id, theme: 'custom', customTheme, by: currentUserId() }) });
                setStatus('');
              } catch (e) { setStatus(e.message, 'err'); }
            });
            return;
          }
          applyTheme(theme);
          me.theme = theme;
          renderThemePicker();
          try {
            await api('/api/users', { method: 'POST', body: JSON.stringify({ action: 'theme', id: me.id, theme, by: currentUserId() }) });
          } catch (e) { setStatus(e.message, 'err'); }
        });
      });
    };
    const renderAll = () => { render(); renderThemePicker(); };
    if (users.length) { renderAll(); return; }
    setStatus('Loading accounts…');
    loadUsers().then(() => {
      if (users.length) { renderAll(); setStatus(''); }
      else setStatus('Could not load the accounts. Check your connection and refresh.', 'err');
    });
  }

  // Resize an uploaded image in the browser so uploads stay small.
  // Returns base64 (no data: prefix). Square centre-crops for profile
  // pictures; stickers keep their shape and transparency (PNG).
  window.imageFileToBase64 = function (file, { size = 256, square = false, type = 'image/png' } = {}) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (square) {
            canvas.width = size;
            canvas.height = size;
            const side = Math.min(img.naturalWidth, img.naturalHeight);
            const sx = (img.naturalWidth - side) / 2;
            const sy = (img.naturalHeight - side) / 2;
            ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
          } else {
            const scale = Math.min(1, size / Math.max(img.naturalWidth, img.naturalHeight));
            canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          }
          const dataUrl = canvas.toDataURL(type, 0.85);
          resolve(dataUrl.split(',')[1] || '');
        } catch (e) { reject(new Error('Could not read that image')); }
        finally { URL.revokeObjectURL(url); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
      img.src = url;
    });
  };

  // ---------------------------
  // Bucket list
  // ---------------------------
  function renderBucket(items) {
    const listEl = $('bucketList');
    if (!listEl) return;
    const list = Array.isArray(items) ? items : [];
    cacheWrite('bucket', { items: list });
    const done = list.filter(i => i.done).length;

    const count = $('bucketCount');
    const bar = $('bucketProgress');
    if (count) count.textContent = `${done} of ${list.length} done`;
    if (bar) bar.style.width = list.length ? `${Math.round((done / list.length) * 100)}%` : '0%';

    const empty = $('bucketEmpty');
    if (empty) empty.hidden = list.length !== 0;

    // undone first, done after
    const sorted = [...list.filter(i => !i.done), ...list.filter(i => i.done)];
    listEl.innerHTML = sorted.map(item => `
      <div class="list-item ${item.done ? 'done' : ''}">
        <button class="tick" type="button" data-toggle="${esc(item.id)}" aria-label="${item.done ? 'Mark not done' : 'Mark done'}">${item.done ? '✓' : ''}</button>
        <div class="item-info">
          <span class="item-title">${esc(item.text)}</span>
          ${addedByLine(item.addedBy)}
        </div>
        <button class="btn btn-danger btn-small" type="button" data-remove="${esc(item.id)}">Remove</button>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-toggle]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const item = list.find(i => i.id === btn.dataset.toggle);
        if (!item) return;
        try {
          setStatus('Saving…');
          const json = await api('/api/bucket-list', { method: 'POST', body: JSON.stringify({ action: 'toggle', id: item.id, done: !item.done, by: currentUserId() }) });
          renderBucket(json.items);
          setStatus('');
        } catch (e) { setStatus(e.message, 'err'); }
      });
    });
    listEl.querySelectorAll('[data-remove]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          setStatus('Saving…');
          const json = await api('/api/bucket-list', { method: 'POST', body: JSON.stringify({ action: 'remove', id: btn.dataset.remove, by: currentUserId() }) });
          renderBucket(json.items);
          setStatus('');
        } catch (e) { setStatus(e.message, 'err'); }
      });
    });
  }

  async function initBucket() {
    const listEl = $('bucketList');
    if (!listEl) return;
    const input = $('bucketInput');
    const addBtn = $('bucketAddBtn');

    const cached = cacheRead('bucket');
    if (cached && Array.isArray(cached.items)) renderBucket(cached.items);

    const add = async () => {
      const text = (input?.value || '').trim();
      if (!text) { input?.focus(); return; }
      addBtn.disabled = true;
      setStatus('Adding…');
      try {
        const json = await api('/api/bucket-list', { method: 'POST', body: JSON.stringify({ action: 'add', text, addedBy: currentUserId() }) });
        input.value = '';
        renderBucket(json.items);
        setStatus('');
      } catch (e) { setStatus(e.message, 'err'); }
      finally { addBtn.disabled = false; }
    };

    addBtn?.addEventListener('click', add);
    input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });

    try {
      const json = await api('/api/bucket-list');
      await usersReady;
      renderBucket(json.items);
    } catch (e) {
      setStatus('Could not load the bucket list. ' + e.message, 'err');
      if (!cached) renderBucket([]);
    }
  }

  // ---------------------------
  // To-do list
  // ---------------------------
  function renderTodo(items) {
    const listEl = $('todoList');
    if (!listEl) return;
    const list = Array.isArray(items) ? items : [];
    cacheWrite('todo', { items: list });
    const done = list.filter(i => i.done).length;

    const count = $('todoCount');
    const bar = $('todoProgress');
    if (count) count.textContent = `${done} of ${list.length} done`;
    if (bar) bar.style.width = list.length ? `${Math.round((done / list.length) * 100)}%` : '0%';

    const empty = $('todoEmpty');
    if (empty) empty.hidden = list.length !== 0;

    const sorted = [...list.filter(i => !i.done), ...list.filter(i => i.done)];
    listEl.innerHTML = sorted.map(item => `
      <div class="list-item ${item.done ? 'done' : ''}">
        <button class="tick" type="button" data-toggle="${esc(item.id)}" aria-label="${item.done ? 'Mark not done' : 'Mark done'}">${item.done ? '✓' : ''}</button>
        <div class="item-info">
          <span class="item-title">${esc(item.text)}</span>
          ${item.date ? `<span class="item-meta">📅 ${esc(formatDate(item.date))}${item.startTime ? ' · ' + esc(item.startTime + (item.endTime ? '–' + item.endTime : '')) : ''}</span>` : ''}
          ${addedByLine(item.addedBy)}
        </div>
        <button class="btn btn-danger btn-small" type="button" data-remove="${esc(item.id)}">Remove</button>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-toggle]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const item = list.find(i => i.id === btn.dataset.toggle);
        if (!item) return;
        try {
          setStatus('Saving…');
          const json = await api('/api/todo-list', { method: 'POST', body: JSON.stringify({ action: 'toggle', id: item.id, done: !item.done, by: currentUserId() }) });
          renderTodo(json.items);
          setStatus('');
        } catch (e) { setStatus(e.message, 'err'); }
      });
    });
    listEl.querySelectorAll('[data-remove]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          setStatus('Saving…');
          const json = await api('/api/todo-list', { method: 'POST', body: JSON.stringify({ action: 'remove', id: btn.dataset.remove, by: currentUserId() }) });
          renderTodo(json.items);
          setStatus('');
        } catch (e) { setStatus(e.message, 'err'); }
      });
    });
  }

  async function initTodo() {
    const listEl = $('todoList');
    if (!listEl) return;
    const input = $('todoInput');
    const addBtn = $('todoAddBtn');

    const cached = cacheRead('todo');
    if (cached && Array.isArray(cached.items)) renderTodo(cached.items);

    const add = async () => {
      const text = (input?.value || '').trim();
      if (!text) { input?.focus(); return; }
      const date = $('todoDate')?.value || '';
      const startTime = ($('todoStartTime')?.value || '').trim();
      const endTime = ($('todoEndTime')?.value || '').trim();
      if (startTime && endTime && endTime <= startTime) { setStatus('End time must be after start time.', 'err'); return; }
      addBtn.disabled = true;
      setStatus('Adding…');
      try {
        const json = await api('/api/todo-list', { method: 'POST', body: JSON.stringify({ action: 'add', text, addedBy: currentUserId(), date, startTime, endTime }) });
        input.value = '';
        if ($('todoDate')) $('todoDate').value = '';
        if ($('todoStartTime')) $('todoStartTime').value = '';
        if ($('todoEndTime')) $('todoEndTime').value = '';
        renderTodo(json.items);
        setStatus('');
      } catch (e) { setStatus(e.message, 'err'); }
      finally { addBtn.disabled = false; }
    };

    addBtn?.addEventListener('click', add);
    input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });

    try {
      const json = await api('/api/todo-list');
      await usersReady;
      renderTodo(json.items);
    } catch (e) {
      setStatus('Could not load the to-do list. ' + e.message, 'err');
      if (!cached) renderTodo([]);
    }
  }

  // ---------------------------
  // Calendar
  // ---------------------------
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  let calMonth = new Date();
  calMonth.setDate(1);
  let calEvents = [];
  let unavailEntries = [];
  let calTodos = [];
  let editingEventId = null;

  const evStart = (ev) => ev.startTime || ev.time || '';
  const evTimeLabel = (ev) => {
    const start = evStart(ev);
    if (!start) return '';
    return ev.endTime ? start + '–' + ev.endTime : start;
  };

  function dateISO(y, m, d) {
    return y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }

  const REPEAT_LABELS = { '2days': 'every 2 days', '3days': 'every 3 days', '4days': 'every 4 days', weekly: 'every week', fortnightly: 'every 2 weeks', monthly: 'every month', yearly: 'every year' };
  function expandEvents(events, fromISO, toISO) {
    const out = [];
    for (const ev of events) {
      if (!ev.repeat) {
        if (ev.date >= fromISO && ev.date <= toISO) out.push(ev);
        continue;
      }
      const until = ev.repeatUntil && ev.repeatUntil < toISO ? ev.repeatUntil : toISO;
      let [y, m, d] = ev.date.split('-').map(Number);
      for (let i = 0; i < 400; i++) {
        const iso = dateISO(y, m - 1, d);
        if (iso > until) break;
        if (iso >= fromISO) out.push({ ...ev, date: iso, seriesDate: ev.date });
        if (ev.repeat === 'monthly' || ev.repeat === 'yearly') {
          if (ev.repeat === 'monthly') { m += 1; if (m > 12) { m = 1; y += 1; } }
          else { y += 1; }
          const dim = new Date(y, m, 0).getDate();
          d = Math.min(Number(ev.date.split('-')[2]), dim);
        } else {
          const step = { '2days': 2, '3days': 3, '4days': 4, weekly: 7, fortnightly: 14 }[ev.repeat] || 7;
          const dt = new Date(Date.UTC(y, m - 1, d + step));
          y = dt.getUTCFullYear(); m = dt.getUTCMonth() + 1; d = dt.getUTCDate();
        }
      }
    }
    return out;
  }

  function renderCalendar() {
    const grid = $('calGrid');
    const monthLabel = $('monthLabel');
    const weekdaysEl = $('calWeekdays');
    if (!grid || !monthLabel) return;

    if (weekdaysEl && !weekdaysEl.dataset.ready) {
      weekdaysEl.innerHTML = WEEKDAYS.map(w => `<div class="cal-weekday">${w}</div>`).join('');
      weekdaysEl.dataset.ready = '1';
    }

    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    monthLabel.textContent = calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

    const first = new Date(year, month, 1);
    const startDay = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();
    const totalCells = Math.ceil((startDay + daysInMonth) / 7) * 7;

    const gridStart = dateISO(new Date(year, month, 1 - startDay).getFullYear(), new Date(year, month, 1 - startDay).getMonth(), new Date(year, month, 1 - startDay).getDate());
    const gridEndDate = new Date(year, month, 1 - startDay + totalCells - 1);
    const gridEnd = dateISO(gridEndDate.getFullYear(), gridEndDate.getMonth(), gridEndDate.getDate());
    const byDate = {};
    for (const ev of expandEvents(calEvents, gridStart, gridEnd)) (byDate[ev.date] = byDate[ev.date] || []).push(ev);
    const unavailByDate = {};
    for (const entry of unavailEntries) (unavailByDate[entry.date] = unavailByDate[entry.date] || []).push(entry);
    const todosByDate = {};
    for (const todo of calTodos) if (todo.date && !todo.done) (todosByDate[todo.date] = todosByDate[todo.date] || []).push(todo);
    for (const k of Object.keys(byDate)) {
      byDate[k].sort((a, b) => (evStart(a) || '99:99').localeCompare(evStart(b) || '99:99') || a.title.localeCompare(b.title));
    }

    const today = todayISO();
    let html = '';
    for (let i = 0; i < totalCells; i++) {
      const dayNum = i - startDay + 1;
      let cy = year, cm = month, cd = dayNum, muted = false;
      if (dayNum < 1) { muted = true; const pm = new Date(year, month, 0); cy = pm.getFullYear(); cm = pm.getMonth(); cd = prevMonthDays + dayNum; }
      else if (dayNum > daysInMonth) { muted = true; const nm = new Date(year, month + 1, 1); cy = nm.getFullYear(); cm = nm.getMonth(); cd = dayNum - daysInMonth; }
      const iso = dateISO(cy, cm, cd);
      const dayEvents = byDate[iso] || [];
      const dayUnavail = unavailByDate[iso] || [];
      const dayTodos = todosByDate[iso] || [];
      const isToday = iso === today;
      const shown = dayEvents.slice(0, 2);
      const more = dayEvents.length - shown.length;

      html += `<div class="cal-day ${muted ? 'muted' : ''} ${isToday ? 'today' : ''}" data-date="${iso}" role="button" tabindex="0" aria-label="Open ${iso}">
        <div class="cal-day-head">
          <span class="cal-day-num">${cd}</span>
          ${isToday ? '<span class="cal-today-tag">Today</span>' : ''}
        </div>
        ${shown.map(ev => `<div class="cal-event" data-event-id="${esc(ev.id)}">
          <span class="cal-event-title">${ev.addedBy ? avatarBadge(ev.addedBy, 'mini-pfp-tiny') + ' ' : ''}${ev.repeat ? '🔁 ' : ''}${esc(ev.title)}</span>
          ${evTimeLabel(ev) ? `<span class="cal-event-time">${esc(evTimeLabel(ev))}</span>` : ''}
        </div>`).join('')}
        ${more > 0 ? `<div class="cal-event-more">+${more} more</div>` : ''}
        ${dayTodos.map(todo => `<div class="cal-todo" data-todo-id="${esc(todo.id)}" title="To-do: ${esc(todo.text)}">✅ ${esc(todo.text)}${todo.startTime ? ` <span class="cal-event-time">${esc(todo.startTime + (todo.endTime ? '–' + todo.endTime : ''))}</span>` : ''}</div>`).join('')}
        ${dayUnavail.map(entry => `<div class="cal-unavail" title="${esc(userName(entry.user))} is unavailable">🚫 ${avatarBadge(entry.user, 'mini-pfp-tiny')} ${esc(userName(entry.user))}</div>`).join('')}
      </div>`;
    }
    grid.innerHTML = html;
  }

  function renderAgenda() {
    const list = $('agendaList');
    if (!list) return;
    const today = todayISO();
    const todoAsEvents = calTodos
      .filter(todo => todo.date && !todo.done)
      .map(todo => ({ id: 'todo-' + todo.id, title: '✅ ' + todo.text, date: todo.date, startTime: todo.startTime, endTime: todo.endTime, notes: 'To-do', addedBy: todo.addedBy, isTodo: true }));
    const horizonDate = new Date(today + 'T00:00:00');
    horizonDate.setDate(horizonDate.getDate() + 120);
    const horizon = dateISO(horizonDate.getFullYear(), horizonDate.getMonth(), horizonDate.getDate());
    const upcoming = [...expandEvents(calEvents, today, horizon), ...todoAsEvents]
      .filter(ev => ev.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || (evStart(a) || '99:99').localeCompare(evStart(b) || '99:99') || a.title.localeCompare(b.title))
      .slice(0, 20);

    const empty = $('agendaEmpty');
    if (empty) empty.hidden = upcoming.length !== 0;

    list.innerHTML = upcoming.map(ev => {
      const d = new Date(ev.date + 'T00:00:00');
      const mon = d.toLocaleDateString(undefined, { month: 'short' });
      const day = d.getDate();
      const meta = [formatDate(ev.date), evTimeLabel(ev), ev.repeat ? '🔁 ' + REPEAT_LABELS[ev.repeat] : '', ev.notes].filter(Boolean).join(' · ');
      return `<div class="agenda-item">
        <div class="agenda-date"><span class="mon">${esc(mon)}</span><span class="day">${day}</span></div>
        <div class="agenda-body">
          <div class="agenda-title">${esc(ev.title)}</div>
          <div class="agenda-meta">${esc(meta)}${ev.addedBy ? ` · <span class="byline">${avatarBadge(ev.addedBy, 'mini-pfp-tiny')} added by ${esc(userName(ev.addedBy))}</span>` : ''}</div>
        </div>
        <div class="agenda-actions">
          ${ev.isTodo
            ? '<a class="btn btn-secondary btn-small" href="todo.html">To-do list</a>'
            : `<button class="btn btn-secondary btn-small" type="button" data-edit-event="${esc(ev.id)}">Edit</button>`}
        </div>
      </div>`;
    }).join('');
  }

  function renderCalendarAll() {
    cacheWrite('calendar', { events: calEvents, entries: unavailEntries, items: calTodos });
    renderCalendar();
    renderAgenda();
  }

  function openEventModal(date, eventId) {
    const modal = $('eventModal');
    if (!modal) return;
    const ev = eventId ? calEvents.find(e => e.id === eventId) : null;
    editingEventId = ev ? ev.id : null;

    $('eventModalTitle').textContent = ev ? 'Edit event' : 'Add event';
    $('eventModalSub').textContent = ev ? 'Update this shared event.' : 'Add a shared event for the group.';
    $('eventTitle').value = ev ? ev.title : '';
    $('eventDate').value = ev ? ev.date : (date || todayISO());
    $('eventStartTime').value = ev ? evStart(ev) : '';
    $('eventEndTime').value = ev ? (ev.endTime || '') : '';
    $('eventNotes').value = ev ? (ev.notes || '') : '';
    if ($('eventRepeat')) {
      $('eventRepeat').value = ev && ev.repeat ? ev.repeat : '';
      $('eventRepeatUntil').value = ev ? (ev.repeatUntil || '') : '';
      $('eventRepeatUntilField').hidden = !$('eventRepeat').value;
      $('eventRepeat').onchange = () => { $('eventRepeatUntilField').hidden = !$('eventRepeat').value; };
    }
    $('deleteEventBtn').style.display = ev ? 'inline-flex' : 'none';

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(() => $('eventTitle')?.focus(), 30);
  }

  function closeEventModal() {
    const modal = $('eventModal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    editingEventId = null;
  }

  async function saveEventFromModal() {
    const title = ($('eventTitle')?.value || '').trim();
    const date = $('eventDate')?.value || '';
    const startTime = ($('eventStartTime')?.value || '').trim();
    const endTime = ($('eventEndTime')?.value || '').trim();
    const notes = ($('eventNotes')?.value || '').trim();
    const repeat = $('eventRepeat')?.value || '';
    const repeatUntil = repeat ? ($('eventRepeatUntil')?.value || '') : '';
    if (repeatUntil && repeatUntil < date) { setStatus('Repeat-until date must be after the event date.', 'err'); return; }
    if (!title) { $('eventTitle')?.focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { $('eventDate')?.focus(); return; }
    if (startTime && endTime && endTime <= startTime) { setStatus('End time must be after start time.', 'err'); $('eventEndTime')?.focus(); return; }

    const saveBtn = $('saveEventBtn');
    saveBtn.disabled = true;
    setStatus('Saving…');
    try {
      const action = editingEventId ? 'update' : 'add';
      const payload = { action, title, date, startTime, endTime, notes, repeat, repeatUntil, addedBy: currentUserId() };
      if (editingEventId) payload.id = editingEventId;
      const json = await api('/api/calendar', { method: 'POST', body: JSON.stringify(payload) });
      calEvents = Array.isArray(json.events) ? json.events : calEvents;
      closeEventModal();
      renderCalendarAll();
      setStatus('');
    } catch (e) {
      setStatus(e.message, 'err');
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function deleteEventFromModal() {
    if (!editingEventId) return;
    const ev = calEvents.find(e => e.id === editingEventId);
    if (ev && ev.repeat) {
      const ok = await window.siteDialog.confirm('This event repeats ' + REPEAT_LABELS[ev.repeat] + '. Deleting removes the whole series, every occurrence.', { title: 'Delete repeating event?', okLabel: 'Delete series', danger: true });
      if (!ok) return;
    }
    const btn = $('deleteEventBtn');
    btn.disabled = true;
    setStatus('Deleting…');
    try {
      const json = await api('/api/calendar', { method: 'POST', body: JSON.stringify({ action: 'remove', id: editingEventId }) });
      calEvents = Array.isArray(json.events) ? json.events : calEvents;
      closeEventModal();
      renderCalendarAll();
      setStatus('');
    } catch (e) {
      setStatus(e.message, 'err');
    } finally {
      btn.disabled = false;
    }
  }

  function renderUnavailPanel() {
    const list = $('unavailList');
    if (!list) return;
    const me = currentUserId();
    const today = todayISO();
    const mine = unavailEntries
      .filter(entry => entry.user === me && entry.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date));

    const empty = $('unavailEmpty');
    if (empty) empty.hidden = mine.length !== 0;

    list.innerHTML = mine.map(entry => `
      <div class="list-item">
        <div class="item-info">
          <span class="item-title">🚫 ${esc(formatDate(entry.date))}</span>
        </div>
        <button class="btn btn-danger btn-small" type="button" data-remove-unavail="${esc(entry.id)}">Remove</button>
      </div>
    `).join('');

    list.querySelectorAll('[data-remove-unavail]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          setStatus('Saving…');
          const json = await api('/api/unavailability', { method: 'POST', body: JSON.stringify({ action: 'remove', id: btn.dataset.removeUnavail }) });
          unavailEntries = Array.isArray(json.entries) ? json.entries : unavailEntries;
          renderCalendarAll();
          renderUnavailPanel();
          setStatus('');
        } catch (e) { setStatus(e.message, 'err'); }
      });
    });
  }

  async function initCalendar() {
    const grid = $('calGrid');
    if (!grid) return;

    const cached = cacheRead('calendar');
    if (cached) {
      if (Array.isArray(cached.events)) calEvents = cached.events;
      if (Array.isArray(cached.entries)) unavailEntries = cached.entries;
      if (Array.isArray(cached.items)) calTodos = cached.items;
    }

    $('prevMonth')?.addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth() - 1); renderCalendar(); });
    $('nextMonth')?.addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth() + 1); renderCalendar(); });
    $('todayBtn')?.addEventListener('click', () => { calMonth = new Date(); calMonth.setDate(1); renderCalendar(); });
    $('addEventBtn')?.addEventListener('click', () => openEventModal(todayISO(), null));
    if ($('feedLink')) {
      api('/api/feed-link')
        .then(json => { if (json.url) $('feedLink').value = json.url; })
        .catch(() => { $('feedLink').value = 'Could not load the link — refresh to try again.'; });
      $('copyFeedLink')?.addEventListener('click', async () => {
        const input = $('feedLink');
        try {
          await navigator.clipboard.writeText(input.value);
          $('copyFeedLink').textContent = 'Copied ✓';
          setTimeout(() => { $('copyFeedLink').textContent = 'Copy link'; }, 2000);
        } catch {
          input.select();
          document.execCommand && document.execCommand('copy');
        }
      });
    }

    grid.addEventListener('click', (e) => {
      if (e.target.closest('[data-todo-id]')) { window.location.href = 'todo.html'; return; }
      const eventEl = e.target.closest('[data-event-id]');
      if (eventEl) { openEventModal(null, eventEl.getAttribute('data-event-id')); return; }
      const dayEl = e.target.closest('[data-date]');
      if (dayEl) openEventModal(dayEl.getAttribute('data-date'), null);
    });
    grid.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const dayEl = e.target.closest('[data-date]');
      if (!dayEl) return;
      e.preventDefault();
      openEventModal(dayEl.getAttribute('data-date'), null);
    });

    $('agendaList')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-edit-event]');
      if (btn) openEventModal(null, btn.getAttribute('data-edit-event'));
    });

    $('eventModalBackdrop')?.addEventListener('click', closeEventModal);
    $('cancelEventBtn')?.addEventListener('click', closeEventModal);
    $('saveEventBtn')?.addEventListener('click', saveEventFromModal);
    $('deleteEventBtn')?.addEventListener('click', deleteEventFromModal);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeEventModal(); });

    const unavailDate = $('unavailDate');
    if (unavailDate && !unavailDate.value) unavailDate.value = todayISO();
    $('unavailAddBtn')?.addEventListener('click', async () => {
      const date = unavailDate?.value || '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { unavailDate?.focus(); return; }
      const btn = $('unavailAddBtn');
      btn.disabled = true;
      setStatus('Saving…');
      try {
        const json = await api('/api/unavailability', { method: 'POST', body: JSON.stringify({ action: 'add', user: currentUserId(), date }) });
        unavailEntries = Array.isArray(json.entries) ? json.entries : unavailEntries;
        renderCalendarAll();
        renderUnavailPanel();
        setStatus('');
      } catch (e) { setStatus(e.message, 'err'); }
      finally { btn.disabled = false; }
    });

    renderCalendarAll();
    renderUnavailPanel();
    try {
      const [calJson, unavailJson, todoJson] = await Promise.all([
        api('/api/calendar'),
        api('/api/unavailability').catch(() => ({ entries: [] })),
        api('/api/todo-list').catch(() => ({ items: [] }))
      ]);
      calEvents = Array.isArray(calJson.events) ? calJson.events : [];
      unavailEntries = Array.isArray(unavailJson.entries) ? unavailJson.entries : [];
      calTodos = Array.isArray(todoJson.items) ? todoJson.items : [];
      await usersReady;
      renderCalendarAll();
      renderUnavailPanel();
    } catch (e) {
      setStatus('Could not load the calendar. ' + e.message, 'err');
    }
  }

  // ---------------------------
  // Home
  // ---------------------------
  async function initHome() {
    const cal = $('homeCalendarMeta');
    const bucket = $('homeBucketMeta');
    const todo = $('homeTodoMeta');
    if (!cal && !bucket && !todo) return;

    const paintCounts = (events, bucketItems, todoItems) => {
      const upcoming = events.filter(e => e.date >= todayISO()).length;
      if (cal) cal.textContent = upcoming + ' upcoming event' + (upcoming === 1 ? '' : 's');
      const bDone = bucketItems.filter(i => i.done).length;
      if (bucket) bucket.textContent = `${bDone} of ${bucketItems.length} done`;
      const tDone = todoItems.filter(i => i.done).length;
      if (todo) todo.textContent = `${tDone} of ${todoItems.length} done`;
    };

    // Paint last-known numbers immediately, then refresh below.
    const cb = cacheRead('bucket');
    const ct = cacheRead('todo');
    const cc = cacheRead('calendar');
    if (cb || ct || cc) {
      paintCounts(
        cc && Array.isArray(cc.events) ? cc.events : [],
        cb && Array.isArray(cb.items) ? cb.items : [],
        ct && Array.isArray(ct.items) ? ct.items : []
      );
    }

    try {
      const [calJson, bucketJson, todoJson] = await Promise.all([
        api('/api/calendar'),
        api('/api/bucket-list'),
        api('/api/todo-list')
      ]);
      const events = Array.isArray(calJson.events) ? calJson.events : [];
      const bucketItems = Array.isArray(bucketJson.items) ? bucketJson.items : [];
      const todoItems = Array.isArray(todoJson.items) ? todoJson.items : [];

      paintCounts(events, bucketItems, todoItems);
      cacheWrite('bucket', { items: bucketItems });
      cacheWrite('todo', { items: todoItems });
      const oldCal = cc && typeof cc === 'object' ? cc : {};
      cacheWrite('calendar', {
        events,
        entries: Array.isArray(oldCal.entries) ? oldCal.entries : [],
        items: Array.isArray(oldCal.items) ? oldCal.items : []
      });
    } catch (e) {
      if (cal && !cc) cal.textContent = 'Unavailable';
      if (bucket && !cb) bucket.textContent = 'Unavailable';
      if (todo && !ct) todo.textContent = 'Unavailable';
    }
  }

  // --- Activity page ---
  function formatWhen(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const now = new Date();
    const mins = Math.round((now - d) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + 'm ago';
    const hours = Math.round(mins / 60);
    if (hours < 24) return hours + 'h ago';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  async function initActivity() {
    const list = $('activityList');
    if (!list) return;
    const load = async () => {
      setStatus('Loading activity…');
      try {
        const json = await api('/api/activity');
        const entries = Array.isArray(json.entries) ? json.entries : [];
        $('activityEmpty').hidden = entries.length !== 0;
        list.innerHTML = entries.map(e => `
          <div class="list-item">
            <div class="item-info">
              <span class="item-title">${esc(e.message)}</span>
              <span class="item-meta">${esc(e.author)} · ${esc(formatWhen(e.date))}</span>
            </div>
          </div>`).join('');
        setStatus('');
      } catch (err) { setStatus(err.message, 'err'); }
    };
    $('activityRefresh')?.addEventListener('click', load);
    await load();
  }

  // --- Suggestions page ---
  async function initSuggestions() {
    const list = $('suggestionList');
    if (!list) return;
    let suggestions = [];
    const render = () => {
      $('suggestionEmpty').hidden = suggestions.length !== 0;
      const order = { new: 0, done: 1, built: 2, dismissed: 3 };
      const sorted = [...suggestions].sort((a, b) => order[a.status] - order[b.status] || (b.createdAt || '').localeCompare(a.createdAt || ''));
      list.innerHTML = sorted.map(item => {
        const statusLabel = item.status === 'done' ? '✅ Accepted' : item.status === 'built' ? '🔨 Built' : item.status === 'dismissed' ? '✕ Dismissed' : '🆕 New';
        return `<div class="list-item">
          <div class="item-info">
            <span class="item-title">${esc(item.text)}</span>
            <span class="item-meta">${esc(userName(item.by))} · ${esc(formatWhen(item.createdAt))} · ${statusLabel}</span>
          </div>
          ${currentUserId() === 'u1' ? `<div class="item-actions">
            ${item.status === 'new' ? `<button class="btn btn-secondary btn-small" type="button" data-suggestion-status="${esc(item.id)}" data-status="done">Accept</button>` : ''}
            ${item.status !== 'dismissed' ? `<button class="btn btn-secondary btn-small" type="button" data-suggestion-status="${esc(item.id)}" data-status="dismissed">Dismiss</button>` : ''}
            ${item.status !== 'new' ? `<button class="btn btn-secondary btn-small" type="button" data-suggestion-status="${esc(item.id)}" data-status="new">Reopen</button>` : ''}
            <button class="btn btn-danger btn-small" type="button" data-suggestion-remove="${esc(item.id)}">Delete</button>
          </div>` : ''}
        </div>`;
      }).join('');
      list.querySelectorAll('[data-suggestion-status]').forEach(btn => {
        btn.addEventListener('click', async () => {
          try {
            setStatus('Saving…');
            const json = await api('/api/suggestions', { method: 'POST', body: JSON.stringify({ action: 'status', id: btn.dataset.suggestionStatus, status: btn.dataset.status, by: currentUserId() }) });
            suggestions = Array.isArray(json.suggestions) ? json.suggestions : suggestions;
            render();
            setStatus('');
          } catch (e) { setStatus(e.message, 'err'); }
        });
      });
      list.querySelectorAll('[data-suggestion-remove]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const ok = await window.siteDialog.confirm('Delete this idea for good?', { title: 'Delete idea?', okLabel: 'Delete', danger: true });
          if (!ok) return;
          try {
            setStatus('Deleting…');
            const json = await api('/api/suggestions', { method: 'POST', body: JSON.stringify({ action: 'remove', id: btn.dataset.suggestionRemove, by: currentUserId() }) });
            suggestions = Array.isArray(json.suggestions) ? json.suggestions : suggestions;
            render();
            setStatus('');
          } catch (e) { setStatus(e.message, 'err'); }
        });
      });
    };
    const load = async () => {
      try {
        const json = await api('/api/suggestions');
        suggestions = Array.isArray(json.suggestions) ? json.suggestions : [];
      } catch (e) { setStatus(e.message, 'err'); }
      render();
    };
    $('suggestionAddBtn')?.addEventListener('click', async () => {
      const input = $('suggestionInput');
      const text = (input.value || '').trim();
      if (!text) { input.focus(); return; }
      try {
        setStatus('Saving…');
        const json = await api('/api/suggestions', { method: 'POST', body: JSON.stringify({ action: 'add', text, by: currentUserId() }) });
        suggestions = Array.isArray(json.suggestions) ? json.suggestions : suggestions;
        input.value = '';
        render();
        setStatus('Idea added — Luke will look it over.');
      } catch (e) { setStatus(e.message, 'err'); }
    });
    await load();
  }

  async function init() {
    const onLoginPage = !!$('userGrid');
    if (!onLoginPage && !currentUserId()) {
      window.location.replace('login.html');
      return;
    }
    renderUserChip();
    // Start the account fetch and the page's data fetches together instead
    // of waiting for one network round trip before starting the next.
    usersReady = loadUsers();
    if (onLoginPage) {
      await usersReady;
      initLogin();
      return;
    }
    initHome();
    initBucket();
    initTodo();
    initCalendar();
  initActivity();
  initSuggestions();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
