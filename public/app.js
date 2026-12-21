import { SECTION_KINDS, GROUP_TYPES, KIND_BADGE, kindColor, uid, parseLyrics, sectionsToSlides, flattenService, fitText, DEFAULT_THEME } from '/lib.mjs';

const root = document.getElementById('app');
const clientId = uid();
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('wp-live') : null;

const S = {
  user: null, church: { name: 'My Church' }, outputs: [], songs: [], services: [],
  svc: null, view: 'home', itemId: null, songQuery: '',
  live: { groupId: null, slideId: null, mode: 'slide' }, frozen: false, history: [], n: 0,
  wsOpen: false, online: true, saveState: 'saved', conflict: null, thumb: 220, lastSeen: 0,
};


const P = {
  plus: '<path d="M12 5v14M5 12h14"/>', pencil: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>', up: '<path d="M6 14l6-6 6 6"/>', down: '<path d="M6 10l6 6 6-6"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 4v4.5h4.5M12 8v4l3 2"/>', prev: '<path d="M18 5v14L7 12z" class="s"/>', next: '<path d="M6 5v14l11-7z" class="s"/>',
  play: '<path d="M7 4.5v15l13-7.5z" class="s"/>', display: '<rect x="3" y="4" width="18" height="12" rx="2.5"/><path d="M8 20h8M12 16v4"/>',
  music: '<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2.5"/><circle cx="17" cy="16" r="2.5"/>', users: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20a6 6 0 0 1 12 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3 6"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
};
const GLYPH = { '＋': 'plus', '✎': 'pencil', '⧉': 'copy', '✕': 'x', '🗑': 'trash', '↑': 'up', '↓': 'down', '↺': 'history', '◀': 'prev', '▶': 'next', '🖥': 'display', '♪': 'music', '👥': 'users' };
function icon(name) {
  const w = document.createElement('span'); w.style.display = 'contents';
  w.innerHTML = `<svg class="i${/class="s"/.test(P[name]) ? ' solid' : ''}" viewBox="0 0 24 24" aria-hidden="true">${P[name].replace(/ class="s"/g, '')}</svg>`;
  return w.firstChild;
}

// ---------- tiny DOM helper ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') { if (GLYPH[v]) el.append(icon(GLYPH[v])); else el.textContent = v; }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
const toast = (msg) => { const t = h('div', { class: 'toast', text: msg }); document.body.append(t); setTimeout(() => t.remove(), 2400); };

// ---------- API + offline cache ----------
const cache = {
  get: (k) => { try { return JSON.parse(localStorage.getItem('wp_' + k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('wp_' + k, JSON.stringify(v)); } catch { /* storage full */ } },
  del: (k) => localStorage.removeItem('wp_' + k),
};
async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch('/api' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  } catch {
    setOnline(false);
    throw Object.assign(new Error('offline'), { offline: true });
  }
  setOnline(true);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { status: res.status, data });
  return data;
}
function setOnline(v) { if (S.online !== v) { S.online = v; updateStatus(); if (v) retrySave(); } }
// GET that falls back to the last cached copy when offline.
async function cachedGet(path, key) {
  try { const d = await api(path); cache.set(key, d); return d; }
  catch (e) { if (e.offline) { const c = cache.get(key); if (c) return c; } throw e; }
}

// ---------- modal ----------
function modal(title, body, buttons) {
  return new Promise((resolve) => {
    const dlg = h('dialog', {}, h('div', { class: 'dlg-h', text: title }), h('div', { class: 'dlg-b' }, body), h('div', { class: 'dlg-f' }));
    let done = false;
    const close = (v) => { if (done) return; done = true; if (dlg.open) dlg.close(); dlg.remove(); resolve(v); };
    dlg.addEventListener('close', () => close(null)); // closed from outside (e.g. a choice inside the sheet)
    for (const b of buttons) {
      dlg.querySelector('.dlg-f').append(h('button', { class: 'btn ' + (b.cls || ''), text: b.label, onclick: async () => {
        if (b.action) { const r = await b.action(); if (r === false) return; close(r === undefined ? b.value : r); } else close(b.value);
      } }));
    }
    dlg.addEventListener('cancel', () => close(null));
    document.body.append(dlg); dlg.showModal();
    const first = dlg.querySelector('input,textarea,select'); if (first) first.focus();
  });
}
const confirmBox = (msg, label = 'Delete') => modal('Please confirm', h('div', { text: msg }), [{ label: 'Cancel', value: false }, { label, cls: 'danger', value: true }]);
async function promptText(title, label, value = '') {
  const inp = h('input', { type: 'text', value });
  const r = await modal(title, h('label', { class: 'f' }, label, inp), [{ label: 'Cancel', value: null }, { label: 'OK', cls: 'primary', action: () => inp.value.trim() || false }]);
  return r;
}

// ---------- helpers ----------
const groupById = (id) => S.svc && S.svc.groups.find((g) => g.id === id);
const curGroup = () => groupById(S.itemId);
const theme = () => DEFAULT_THEME;
const fmtDate = (s) => (s ? new Date(s.replace(' ', 'T') + (s.includes('T') || s.endsWith('Z') ? '' : 'Z')).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '');

// ---------- boot ----------
async function boot() {
  let st;
  try { st = await api('/status'); cache.set('status', st); }
  catch (e) { st = e.offline ? cache.get('status') : null; if (!st) { root.replaceChildren(h('div', { class: 'auth' }, h('p', { text: 'Cannot reach the server.' }))); return; } }
  S.church = st.church || S.church;
  if (st.needsSetup) return renderAuth('setup');
  if (!st.user) return renderAuth('login');
  S.user = st.user;
  await loadData();
  connectWs();
  renderMain();
  setInterval(pollRemote, 10000);
  setInterval(retrySave, 8000);
  window.addEventListener('online', retrySave);
  window.addEventListener('beforeunload', (e) => { if (S.saveState !== 'saved') { e.preventDefault(); e.returnValue = ''; } });
}

