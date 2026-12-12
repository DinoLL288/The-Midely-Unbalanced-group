/**
 * The Midely Unbalanced Group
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
  // Bucket list
  // ---------------------------
  function renderBucket(items) {
    const listEl = $('bucketList');
    if (!listEl) return;
    const list = Array.isArray(items) ? items : [];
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
          const json = await api('/api/bucket-list', { method: 'POST', body: JSON.stringify({ action: 'toggle', id: item.id, done: !item.done }) });
          renderBucket(json.items);
          setStatus('');
        } catch (e) { setStatus(e.message, 'err'); }
      });
    });
    listEl.querySelectorAll('[data-remove]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          setStatus('Saving…');
          const json = await api('/api/bucket-list', { method: 'POST', body: JSON.stringify({ action: 'remove', id: btn.dataset.remove }) });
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

    const add = async () => {
      const text = (input?.value || '').trim();
      if (!text) { input?.focus(); return; }
      addBtn.disabled = true;
      setStatus('Adding…');
      try {
        const json = await api('/api/bucket-list', { method: 'POST', body: JSON.stringify({ action: 'add', text }) });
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
      renderBucket(json.items);
    } catch (e) {
      setStatus('Could not load the bucket list. ' + e.message, 'err');
      renderBucket([]);
    }
  }

  // ---------------------------
  // To-do list
  // ---------------------------
  function renderTodo(items) {
    const listEl = $('todoList');
    if (!listEl) return;
    const list = Array.isArray(items) ? items : [];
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
          const json = await api('/api/todo-list', { method: 'POST', body: JSON.stringify({ action: 'toggle', id: item.id, done: !item.done }) });
          renderTodo(json.items);
          setStatus('');
        } catch (e) { setStatus(e.message, 'err'); }
      });
    });
    listEl.querySelectorAll('[data-remove]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          setStatus('Saving…');
          const json = await api('/api/todo-list', { method: 'POST', body: JSON.stringify({ action: 'remove', id: btn.dataset.remove }) });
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

    const add = async () => {
      const text = (input?.value || '').trim();
      if (!text) { input?.focus(); return; }
      addBtn.disabled = true;
      setStatus('Adding…');
      try {
        const json = await api('/api/todo-list', { method: 'POST', body: JSON.stringify({ action: 'add', text }) });
        input.value = '';
        renderTodo(json.items);
        setStatus('');
      } catch (e) { setStatus(e.message, 'err'); }
      finally { addBtn.disabled = false; }
    };

    addBtn?.addEventListener('click', add);
    input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });

    try {
      const json = await api('/api/todo-list');
      renderTodo(json.items);
    } catch (e) {
      setStatus('Could not load the to-do list. ' + e.message, 'err');
      renderTodo([]);
    }
  }

  // ---------------------------
  // Calendar
  // ---------------------------
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  let calMonth = new Date();
  calMonth.setDate(1);
  let calEvents = [];
  let editingEventId = null;

  function dateISO(y, m, d) {
    return y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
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

    const byDate = {};
    for (const ev of calEvents) (byDate[ev.date] = byDate[ev.date] || []).push(ev);
    for (const k of Object.keys(byDate)) {
      byDate[k].sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99') || a.title.localeCompare(b.title));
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
      const isToday = iso === today;
      const shown = dayEvents.slice(0, 2);
      const more = dayEvents.length - shown.length;

      html += `<div class="cal-day ${muted ? 'muted' : ''} ${isToday ? 'today' : ''}" data-date="${iso}" role="button" tabindex="0" aria-label="Open ${iso}">
        <div class="cal-day-head">
          <span class="cal-day-num">${cd}</span>
          ${isToday ? '<span class="cal-today-tag">Today</span>' : ''}
        </div>
        ${shown.map(ev => `<div class="cal-event" data-event-id="${esc(ev.id)}">
          <span class="cal-event-title">${esc(ev.title)}</span>
          ${ev.time ? `<span class="cal-event-time">${esc(ev.time)}</span>` : ''}
        </div>`).join('')}
        ${more > 0 ? `<div class="cal-event-more">+${more} more</div>` : ''}
      </div>`;
    }
    grid.innerHTML = html;
  }

  function renderAgenda() {
    const list = $('agendaList');
    if (!list) return;
    const today = todayISO();
    const upcoming = calEvents
      .filter(ev => ev.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99:99').localeCompare(b.time || '99:99') || a.title.localeCompare(b.title))
      .slice(0, 20);

    const empty = $('agendaEmpty');
    if (empty) empty.hidden = upcoming.length !== 0;

    list.innerHTML = upcoming.map(ev => {
      const d = new Date(ev.date + 'T00:00:00');
      const mon = d.toLocaleDateString(undefined, { month: 'short' });
      const day = d.getDate();
      const meta = [formatDate(ev.date), ev.time, ev.notes].filter(Boolean).join(' · ');
      return `<div class="agenda-item">
        <div class="agenda-date"><span class="mon">${esc(mon)}</span><span class="day">${day}</span></div>
        <div class="agenda-body">
          <div class="agenda-title">${esc(ev.title)}</div>
          <div class="agenda-meta">${esc(meta)}</div>
        </div>
        <div class="agenda-actions">
          <button class="btn btn-secondary btn-small" type="button" data-edit-event="${esc(ev.id)}">Edit</button>
        </div>
      </div>`;
    }).join('');
  }

  function renderCalendarAll() { renderCalendar(); renderAgenda(); }

  function openEventModal(date, eventId) {
    const modal = $('eventModal');
    if (!modal) return;
    const ev = eventId ? calEvents.find(e => e.id === eventId) : null;
    editingEventId = ev ? ev.id : null;

    $('eventModalTitle').textContent = ev ? 'Edit event' : 'Add event';
    $('eventModalSub').textContent = ev ? 'Update this shared event.' : 'Add a shared event for the group.';
    $('eventTitle').value = ev ? ev.title : '';
    $('eventDate').value = ev ? ev.date : (date || todayISO());
    $('eventTime').value = ev ? (ev.time || '') : '';
    $('eventNotes').value = ev ? (ev.notes || '') : '';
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
    const time = ($('eventTime')?.value || '').trim();
    const notes = ($('eventNotes')?.value || '').trim();
    if (!title) { $('eventTitle')?.focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { $('eventDate')?.focus(); return; }

    const saveBtn = $('saveEventBtn');
    saveBtn.disabled = true;
    setStatus('Saving…');
    try {
      const action = editingEventId ? 'update' : 'add';
      const payload = { action, title, date, time, notes };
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

  async function initCalendar() {
    const grid = $('calGrid');
    if (!grid) return;

    $('prevMonth')?.addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth() - 1); renderCalendar(); });
    $('nextMonth')?.addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth() + 1); renderCalendar(); });
    $('todayBtn')?.addEventListener('click', () => { calMonth = new Date(); calMonth.setDate(1); renderCalendar(); });
    $('addEventBtn')?.addEventListener('click', () => openEventModal(todayISO(), null));

    grid.addEventListener('click', (e) => {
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

    renderCalendarAll();
    try {
      const json = await api('/api/calendar');
      calEvents = Array.isArray(json.events) ? json.events : [];
      renderCalendarAll();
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

    try {
      const [calJson, bucketJson, todoJson] = await Promise.all([
        api('/api/calendar'),
        api('/api/bucket-list'),
        api('/api/todo-list')
      ]);
      const events = Array.isArray(calJson.events) ? calJson.events : [];
      const bucketItems = Array.isArray(bucketJson.items) ? bucketJson.items : [];
      const todoItems = Array.isArray(todoJson.items) ? todoJson.items : [];

      const upcoming = events.filter(e => e.date >= todayISO()).length;
      if (cal) cal.textContent = upcoming + ' upcoming event' + (upcoming === 1 ? '' : 's');

      const bDone = bucketItems.filter(i => i.done).length;
      if (bucket) bucket.textContent = `${bDone} of ${bucketItems.length} done`;

      const tDone = todoItems.filter(i => i.done).length;
      if (todo) todo.textContent = `${tDone} of ${todoItems.length} done`;
    } catch (e) {
      if (cal) cal.textContent = 'Unavailable';
      if (bucket) bucket.textContent = 'Unavailable';
      if (todo) todo.textContent = 'Unavailable';
    }
  }

  function init() {
    initHome();
    initBucket();
    initTodo();
    initCalendar();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