async function loadData() {
  const [songs, services, outputs] = await Promise.all([cachedGet('/songs', 'songs'), cachedGet('/services', 'services'), cachedGet('/outputs', 'outputs')]);
  S.songs = songs; S.services = services; S.outputs = outputs;
  // pre-cache every service for offline use
  if (S.online) for (const s of services.slice(0, 12)) api('/services/' + s.id).then((d) => cache.set('svc_' + s.id, d)).catch(() => {});
  const last = cache.get('open_service');
  if (last && services.some((s) => s.id === last)) { await openService(last, { quiet: true }); if (S.svc && S.itemId) S.view = 'item'; }
}

// ---------- auth screens ----------
function renderAuth(mode) {
  const setup = mode === 'setup';
  const err = h('div', { class: 'err' });
  const f = {
    church: h('input', { type: 'text', placeholder: 'Church name', value: S.church.name === 'My Church' ? '' : S.church.name }),
    name: h('input', { type: 'text', placeholder: 'Your name' }),
    email: h('input', { type: 'email', placeholder: 'Email', autocomplete: 'username' }),
    pw: h('input', { type: 'password', placeholder: setup ? 'Password (8+ characters)' : 'Password', autocomplete: setup ? 'new-password' : 'current-password' }),
  };
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    try {
      if (setup) await api('/setup', { method: 'POST', body: { churchName: f.church.value, name: f.name.value, email: f.email.value, password: f.pw.value } });
      else await api('/login', { method: 'POST', body: { email: f.email.value, password: f.pw.value } });
      location.reload();
    } catch (ex) { err.textContent = ex.offline ? 'You are offline.' : ex.message; }
  } },
  h('span', { class: 'mark' }, icon('play')),
  h('h1', { text: setup ? 'Welcome' : 'Sign in' }),
  h('p', { text: setup ? 'Create your church account. You will be the administrator and can add your team afterwards.' : S.church.name }),
  setup && f.church, setup && f.name, f.email, f.pw, err,
  h('button', { class: 'btn primary', type: 'submit', text: setup ? 'Create account' : 'Sign in' }));
  root.replaceChildren(h('div', { class: 'auth' }, form));
  f.email.focus();
}

// ---------- main render ----------
let $side, $main, $foot, $status, $liveWrap;
function renderMain() {
  const tab = (id, label) => h('button', { class: 'tab' + ((S.view === id) || (id === 'home' && S.view === 'item') ? ' on' : ''), text: label, onclick: () => { S.view = id; renderMain(); } });
  const shell = h('div', { class: 'shell' },
    (() => { $side = h('div', { class: 'side' }); return $side; })(),
    h('div', { class: 'topbar' },
      h('div', { class: 'seg' }, tab('home', 'Services'), tab('songs', 'Songs')),
      h('div', { class: 'spacer' }),
      h('span', { class: 'pill', id: 'wspill' }, h('span', { class: 'dot' }), h('span', { text: '' })),
      h('button', { class: 'btn small', onclick: showOutputs }, icon('display'), 'Output'),
      S.user.isAdmin && h('button', { class: 'btn small', onclick: showTeam }, icon('users'), 'Team'),
      h('button', { class: 'btn small', text: S.user.name, onclick: showAccount })),
    (() => { $main = h('div', { class: 'main' }); return $main; })(),
    (() => { $foot = h('div', { class: 'foot' }); return $foot; })());
  root.replaceChildren(shell);
  renderSide(); renderCenter(); renderFoot(); updateStatus(); refreshLive();
}

function updateStatus() {
  const p = document.getElementById('wspill'); if (!p) return;
  const dot = p.firstChild, txt = p.lastChild;
  const ok = S.online && S.wsOpen;
  dot.className = 'dot ' + (ok ? 'ok' : S.online ? 'warn' : 'bad');
  txt.textContent = ok ? 'Live sync on' : S.online ? 'Connecting…' : 'Offline – working from local copy';
  if ($status) $status.textContent = saveLabel();
  const fp = document.getElementById('footpill'); if (fp) { fp.firstChild.className = 'dot ' + (S.online ? 'ok' : 'bad'); fp.lastChild.textContent = S.online ? 'Online' : 'Offline'; }
}
const saveLabel = () => ({ saved: 'All changes saved', unsaved: 'Saving…', offline: 'Saved on this device — will sync when online', conflict: 'Conflict — choose a version' }[S.saveState] || '');

function renderFoot() {
  $status = h('span', { text: saveLabel() });
  const range = h('input', { type: 'range', min: 140, max: 360, value: S.thumb, oninput: (e) => { S.thumb = +e.target.value; document.documentElement.style.setProperty('--thumb', S.thumb + 'px'); fitAll(); } });
  $foot.replaceChildren(h('span', { text: 'Slide size' }), range, h('div', { class: 'spacer' }), $status,
    h('span', { class: 'pill', id: 'footpill' }, h('span', { class: 'dot ' + (S.online ? 'ok' : 'bad') }), h('span', { text: S.online ? 'Online' : 'Offline' })));
}

// ----- sidebar -----
function renderSide() {
  const svc = S.svc;
  const head = h('div', {}, h('div', { class: 'brand' }, h('span', { class: 'mark' }, icon('play')), 'Presenter'), h('div', { class: 'svc-head' },
    h('div', { class: 'eyebrow', text: svc ? (svc.date || 'Service') : 'Service' }),
    h('h3', { text: svc ? svc.title : 'No service open' }),
    svc && h('div', { class: 'svc-tools' },
      h('button', { class: 'icon', title: 'Add item', text: '＋', onclick: addItemDialog }),
      h('button', { class: 'icon', title: 'Rename service', text: '✎', onclick: renameService }),
      h('button', { class: 'icon', title: 'Version history', text: '↺', onclick: showHistory }))));
  const list = h('div', { class: 'items' });
  if (!svc) list.append(h('div', { class: 'empty', text: 'Open or create a service from the Services tab.' }));
  else {
    svc.groups.forEach((g, i) => {
      const t = GROUP_TYPES[g.type];
      const el = h('div', { class: 'item' + (S.itemId === g.id && S.view === 'item' ? ' sel' : '') + (S.live.groupId === g.id && S.live.mode === 'slide' ? ' liveitem' : ''), draggable: true, dataset: { id: g.id },
        onclick: () => { S.itemId = g.id; S.view = 'item'; renderMain(); } },
      h('span', { class: 'gdot', style: `background:${t.color}`, title: t.label }),
      h('span', { class: 't', text: g.title || t.label }), h('span', { class: 'n', text: g.slides.length }),
      h('span', { class: 'ctl' },
        h('button', { class: 'icon', text: '↑', title: 'Move up', disabled: i === 0, onclick: (e) => { e.stopPropagation(); moveGroup(i, i - 1); } }),
        h('button', { class: 'icon', text: '↓', title: 'Move down', disabled: i === svc.groups.length - 1, onclick: (e) => { e.stopPropagation(); moveGroup(i, i + 1); } }),
        h('button', { class: 'icon', text: '✕', title: 'Remove', onclick: async (e) => { e.stopPropagation(); if (await confirmBox(`Remove “${g.title || t.label}” from this service?`, 'Remove')) removeGroup(g.id); } })));
      sortable(el, list, (from, to) => moveGroup(svc.groups.findIndex((x) => x.id === from), svc.groups.findIndex((x) => x.id === to)));
      list.append(el);
    });
    list.append(h('button', { class: 'additem', onclick: addItemDialog }, icon('plus'), 'Add Item'));
  }
  $liveWrap = h('div', { class: 'liveboxwrap' },
    h('div', { class: 'livelabel' }, h('span', { text: 'Main output' }), h('span', { id: 'livepos' })),
    h('div', { class: 'screen', id: 'livescreen' }, h('span', { class: 'badge', id: 'livebadge' }), h('div', { class: 'box' }, h('div', { class: 'txt', id: 'livetxt' }))),
    h('div', { class: 'livebtns' },
      h('button', { class: 'btn', text: '◀', title: 'Previous (←)', onclick: () => step(-1) }),
      h('button', { class: 'btn', id: 'bBlank', text: 'Blank', title: 'B', onclick: () => toggleMode('blank') }),
      h('button', { class: 'btn', id: 'bLogo', text: 'Logo', title: 'L', onclick: () => toggleMode('logo') }),
      h('button', { class: 'btn', id: 'bFreeze', text: 'Freeze', title: 'F', onclick: toggleFreeze }),
      h('button', { class: 'btn', text: '▶', title: 'Next (→ / Space)', onclick: () => step(1) })),
    h('div', { class: 'nextline', id: 'nextline' }));
  $side.replaceChildren(head, list, $liveWrap);
}

// drag-reorder helper (HTML5 DnD)
let dragId = null;
function sortable(el, container, onMove) {
  el.addEventListener('dragstart', (e) => { dragId = el.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); });
  el.addEventListener('dragover', (e) => { if (dragId && dragId !== el.dataset.id && container.contains(document.querySelector(`[data-id="${dragId}"]`))) { e.preventDefault(); el.classList.add('dragover'); } });
  el.addEventListener('dragleave', () => el.classList.remove('dragover'));
  el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('dragover'); const from = dragId; dragId = null; if (from && from !== el.dataset.id) onMove(from, el.dataset.id); });
  el.addEventListener('dragend', () => { dragId = null; });
}

// ----- center -----
function renderCenter() {
  if (S.view === 'songs') return renderSongs();
  if (S.view === 'item' && curGroup()) return renderItem();
  S.view = 'home'; renderHome();
}

function renderHome() {
  const tile = (icon, label, fn) => h('button', { class: 'tile', onclick: fn }, h('span', { class: 'big', text: icon }), label);
  const banner = S.conflict ? conflictBanner() : null;
  $main.replaceChildren(...[
    banner,
    h('div', { class: 'card qs' }, h('h3', { text: 'Quick Start' }), h('div', { class: 'tiles' },
      tile('＋', 'New Service', newServiceDialog),
      tile('♪', 'Songs', () => { S.view = 'songs'; renderMain(); }),
      tile('🖥', 'Output link', showOutputs),
      S.user.isAdmin && tile('👥', 'Team', showTeam))),
    h('h3', { class: 'section', text: 'Services' }),
    S.services.length ? h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, ['Date', 'Name', 'Last modified', '', ''].map((t) => h('th', { text: t })))),
      h('tbody', {}, S.services.map((s) => h('tr', { class: 'row', onclick: async () => { await openService(s.id); S.view = 'item'; S.itemId = S.svc.groups[0] && S.svc.groups[0].id; if (!S.itemId) S.view = 'home'; renderMain(); } },
        h('td', { text: s.date || '—' }), h('td', {}, h('b', { text: s.title }), S.svc && S.svc.id === s.id && h('span', { class: 'sub', text: '  (open)' })),
        h('td', { class: 'sub', text: fmtDate(s.updatedAt) }),
        h('td', {}, h('button', { class: 'icon', title: 'Duplicate', text: '⧉', onclick: (e) => { e.stopPropagation(); duplicateService(s); } })),
        h('td', {}, h('button', { class: 'icon', title: 'Delete', text: '🗑', onclick: (e) => { e.stopPropagation(); deleteService(s); } })))))
    ) : h('div', { class: 'empty', text: 'No services yet. Create one to get started.' })].filter(Boolean));
}

function renderItem() {
  const g = curGroup(); const t = GROUP_TYPES[g.type];
  const notes = h('textarea', { class: 'notes', placeholder: 'Operator notes (never shown on any output)…', rows: 1, value: g.notes || '', onchange: (e) => { g.notes = e.target.value; touch(); } });
  const grid = h('div', { class: 'grid' });
  g.slides.forEach((s, i) => grid.append(slideCard(g, s, i)));
  grid.append(h('div', { class: 'slide add', onclick: () => editSlide(g, null) }, h('div', { class: 'sh' }, h('span', { class: 'lab', text: '.' })), h('div', { class: 'thumb' }, icon('plus'), 'Add slide')));
  $main.replaceChildren(...[
    S.conflict ? conflictBanner() : null,
    h('div', { class: 'view-head' },
      h('h2', {}, h('span', { class: 'gdot', style: `background:${t.color}` }), g.title || t.label),
      h('span', { class: 'sub', text: t.label }),
      h('button', { class: 'btn small', text: 'Rename', onclick: async () => { const v = await promptText('Rename item', 'Title', g.title); if (v) { g.title = v; touch(); renderSide(); renderCenter(); } } })),
    notes, grid].filter(Boolean));
  fitAll();
}

function slideCard(g, s, i) {
  const isSong = g.type === 'song';
  const color = isSong ? kindColor(s.kind) : '#8b93a1';
  const badge = isSong ? (KIND_BADGE[s.kind] || (/\d+/.exec(s.label) || [''])[0]) : String(i + 1);
  const card = h('div', { class: 'slide', draggable: true, dataset: { id: s.id }, style: `--ring:${color}`, onclick: () => goLive(g.id, s.id) },
    h('div', { class: 'sh', style: `color:${color}` },
      h('span', { class: 'lab', text: s.label || (g.type === 'welcome' ? 'Welcome' : `Slide ${i + 1}`) }),
      h('button', { class: 'icon', title: 'Edit', text: '✎', onclick: (e) => { e.stopPropagation(); editSlide(g, s); } }),
      h('button', { class: 'icon', title: 'Duplicate', text: '⧉', onclick: (e) => { e.stopPropagation(); g.slides.splice(i + 1, 0, { ...s, id: uid() }); touch(); renderCenter(); renderSide(); } }),
      h('button', { class: 'icon', title: 'Delete', text: '✕', onclick: (e) => { e.stopPropagation(); g.slides.splice(i, 1); touch(); renderCenter(); renderSide(); } })),
    h('div', { class: 'thumb', style: `background:${theme().bg};color:${theme().color}` },
      h('div', { class: 'box' }, h('div', { class: 'txt', text: s.text })), badge && h('span', { class: 'bdg', style: `color:${isSong ? color : '#fff'}`, text: badge })));
  if (S.live.slideId === s.id && S.live.mode !== undefined) card.classList.toggle('live', true);
  card.dataset.kindcolor = color;
  sortable(card, card.parentNode || document.body, (from, to) => {
    const a = g.slides.findIndex((x) => x.id === from), b = g.slides.findIndex((x) => x.id === to);
    if (a < 0 || b < 0) return; g.slides.splice(b, 0, g.slides.splice(a, 1)[0]); touch(); renderCenter();
  });
  return card;
}
const fitAll = () => requestAnimationFrame(() => document.querySelectorAll('.slide .thumb').forEach((t) => { const txt = t.querySelector('.txt'); if (txt) fitText(t.querySelector('.box'), txt, { min: 6, max: 60 }); }));

// ---------- songs view ----------
function renderSongs() {
  const q = S.songQuery.toLowerCase();
  const songs = S.songs.filter((s) => !q || s.title.toLowerCase().includes(q) || s.lyrics.toLowerCase().includes(q));
  const search = h('input', { type: 'search', placeholder: 'Search songs and lyrics…', value: S.songQuery, style: 'max-width:340px', oninput: (e) => { S.songQuery = e.target.value; const pos = e.target.selectionStart; renderSongs(); const i = $main.querySelector('input[type=search]'); i.focus(); i.setSelectionRange(pos, pos); } });
  $main.replaceChildren(
    h('div', { class: 'view-head' }, h('h2', { text: 'Songs' }), search, h('button', { class: 'btn primary', onclick: () => songDialog(null) }, icon('plus'), 'New song')),
    songs.length ? h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, ['Title', 'Sections', 'CCLI', '', ''].map((t) => h('th', { text: t })))),
      h('tbody', {}, songs.map((s) => h('tr', { class: 'row', onclick: () => songDialog(s) },
        h('td', {}, h('b', { text: s.title })),
        h('td', {}, h('span', { class: 'sections' }, s.sections.map((x) => h('span', { class: 'chip', style: `color:${kindColor(x.kind)}`, text: x.label })))),
        h('td', { class: 'sub', text: s.ccli }),
        h('td', {}, S.svc && h('button', { class: 'btn small', text: 'Add to service', onclick: (e) => { e.stopPropagation(); addSongToService(s); } })),
        h('td', {}, h('button', { class: 'icon', title: 'Delete', text: '🗑', onclick: async (e) => { e.stopPropagation(); if (await confirmBox(`Delete “${s.title}” from the library? Services that already use it keep their copy.`)) { await api('/songs/' + s.id, { method: 'DELETE' }); S.songs = S.songs.filter((x) => x.id !== s.id); cache.set('songs', S.songs); renderSongs(); } } })))))
    ) : h('div', { class: 'empty', text: S.songs.length ? 'No matches.' : 'No songs yet. Add your first song — just paste the lyrics.' }));
}

async function songDialog(song) {
  const f = {
    title: h('input', { type: 'text', value: song ? song.title : '', placeholder: 'Song title' }),
    ccli: h('input', { type: 'text', value: song ? song.ccli : '', placeholder: 'CCLI song number (optional)' }),
    copy: h('input', { type: 'text', value: song ? song.copyright : '', placeholder: 'Copyright line (optional)' }),
    lyrics: h('textarea', { rows: 12, placeholder: 'Paste lyrics. Separate sections with a blank line.\nStart a section with a label like “Verse 1”, “Chorus” or “Bridge”.\nWrite just “Chorus” later to repeat it.', value: song ? song.lyrics : '' }),
  };
  const summary = h('div', { class: 'sections' });
  const upd = () => { summary.replaceChildren(...parseLyrics(f.lyrics.value).map((s) => h('span', { class: 'chip', style: `color:${kindColor(s.kind)}`, text: s.label }))); };
  f.lyrics.addEventListener('input', upd); upd();
  const err = h('div', { class: 'err' });
  const body = h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(560px,86vw)' },
    h('label', { class: 'f' }, 'Title', f.title), h('div', { style: 'display:grid;grid-template-columns:1fr 2fr;gap:10px' }, h('label', { class: 'f' }, 'CCLI #', f.ccli), h('label', { class: 'f' }, 'Copyright', f.copy)),
    h('label', { class: 'f' }, 'Lyrics', f.lyrics), h('div', { class: 'sub', text: 'Detected sections:' }), summary, err);
  const btns = [{ label: 'Cancel', value: null }, { label: 'Save', cls: 'primary', action: async () => {
    const sections = parseLyrics(f.lyrics.value);
    if (!f.title.value.trim()) { err.textContent = 'Please enter a title.'; return false; }
    if (!sections.length) { err.textContent = 'Add some lyrics first.'; return false; }
    try {
      const payload = { title: f.title.value, ccli: f.ccli.value, copyright: f.copy.value, lyrics: f.lyrics.value, sections };
      const saved = song ? await api('/songs/' + song.id, { method: 'PUT', body: payload }) : await api('/songs', { method: 'POST', body: payload });
      S.songs = song ? S.songs.map((x) => (x.id === saved.id ? saved : x)) : [...S.songs, saved];
      S.songs.sort((a, b) => a.title.localeCompare(b.title)); cache.set('songs', S.songs);
      return saved;
    } catch (e) { err.textContent = e.offline ? 'You are offline — songs can be edited once you reconnect.' : e.message; return false; }
  } }];
  const r = await modal(song ? 'Edit song' : 'New song', body, btns);
  if (r) renderSongs();
}

function addSongToService(song) {
  if (!S.svc) return toast('Open a service first');
  const g = { id: uid(), type: 'song', title: song.title, songId: song.id, notes: '', slides: sectionsToSlides(song.sections) };
  S.svc.groups.push(g); touch(); S.itemId = g.id; S.view = 'item'; renderMain(); toast(`Added “${song.title}”`);
}

// ---------- service + group editing ----------
async function openService(id, { quiet } = {}) {
  let data;
  try { data = await cachedGet('/services/' + id, 'svc_' + id); }
  catch (e) { if (!quiet) toast(e.message); return; }
  const pend = cache.get('pending_' + id);
  S.svc = data; S.conflict = null; S.saveState = 'saved';
  if (pend) { // unsynced edits from a previous visit
    S.svc = { ...data, title: pend.title, date: pend.date, groups: pend.groups, version: pend.baseVersion };
    S.saveState = 'offline'; S.dirty = true; retrySave();
  }
  cache.set('open_service', id);
  S.itemId = S.svc.groups[0] ? S.svc.groups[0].id : null;
  if (S.view === 'item' && !S.itemId) S.view = 'home';
}

function touch() { // mark edited -> autosave
  S.saveState = 'unsaved'; S.dirty = true; updateStatus();
  cache.set('pending_' + S.svc.id, { title: S.svc.title, date: S.svc.date, groups: S.svc.groups, baseVersion: S.svc.version });
  clearTimeout(touch.t); touch.t = setTimeout(retrySave, 600);
}
let saving = false;
async function retrySave() {
  if (!S.svc || !S.dirty || saving || S.conflict) return;
  saving = true; const svc = S.svc;
  const snapshot = JSON.stringify([svc.title, svc.date, svc.groups]);
  try {
    const r = await api('/services/' + svc.id, { method: 'PUT', body: { title: svc.title, date: svc.date, groups: svc.groups, baseVersion: svc.version } });
    if (S.svc === svc) {
      svc.version = r.version; svc.updatedAt = r.updatedAt;
      if (snapshot === JSON.stringify([svc.title, svc.date, svc.groups])) { S.dirty = false; S.saveState = 'saved'; cache.del('pending_' + svc.id); }
      else { cache.set('pending_' + svc.id, { title: svc.title, date: svc.date, groups: svc.groups, baseVersion: svc.version }); setTimeout(retrySave, 100); }
      cache.set('svc_' + svc.id, { ...r, groups: JSON.parse(snapshot)[2], title: svc.title });
      const row = S.services.find((x) => x.id === svc.id); if (row) { row.title = svc.title; row.updatedAt = r.updatedAt; row.version = r.version; }
    }
  } catch (e) {
    if (e.status === 409) { S.conflict = e.data.current; S.saveState = 'conflict'; renderCenter(); }
    else if (e.offline) S.saveState = 'offline';
    else { S.saveState = 'offline'; toast('Could not save: ' + e.message); }
  } finally { saving = false; updateStatus(); }
}
function conflictBanner() {
  return h('div', { class: 'banner' }, h('span', { text: 'Someone else changed this service while you were editing.' }), h('div', { class: 'spacer' }),
    h('button', { class: 'btn small', text: 'Use their version', onclick: () => { cache.del('pending_' + S.svc.id); S.svc = S.conflict; S.conflict = null; S.dirty = false; S.saveState = 'saved'; renderMain(); } }),
    h('button', { class: 'btn small primary', text: 'Keep mine', onclick: () => { S.svc.version = S.conflict.version; S.conflict = null; S.saveState = 'unsaved'; renderMain(); retrySave(); } }));
}
async function pollRemote() {
  if (!S.svc || S.dirty || saving || S.conflict || document.querySelector('dialog[open]')) return;
  try {
    const d = await api('/services/' + S.svc.id);
    if (d.version > S.svc.version) { S.svc = d; cache.set('svc_' + d.id, d); if (!groupById(S.itemId)) S.itemId = d.groups[0] && d.groups[0].id; renderSide(); renderCenter(); refreshLive(); }
  } catch { /* offline */ }
}

async function newServiceDialog() {
  const title = h('input', { type: 'text', value: 'Sunday Service' });
  const next = new Date(); next.setDate(next.getDate() + ((7 - next.getDay()) % 7 || 7));
  const date = h('input', { type: 'date', value: next.toISOString().slice(0, 10) });
  const copy = h('select', {}, h('option', { value: '', text: 'Start empty' }), ...S.services.map((s) => h('option', { value: s.id, text: `Copy of “${s.title}”${s.date ? ' (' + s.date + ')' : ''}` })));
  const r = await modal('New service', h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(420px,86vw)' }, h('label', { class: 'f' }, 'Title', title), h('label', { class: 'f' }, 'Date', date), h('label', { class: 'f' }, 'Start from', copy)),
    [{ label: 'Cancel', value: null }, { label: 'Create', cls: 'primary', action: async () => { try { return await api('/services', { method: 'POST', body: { title: title.value, date: date.value, copyFrom: copy.value || undefined } }); } catch (e) { toast(e.offline ? 'You are offline.' : e.message); return false; } } }]);
  if (!r) return;
  S.services.unshift({ id: r.id, title: r.title, date: r.date, version: r.version, updatedAt: r.updatedAt }); cache.set('services', S.services);
  cache.set('svc_' + r.id, r);
  await openService(r.id); S.view = S.itemId ? 'item' : 'home'; renderMain();
}
async function duplicateService(s) {
  try { const r = await api('/services', { method: 'POST', body: { title: s.title + ' (copy)', date: '', copyFrom: s.id } }); S.services.unshift({ id: r.id, title: r.title, date: r.date, version: r.version, updatedAt: r.updatedAt }); renderCenter(); toast('Duplicated'); } catch (e) { toast(e.message); }
}
async function deleteService(s) {
  if (!(await confirmBox(`Delete the service “${s.title}”? This cannot be undone.`))) return;
  try { await api('/services/' + s.id, { method: 'DELETE' }); S.services = S.services.filter((x) => x.id !== s.id); cache.set('services', S.services); if (S.svc && S.svc.id === s.id) { S.svc = null; S.itemId = null; cache.del('open_service'); } renderMain(); } catch (e) { toast(e.message); }
}
async function renameService() { const v = await promptText('Rename service', 'Title', S.svc.title); if (v) { S.svc.title = v; touch(); renderSide(); } }
function moveGroup(a, b) { const gs = S.svc.groups; if (a < 0 || b < 0 || b >= gs.length) return; gs.splice(b, 0, gs.splice(a, 1)[0]); touch(); renderSide(); }
function removeGroup(id) {
  S.svc.groups = S.svc.groups.filter((g) => g.id !== id);
  if (S.itemId === id) { S.itemId = S.svc.groups[0] && S.svc.groups[0].id; if (!S.itemId) S.view = 'home'; }
  touch(); renderMain();
}
async function showHistory() {
  let versions; try { versions = await api('/services/' + S.svc.id + '/versions'); } catch (e) { return toast(e.offline ? 'History needs a connection.' : e.message); }
  const body = h('table', { class: 'list' }, h('tbody', {}, versions.map((v) => h('tr', {}, h('td', { text: 'v' + v.version }), h('td', { class: 'sub', text: fmtDate(v.savedAt) }), h('td', { class: 'sub', text: v.savedBy || '' }),
    h('td', {}, h('button', { class: 'btn small', text: 'Restore', onclick: async (e) => { if (!(await confirmBox('Restore this version? Your current version stays in history.', 'Restore'))) return; try { S.svc = await api(`/services/${S.svc.id}/versions/${v.id}/restore`, { method: 'POST' }); S.dirty = false; S.saveState = 'saved'; e.target.closest('dialog').close(); renderMain(); toast('Restored'); } catch (x) { toast(x.message); } } }))))));
  modal('Version history', body, [{ label: 'Close', value: null }]);
}

async function addItemDialog() {
  if (!S.svc) return;
  const q = h('input', { type: 'search', placeholder: 'Search songs…' });
  const pick = h('div', { class: 'songpick' });
  const fill = () => { const t = q.value.toLowerCase(); pick.replaceChildren(...S.songs.filter((s) => !t || s.title.toLowerCase().includes(t)).slice(0, 50).map((s) => h('div', { onclick: (e) => { e.target.closest('dialog').close(); addSongToService(s); } }, h('span', { text: s.title }), h('span', { class: 'sub', text: s.ccli })))); if (!pick.children.length) pick.append(h('div', { class: 'sub', text: S.songs.length ? 'No matches' : 'No songs in the library yet (Songs tab)' })); };
  q.addEventListener('input', fill); fill();
  const choice = (type, intro) => h('button', { class: 'btn choice', onclick: (e) => {
    e.target.closest('dialog').close();
    const t = GROUP_TYPES[type];
    const g = { id: uid(), type, title: t.label, notes: '', slides: [{ id: uid(), kind: '', label: '', text: type === 'welcome' ? 'Welcome' : '' }] };
    S.svc.groups.push(g); touch(); S.itemId = g.id; S.view = 'item'; renderMain(); if (type !== 'welcome') editSlide(g, g.slides[0]);
  } }, h('span', { class: 'gdot', style: `background:${GROUP_TYPES[type].color}` }), h('span', {}, h('b', { text: GROUP_TYPES[type].label }), h('div', { class: 'sub', text: intro })));
  modal('Add item', h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(520px,86vw)' },
    h('div', { class: 'choices' }, choice('sermon', 'Scripture, quotes, points'), choice('looping', 'Loops on click'), choice('announcements', 'Announcement slides'), choice('welcome', 'Welcome screen')),
    h('div', { class: 'sub', text: 'Or add a song from your library:' }), q, pick), [{ label: 'Close', value: null }]);
}

async function editSlide(g, s) {
  const isNew = !s;
  const slide = s || { id: uid(), kind: '', label: '', text: '' };
  const kinds = g.type === 'song' ? Object.entries(SECTION_KINDS).map(([k, v]) => [k, v.label]) : [['', 'Plain'], ['point', 'Point'], ['scripture', 'Scripture'], ['quote', 'Quote']];
  const kind = h('select', {}, kinds.map(([k, l]) => h('option', { value: k, text: l, selected: slide.kind === k })));
  const label = h('input', { type: 'text', value: slide.label, placeholder: g.type === 'song' ? 'e.g. Verse 1' : 'Optional label (operator only)' });
  const text = h('textarea', { rows: 7, value: slide.text, placeholder: 'Slide text' });
  const r = await modal(isNew ? 'Add slide' : 'Edit slide', h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(480px,86vw)' },
    h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:10px' }, h('label', { class: 'f' }, g.type === 'song' ? 'Section type' : 'Type', kind), h('label', { class: 'f' }, 'Label', label)),
    h('label', { class: 'f' }, 'Text', text)), [{ label: 'Cancel', value: null }, { label: 'Save', cls: 'primary', value: true }]);
  if (!r) return;
  Object.assign(slide, { kind: kind.value, label: label.value.trim(), text: text.value });
  if (isNew) g.slides.push(slide);
  touch(); renderCenter(); renderSide();
  if (S.live.slideId === slide.id) publish(); // fix a typo on the live slide without interruption
}

// ---------- live engine ----------
function currentRef() { return S.live.groupId && S.svc ? flattenService(S.svc.groups).find((x) => x.slide.id === S.live.slideId) : null; }
function goLive(groupId, slideId, { noHistory } = {}) {
  if (S.frozen) return toast('Output is frozen — press F to unfreeze');
  const prev = S.live.slideId;
  if (!noHistory && prev && prev !== slideId) { S.history.push({ groupId: S.live.groupId, slideId: prev }); if (S.history.length > 50) S.history.shift(); }
  S.live = { groupId, slideId, mode: 'slide' };
  publish(); refreshLive();
}
function step(d) {
  if (!S.svc) return;
  const flat = flattenService(S.svc.groups); if (!flat.length) return;
  let i = flat.findIndex((x) => x.slide.id === S.live.slideId);
  i = i < 0 ? (d > 0 ? 0 : flat.length - 1) : Math.max(0, Math.min(flat.length - 1, i + d));
  const t = flat[i];
  if (S.live.mode !== 'slide' || t.slide.id !== S.live.slideId) { goLive(t.group.id, t.slide.id); if (t.group.id !== S.itemId && S.view === 'item') { S.itemId = t.group.id; renderSide(); renderCenter(); refreshLive(); } }
}
function undoLive() { const p = S.history.pop(); if (p && groupById(p.groupId)) goLive(p.groupId, p.slideId, { noHistory: true }); }
function toggleMode(m) { if (S.frozen) return toast('Output is frozen'); S.live.mode = S.live.mode === m ? 'slide' : m; publish(); refreshLive(); }
function toggleFreeze() { S.frozen = !S.frozen; if (!S.frozen) publish(); refreshLive(); }

function payload() {
  const cur = currentRef(); const flat = S.svc ? flattenService(S.svc.groups) : [];
  const idx = flat.findIndex((x) => cur && x.slide.id === cur.slide.id); const nxt = idx >= 0 ? flat[idx + 1] : null;
  return { by: clientId, n: ++S.n, mode: S.live.mode, church: S.church.name, theme: theme(),
    slide: cur ? { text: cur.slide.text, kind: cur.slide.kind, label: cur.slide.label } : null,
    next: nxt ? { text: nxt.slide.text } : null,
    ref: S.svc && cur ? { serviceId: S.svc.id, groupId: cur.group.id, slideId: cur.slide.id } : null };
}
function publish() {
  if (S.frozen) return;
  const p = payload();
  cache.set('last_live', p);
  if (bc) bc.postMessage(p);
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify({ type: 'live', payload: p }));
}

function refreshLive() {
  const scr = document.getElementById('livescreen'); if (!scr) return;
  const cur = currentRef(); const txt = document.getElementById('livetxt');
  const badge = document.getElementById('livebadge');
  scr.style.background = S.live.mode === 'slide' && cur ? theme().bg : '#000';
  scr.style.color = theme().color;
  txt.textContent = S.live.mode === 'logo' ? S.church.name : S.live.mode === 'blank' || !cur ? '' : cur.slide.text;
  badge.textContent = S.frozen ? '❄ FROZEN' : S.live.mode === 'blank' ? 'BLANK' : S.live.mode === 'logo' ? 'LOGO' : cur ? 'LIVE' : '';
  badge.className = 'badge' + (S.frozen ? ' frozen' : '');
  fitText(scr.querySelector('.box'), txt, { min: 6, max: 60 });
  document.getElementById('bBlank').classList.toggle('active', S.live.mode === 'blank');
  document.getElementById('bLogo').classList.toggle('active', S.live.mode === 'logo');
  document.getElementById('bFreeze').classList.toggle('activew', S.frozen);
  const flat = S.svc ? flattenService(S.svc.groups) : []; const idx = flat.findIndex((x) => cur && x.slide.id === cur.slide.id);
  document.getElementById('livepos').textContent = cur ? `${idx + 1} / ${flat.length}` : '';
  const nx = idx >= 0 ? flat[idx + 1] : null;
  document.getElementById('nextline').replaceChildren(...(nx ? [h('b', { text: 'Next: ' }), nx.slide.text.split('\n')[0]] : cur ? ['End of service'] : []));
  document.querySelectorAll('.slide[data-id]').forEach((el) => {
    const on = el.dataset.id === S.live.slideId && S.live.mode === 'slide';
    el.classList.toggle('live', on);
    const sh = el.querySelector('.sh'); const c = el.dataset.kindcolor || '#8b93a1';
    if (sh) { sh.style.background = on ? c : ''; sh.style.color = on ? '#fff' : c; el.style.setProperty('--ring', c); }
  });
  document.querySelectorAll('.item[data-id]').forEach((el) => el.classList.toggle('liveitem', el.dataset.id === S.live.groupId && S.live.mode === 'slide'));
}

document.addEventListener('keydown', (e) => {
  if (!S.user || e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (e.target.tagName || '').toLowerCase();
  if (['input', 'textarea', 'select'].includes(tag) || document.querySelector('dialog[open]')) return;
  const k = e.key;
  if (['ArrowRight', 'ArrowDown', ' ', 'PageDown'].includes(k)) { e.preventDefault(); step(1); }
  else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(k)) { e.preventDefault(); step(-1); }
  else if (k === 'b' || k === 'B') toggleMode('blank');
  else if (k === 'l' || k === 'L') toggleMode('logo');
  else if (k === 'f' || k === 'F') toggleFreeze();
  else if (k === 'u' || k === 'U') undoLive();
});

// ---------- websocket ----------
let wsDelay = 1000;
function connectWs() {
  const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  S.ws = ws;
  ws.onopen = () => { S.wsOpen = true; wsDelay = 1000; updateStatus(); };
  ws.onclose = () => { S.wsOpen = false; updateStatus(); setTimeout(connectWs, wsDelay); wsDelay = Math.min(wsDelay * 2, 15000); };
  ws.onerror = () => ws.close();
  ws.onmessage = async (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.type !== 'live' || !m.payload || m.payload.by === clientId) return;
    adoptLive(m.payload);
  };
}
async function adoptLive(p) { // another operator (or this one before a reload) moved the live position
  if (S.frozen) return;
  if (p.ref && (!S.svc || S.svc.id !== p.ref.serviceId) && S.services.some((s) => s.id === p.ref.serviceId) && !S.dirty) { await openService(p.ref.serviceId); renderMain(); }
  S.live = { groupId: p.ref ? p.ref.groupId : null, slideId: p.ref ? p.ref.slideId : null, mode: p.mode || 'slide' };
  if (p.ref && S.view === 'item' && groupById(p.ref.groupId) && S.itemId !== p.ref.groupId) { S.itemId = p.ref.groupId; renderSide(); renderCenter(); }
  refreshLive();
}

// ---------- outputs / team / account ----------
function showOutputs() {
  const rows = S.outputs.map((o) => {
    const url = `${location.origin}/output/${o.token}`;
    return h('div', { style: 'display:flex;flex-direction:column;gap:6px' }, h('b', { text: o.name }),
      h('input', { type: 'text', readOnly: true, value: url, onfocus: (e) => e.target.select() }),
      h('div', { style: 'display:flex;gap:8px' },
        h('button', { class: 'btn small primary', text: 'Open on this computer', onclick: () => window.open(url, 'wp-output-' + o.id, 'popup,width=1280,height=720') }),
        h('button', { class: 'btn small', text: 'Copy link', onclick: () => { navigator.clipboard && navigator.clipboard.writeText(url); toast('Link copied'); } })),
      h('div', { class: 'sub', text: 'Open this link full screen on the projector computer. Anyone with the link can view the output, so keep it private.' }));
  });
  modal('Outputs', h('div', { style: 'display:flex;flex-direction:column;gap:14px;min-width:min(520px,86vw)' }, rows), [{ label: 'Close', value: null }]);
}
async function showTeam() {
  let users; try { users = await api('/users'); } catch (e) { return toast(e.message); }
  const name = h('input', { type: 'text', placeholder: 'Name' }), email = h('input', { type: 'email', placeholder: 'Email' }), pw = h('input', { type: 'text', placeholder: 'Temporary password (8+)' });
  const admin = h('input', { type: 'checkbox' }); const err = h('div', { class: 'err' });
  const list = h('table', { class: 'list' }, h('tbody', {}, users.map((u) => h('tr', {}, h('td', {}, h('b', { text: u.name })), h('td', { class: 'sub', text: u.email }), h('td', { class: 'sub', text: u.isAdmin ? 'Admin' : '' }),
    h('td', {}, h('button', { class: 'btn small', text: 'Reset password', onclick: async () => { const p = await promptText('Reset password', 'New temporary password (8+ characters)'); if (p) { try { await api(`/users/${u.id}/password`, { method: 'POST', body: { password: p } }); toast('Password reset'); } catch (e) { toast(e.message); } } } }))))));
  modal('Team', h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(560px,88vw)' }, list, h('b', { text: 'Add a team member' }),
    h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px' }, name, email), pw, h('label', {}, admin, ' Administrator'), err),
  [{ label: 'Close', value: null }, { label: 'Add member', cls: 'primary', action: async () => {
    try { await api('/users', { method: 'POST', body: { name: name.value, email: email.value, password: pw.value, isAdmin: admin.checked } }); toast('Member added — share the email and temporary password with them'); return true; } catch (e) { err.textContent = e.message; return false; }
  } }]);
}
function showAccount() {
  const cur = h('input', { type: 'password', placeholder: 'Current password' }), nw = h('input', { type: 'password', placeholder: 'New password (8+)' }); const err = h('div', { class: 'err' });
  modal(S.user.name, h('div', { style: 'display:flex;flex-direction:column;gap:10px;min-width:min(380px,86vw)' }, h('div', { class: 'sub', text: S.user.email }), h('b', { text: 'Change password' }), cur, nw, err),
    [{ label: 'Sign out', cls: 'danger', action: async () => { try { await api('/logout', { method: 'POST' }); } catch { /* ignore */ } cache.del('status'); location.reload(); } },
      { label: 'Close', value: null },
      { label: 'Change password', cls: 'primary', action: async () => { try { await api('/me/password', { method: 'POST', body: { current: cur.value, password: nw.value } }); toast('Password changed'); return true; } catch (e) { err.textContent = e.message; return false; } } }]);
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
boot();
