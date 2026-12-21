import { SECTION_KINDS, GROUP_TYPES, KIND_BADGE, kindColor, uid, parseLyrics, sectionsToSlides, textToSlides, flattenService, fitText, fitSlide, backdrop, splitPassage, formatRef, applyTheme, themeCss, PRESET_THEMES, FONTS, THEME_BASE, DEFAULT_THEME, resolveThemeById } from '/lib.mjs';

const root = document.getElementById('app');
const clientId = uid();
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('wp-live') : null;

const S = {
  user: null, church: { name: 'My Church', defaultTheme: 'preset:midnight' }, outputs: [], songs: [], services: [], themes: [], fonts: [], media: [], translations: [], mix: { music: 1, video: 1 }, music: null, lastFadeOut: 3, videoPaused: false, prep: null, bibleAbbr: localStorage.getItem('wp_pref_bible') || 'WEB',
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
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="14.5" cy="7.5" r="1"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M9 8h6"/>', image: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 9"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" class="s"/>', pause: '<path d="M8 5v14M16 5v14"/>', restart: '<path d="M4 12a8 8 0 1 1 2.5 5.8"/><path d="M4 18v-5h5"/>', upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', speaker: '<path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7"/>',
  warn: '<path d="M12 4l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
};
const GLYPH = { '▮': 'pause',  '＋': 'plus', '✎': 'pencil', '⧉': 'copy', '✕': 'x', '🗑': 'trash', '↑': 'up', '↓': 'down', '↺': 'history', '◀': 'prev', '▶': 'next', '🖥': 'display', '♪': 'music', '👥': 'users' };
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
const allThemes = () => [...PRESET_THEMES, ...S.themes];
const themeById = (id) => resolveThemeById(id, S.themes);
function resolveTheme(g) { return (g && themeById(g.theme)) || (S.svc && themeById(S.svc.theme)) || themeById(S.church.defaultTheme) || DEFAULT_THEME; }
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
  const [songs, services, outputs, themes, fonts, media, translations] = await Promise.all([cachedGet('/songs', 'songs'), cachedGet('/services', 'services'), cachedGet('/outputs', 'outputs'), cachedGet('/themes', 'themes'), cachedGet('/fonts', 'fonts'), cachedGet('/media', 'media'), cachedGet('/bible/translations', 'translations')]);
  S.songs = songs; S.services = services; S.outputs = outputs; S.themes = themes; S.fonts = fonts; S.media = media; S.translations = translations;
  warmFonts();
  // pre-cache every service for offline use
  if (S.online) for (const s of services.slice(0, 12)) api('/services/' + s.id).then((d) => cache.set('svc_' + s.id, d)).catch(() => {});
  const last = cache.get('open_service');
  if (last && services.some((s) => s.id === last)) { await openService(last, { quiet: true }); if (S.svc && S.itemId) S.view = 'item'; }
  prepareService();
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
      h('div', { class: 'seg' }, tab('home', 'Services'), tab('songs', 'Songs'), tab('scripture', 'Scripture'), tab('media', 'Media'), tab('themes', 'Themes')),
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
  $foot.replaceChildren(h('span', { text: 'Slide size' }), range, h('div', { class: 'spacer' }), h('span', { id: 'prep', class: 'sub' }), $status,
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
      h('button', { class: 'icon', title: 'Service theme', onclick: () => pickTheme(null) }, icon('palette')),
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
    h('div', { class: 'screen', id: 'livescreen' }, h('span', { class: 'badge', id: 'livebadge' }), h('div', { class: 'box' }, h('div', { class: 'txt', id: 'livetxt' }), h('div', { class: 'ref', id: 'liveref' })), h('div', { class: 'pmedia' })),
    h('div', { class: 'livebtns' },
      h('button', { class: 'btn', text: '◀', title: 'Previous (←)', onclick: () => step(-1) }),
      h('button', { class: 'btn', id: 'bBlank', text: 'Blank', title: 'B', onclick: () => toggleMode('blank') }),
      h('button', { class: 'btn', id: 'bLogo', text: 'Logo', title: 'L', onclick: () => toggleMode('logo') }),
      h('button', { class: 'btn', id: 'bFreeze', text: 'Freeze', title: 'F', onclick: toggleFreeze }),
      h('button', { class: 'btn', text: '▶', title: 'Next (→ / Space)', onclick: () => step(1) })),
    h('div', { class: 'vctl hidden', id: 'vctl' },
      h('button', { class: 'btn small', id: 'bPlay', onclick: toggleVideo }, icon('pause'), h('span', { id: 'bPlayT', text: 'Pause video' })),
      h('button', { class: 'btn small', onclick: () => { sendCmd('restart'); S.videoPaused = false; updateAudioUi(); } }, icon('restart'), 'Restart')),
    h('div', { class: 'nextline', id: 'nextline' }),
    h('div', { class: 'audio' },
      h('div', { class: 'arow' }, h('span', { class: 'alabel', text: 'Music' }), h('span', { class: 'atrack', id: 'atrack' }), h('button', { class: 'btn small', id: 'bMusic', onclick: toggleMusic }, icon('play'), 'Play')),
      h('label', { class: 'arow' }, h('span', { class: 'alabel', text: 'Music vol' }), h('input', { type: 'range', min: 0, max: 100, value: Math.round(S.mix.music * 100), oninput: (e) => setMix('music', e.target.value) })),
      h('label', { class: 'arow' }, h('span', { class: 'alabel', text: 'Video vol' }), h('input', { type: 'range', min: 0, max: 100, value: Math.round(S.mix.video * 100), oninput: (e) => setMix('video', e.target.value) }))));
  $side.replaceChildren(head, list, $liveWrap); updateAudioUi();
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
  if (S.view === 'themes') return renderThemes();
  if (S.view === 'scripture') return renderScripture();
  if (S.view === 'media') return renderMedia();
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
      g.type === 'song' && g.songId && h('button', { class: 'btn small', text: 'Update from song', title: 'Rebuild these slides from the library version', onclick: () => refreshFromSong(g) }),
      g.type !== 'song' && h('button', { class: 'btn small', onclick: () => scriptureDialog(g) }, icon('book'), 'Scripture'),
      g.type !== 'song' && h('button', { class: 'btn small', onclick: () => addMediaSlides(g) }, icon('image'), 'Media'),
      g.type !== 'song' && h('button', { class: 'btn small', onclick: () => pasteSlides(g) }, icon('plus'), 'Paste slides'),
      g.type !== 'song' && h('button', { class: 'btn small' + (g.music ? ' on' : ''), title: g.music ? 'Music: ' + g.music.name : 'Add background music', onclick: () => musicDialog(g) }, icon('music'), g.music ? 'Music: ' + (g.music.name || 'on') : 'Music'),
      h('button', { class: 'btn small', onclick: () => pickTheme(g) }, icon('palette'), 'Theme'),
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
      h('span', { class: 'lab', text: s.label || (s.media ? (s.media.name || (s.media.type === 'video' ? 'Video' : 'Image')) : g.type === 'welcome' ? 'Welcome' : `Slide ${i + 1}`) }),
      h('button', { class: 'icon', title: 'Edit', text: '✎', onclick: (e) => { e.stopPropagation(); editSlide(g, s); } }),
      h('button', { class: 'icon', title: 'Duplicate', text: '⧉', onclick: (e) => { e.stopPropagation(); g.slides.splice(i + 1, 0, { ...s, id: uid() }); touch(); renderCenter(); renderSide(); } }),
      h('button', { class: 'icon', title: 'Delete', text: '✕', onclick: (e) => { e.stopPropagation(); g.slides.splice(i, 1); touch(); renderCenter(); renderSide(); } })),
    h('div', { class: 'thumb' },
      s.media ? mediaThumb(s.media) : h('div', { class: 'box' }, h('div', { class: 'txt', text: s.text }), h('div', { class: 'ref', text: s.ref || '' })),
      badge && h('span', { class: 'bdg', style: `color:${isSong ? color : '#fff'}`, text: badge })));
  if (S.live.slideId === s.id && S.live.mode !== undefined) card.classList.toggle('live', true);
  const th = card.querySelector('.thumb'); th._slide = s;
  if (s.media) th.style.background = '#000'; else applyTheme(th, th.querySelector('.box'), th.querySelector('.txt'), resolveTheme(g));
  card.dataset.kindcolor = color;
  sortable(card, card.parentNode || document.body, (from, to) => {
    const a = g.slides.findIndex((x) => x.id === from), b = g.slides.findIndex((x) => x.id === to);
    if (a < 0 || b < 0) return; g.slides.splice(b, 0, g.slides.splice(a, 1)[0]); touch(); renderCenter();
  });
  return card;
}
const fitAll = () => requestAnimationFrame(() => document.querySelectorAll('.slide .thumb').forEach((t) => {
  const txt = t.querySelector('.txt'); if (!txt) return; // media slides have no text box
  const box = t.querySelector('.box'); const size = fitSlide(box, txt, t._slide || { text: txt.textContent }, { min: 6, max: 60 });
  const small = size > 0 && box.clientHeight > 0 && size / box.clientHeight < 0.085; // roughly 10+ lines: too small to read from the back
  let w = t.querySelector('.warnb');
  if (small && !w) { w = h('span', { class: 'warnb', title: 'A lot of text — it will be small on screen. Consider splitting this slide.' }, icon('warn')); t.append(w); }
  if (!small && w) w.remove();
}));
const fitPreviews = () => requestAnimationFrame(() => document.querySelectorAll('.tprev').forEach((el) => fitText(el.querySelector('.box'), el.querySelector('.txt'), { min: 6, max: 56 })));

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
    per: h('select', {}, [2, 3, 4, 5, 6, 8].map((n) => h('option', { value: n, text: n + ' lines', selected: n === ((song && song.perSlide) || 4) }))),
    lyrics: h('textarea', { rows: 11, placeholder: 'Paste lyrics. Separate sections with a blank line.\nStart a section with a label like “Verse 1”, “Chorus” or “Bridge”.\nWrite just “Chorus” later to repeat it.', value: song ? song.lyrics : '' }),
  };
  let sections = parseLyrics(f.lyrics.value);
  let arr = ((song && song.arrangement && song.arrangement.length) ? song.arrangement : sections.map((_, i) => i)).map((idx) => ({ id: uid(), idx }));
  const arrBox = h('div', { class: 'sections arr' }), palette = h('div', { class: 'sections' });
  const isIdentity = () => arr.length === sections.length && arr.every((a, i) => a.idx === i);
  const chip = (sec, extra = {}) => h('span', { class: 'chip', style: `color:${kindColor(sec.kind)}`, ...extra }, sec.label);
  function draw() {
    arrBox.replaceChildren(...arr.map((a) => {
      const sec = sections[a.idx]; if (!sec) return null;
      const el = h('span', { class: 'chip drag', draggable: true, dataset: { id: a.id }, style: `color:${kindColor(sec.kind)}`, title: 'Drag to reorder' }, sec.label,
        h('button', { class: 'chipx', type: 'button', title: 'Remove', onclick: () => { arr = arr.filter((x) => x.id !== a.id); draw(); } }, '×'));
      sortable(el, arrBox, (from, to) => { const i = arr.findIndex((x) => x.id === from), j = arr.findIndex((x) => x.id === to); arr.splice(j, 0, arr.splice(i, 1)[0]); draw(); });
      return el;
    }).filter(Boolean));
    if (!arr.length) arrBox.append(h('span', { class: 'sub', text: 'Nothing yet — tap a section below.' }));
    palette.replaceChildren(...sections.map((sec, i) => h('button', { class: 'chip add', type: 'button', style: `color:${kindColor(sec.kind)}`, title: 'Add to arrangement', onclick: () => { arr.push({ id: uid(), idx: i }); draw(); } }, '+ ' + sec.label)));
  }
  f.lyrics.addEventListener('input', () => {
    const wasIdentity = isIdentity();
    sections = parseLyrics(f.lyrics.value);
    arr = wasIdentity ? sections.map((_, i) => ({ id: uid(), idx: i })) : arr.filter((a) => a.idx < sections.length);
    draw();
  });
  draw();
  const err = h('div', { class: 'err' });
  const body = h('div', { style: 'display:flex;flex-direction:column;gap:14px;min-width:min(600px,86vw)' },
    h('label', { class: 'f' }, 'Title', f.title),
    h('div', { style: 'display:grid;grid-template-columns:1fr 2fr 1fr;gap:10px' }, h('label', { class: 'f' }, 'CCLI #', f.ccli), h('label', { class: 'f' }, 'Copyright', f.copy), h('label', { class: 'f' }, 'Per slide', f.per)),
    h('label', { class: 'f' }, 'Lyrics', f.lyrics),
    h('div', {}, h('div', { class: 'sub', style: 'margin-bottom:6px', text: 'Arrangement — the order this song plays (drag to reorder, × to remove)' }), arrBox),
    h('div', {}, h('div', { class: 'sub', style: 'margin-bottom:6px', text: 'Add a section' }), palette), err);
  const btns = [{ label: 'Cancel', value: null }, { label: 'Save', cls: 'primary', action: async () => {
    if (!f.title.value.trim()) { err.textContent = 'Please enter a title.'; return false; }
    if (!sections.length) { err.textContent = 'Add some lyrics first.'; return false; }
    if (!arr.length) { err.textContent = 'The arrangement is empty. Add at least one section.'; return false; }
    try {
      const payload = { title: f.title.value, ccli: f.ccli.value, copyright: f.copy.value, lyrics: f.lyrics.value, sections, arrangement: arr.map((a) => a.idx), perSlide: Number(f.per.value) };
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
  const g = { id: uid(), type: 'song', title: song.title, songId: song.id, notes: '', slides: sectionsToSlides(song.sections, song.perSlide || 4, song.arrangement) };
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
    S.svc = { ...data, title: pend.title, date: pend.date, groups: pend.groups, theme: pend.theme ?? data.theme, version: pend.baseVersion };
    S.saveState = 'offline'; S.dirty = true; retrySave();
  }
  cache.set('open_service', id); setTimeout(prepareService, 300);
  S.itemId = S.svc.groups[0] ? S.svc.groups[0].id : null;
  if (S.view === 'item' && !S.itemId) S.view = 'home';
}

function touch() { // mark edited -> autosave
  S.saveState = 'unsaved'; S.dirty = true; updateStatus();
  cache.set('pending_' + S.svc.id, { title: S.svc.title, date: S.svc.date, groups: S.svc.groups, theme: S.svc.theme || '', baseVersion: S.svc.version });
  clearTimeout(touch.t); touch.t = setTimeout(retrySave, 600);
  clearTimeout(touch.p); touch.p = setTimeout(prepareService, 2500);
}
let saving = false;
async function retrySave() {
  if (!S.svc || !S.dirty || saving || S.conflict) return;
  saving = true; const svc = S.svc;
  const snapshot = JSON.stringify([svc.title, svc.date, svc.groups, svc.theme]);
  try {
    const r = await api('/services/' + svc.id, { method: 'PUT', body: { title: svc.title, date: svc.date, groups: svc.groups, theme: svc.theme || '', baseVersion: svc.version } });
    if (S.svc === svc) {
      svc.version = r.version; svc.updatedAt = r.updatedAt;
      if (snapshot === JSON.stringify([svc.title, svc.date, svc.groups, svc.theme])) { S.dirty = false; S.saveState = 'saved'; cache.del('pending_' + svc.id); }
      else { cache.set('pending_' + svc.id, { title: svc.title, date: svc.date, groups: svc.groups, theme: svc.theme || '', baseVersion: svc.version }); setTimeout(retrySave, 100); }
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
  const slide = s || { id: uid(), kind: '', label: '', text: '', ref: '' };
  let body, apply;
  if (slide.media) {
    const m = slide.media;
    const label = h('input', { type: 'text', value: slide.label, placeholder: m.name || 'Optional label (operator only)' });
    const fit = h('select', {}, h('option', { value: 'contain', text: 'Fit whole picture (bars if needed)', selected: m.fit !== 'cover' }), h('option', { value: 'cover', text: 'Fill the screen (may crop)', selected: m.fit === 'cover' }));
    const loop = h('input', { type: 'checkbox', checked: !!m.loop }), mute = h('input', { type: 'checkbox', checked: !!m.mute });
    body = h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(440px,86vw)' }, h('label', { class: 'f' }, 'Label', label), h('label', { class: 'f' }, 'Size on screen', fit),
      m.type === 'video' && h('label', { class: 'chk' }, loop, ' Loop the video'), m.type === 'video' && h('label', { class: 'chk' }, mute, ' Play without sound'));
    apply = () => { slide.label = label.value.trim(); m.fit = fit.value; m.loop = loop.checked; m.mute = mute.checked; };
  } else {
    const kinds = g.type === 'song' ? Object.entries(SECTION_KINDS).map(([k, v]) => [k, v.label]) : [['', 'Plain'], ['point', 'Point'], ['scripture', 'Scripture'], ['quote', 'Quote']];
    const kind = h('select', {}, kinds.map(([k, l]) => h('option', { value: k, text: l, selected: slide.kind === k })));
    const label = h('input', { type: 'text', value: slide.label, placeholder: g.type === 'song' ? 'e.g. Verse 1' : 'Optional label (operator only)' });
    const text = h('textarea', { rows: 7, value: slide.text, placeholder: 'Slide text' });
    const ref = h('input', { type: 'text', value: slide.ref || '', placeholder: 'Reference or attribution, e.g. John 3:16 (WEB) — shown below the text' });
    body = h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(480px,86vw)' },
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:10px' }, h('label', { class: 'f' }, g.type === 'song' ? 'Section type' : 'Type', kind), h('label', { class: 'f' }, 'Label', label)),
      h('label', { class: 'f' }, 'Text', text), g.type !== 'song' && h('label', { class: 'f' }, 'Reference line (optional)', ref));
    apply = () => { Object.assign(slide, { kind: kind.value, label: label.value.trim(), text: text.value, ref: g.type === 'song' ? '' : ref.value.trim() }); };
  }
  const r = await modal(isNew ? 'Add slide' : 'Edit slide', body, [{ label: 'Cancel', value: null }, { label: 'Save', cls: 'primary', value: true }]);
  if (!r) return;
  apply();
  if (isNew) g.slides.push(slide);
  touch(); renderCenter(); renderSide();
  if (S.live.slideId === slide.id) publish(); // fix a typo on the live slide without interruption
}

// ---------- fonts (imported from Google Fonts, stored on our server) ----------
function bustFonts() { return new Promise((res) => { const l = document.getElementById('fontcss'); l.onload = l.onerror = () => res(); l.href = '/fonts.css?v=' + Date.now(); }); }
async function loadFamily(family) { try { await Promise.race([document.fonts.load(`600 40px "${family}"`), new Promise((r) => setTimeout(r, 4000))]); } catch { /* ignore */ } }
// Pre-download every imported font file so the service works offline (the service worker keeps them).
async function warmFonts() {
  if (!S.online) return;
  try { const css = await (await fetch('/fonts.css')).text(); for (const m of css.matchAll(/url\((\/fonts\/[a-f0-9]+\.woff2)\)/g)) fetch(m[1]).catch(() => {}); } catch { /* offline */ }
}
document.fonts && document.fonts.addEventListener('loadingdone', () => { if (S.user) { fitAll(); fitPreviews(); refreshLive(); } });

async function importFontDialog() {
  const name = h('input', { type: 'text', placeholder: 'e.g. Montserrat, Lora, Oswald' });
  const msg = h('div', { class: 'sub' }), err = h('div', { class: 'err' });
  return modal('Import a Google font', h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(440px,86vw)' },
    h('label', { class: 'f' }, 'Font name', name),
    h('div', { class: 'sub', text: 'Type the name exactly as it appears on fonts.google.com. The font is downloaded once and stored with your church’s data, so it works offline and on every output.' }), msg, err),
  [{ label: 'Cancel', value: null }, { label: 'Import', cls: 'primary', action: async () => {
    err.textContent = ''; if (!name.value.trim()) { err.textContent = 'Enter a font name.'; return false; }
    msg.textContent = 'Downloading…';
    try {
      const f = await api('/fonts', { method: 'POST', body: { family: name.value } });
      S.fonts.push(f); S.fonts.sort((a, b) => a.family.localeCompare(b.family)); cache.set('fonts', S.fonts);
      await bustFonts(); await loadFamily(f.family); warmFonts();
      return f;
    } catch (e) { msg.textContent = ''; err.textContent = e.offline ? 'You are offline. Fonts can be imported when you are connected.' : e.message; return false; }
  } }]);
}
async function removeFont(f) {
  if (!(await confirmBox(`Remove the font “${f.family}”? Themes that use it will show the default font instead.`, 'Remove'))) return;
  try { await api('/fonts/' + f.id, { method: 'DELETE' }); } catch (e) { return toast(e.message); }
  S.fonts = S.fonts.filter((x) => x.id !== f.id); cache.set('fonts', S.fonts); await bustFonts(); renderCenter(); fitPreviews(); refreshLive();
}

// ---------- themes ----------
function themePreview(t, text = 'Amazing grace\nhow sweet the sound') {
  const txt = h('div', { class: 'txt', text }); const box = h('div', { class: 'box' }, txt);
  const el = h('div', { class: 'screen tprev' }, box);
  applyTheme(el, box, txt, t, { video: true });
  return el;
}
function themeCard(t, { selected, onclick, badge } = {}) {
  return h('div', { class: 'tcard' + (selected ? ' sel' : ''), onclick }, themePreview(t),
    h('div', { class: 'tname' }, h('span', { text: t.name }), badge && h('span', { class: 'sub', text: badge })));
}
function pickTheme(g) {
  const cur = g ? g.theme : S.svc.theme;
  const inherited = g ? (themeById(S.svc.theme) || themeById(S.church.defaultTheme)) : themeById(S.church.defaultTheme);
  const grid = h('div', { class: 'tgrid' },
    h('div', { class: 'tcard' + (!cur ? ' sel' : ''), onclick: (e) => choose('', e) }, themePreview(inherited || DEFAULT_THEME), h('div', { class: 'tname' }, h('span', { text: g ? 'Same as service' : 'Church default' }), h('span', { class: 'sub', text: inherited ? inherited.name : '' }))),
    ...allThemes().map((t) => themeCard(t, { selected: cur === t.id, onclick: (e) => choose(t.id, e) })));
  function choose(id, e) {
    if (g) g.theme = id; else S.svc.theme = id;
    touch(); e.target.closest('dialog').close(); renderMain();
  }
  modal(g ? `Theme for “${g.title || GROUP_TYPES[g.type].label}”` : 'Theme for this service', h('div', { style: 'min-width:min(720px,88vw)' }, grid), [{ label: 'Close', value: null }]);
  fitPreviews();
}

function renderThemes() {
  const def = S.church.defaultTheme;
  $main.replaceChildren(
    h('div', { class: 'view-head' }, h('h2', { text: 'Themes' }), h('button', { class: 'btn primary', onclick: () => themeEditor(null) }, icon('plus'), 'New theme')),
    h('div', { class: 'sub', style: 'margin:-8px 0 18px', text: 'A theme controls the look of every slide. Set one as the church default, then override it for a service or a single item.' }),
    h('h3', { class: 'section', style: 'margin-top:8px', text: 'Presets' }),
    h('div', { class: 'tgrid' }, PRESET_THEMES.map((t) => themeCard(t, { badge: def === t.id ? 'Default' : '', onclick: () => themeEditor(t) }))),
    h('h3', { class: 'section', text: 'Your themes' }),
    S.themes.length ? h('div', { class: 'tgrid' }, S.themes.map((t) => themeCard(t, { badge: def === t.id ? 'Default' : '', onclick: () => themeEditor(t) })))
      : h('div', { class: 'empty', text: 'No custom themes yet. Open a preset to make your own version.' }),
    h('div', { class: 'view-head', style: 'margin-top:34px;margin-bottom:10px' }, h('h3', { class: 'section', style: 'margin:0;flex:1', text: 'Fonts' }),
      h('button', { class: 'btn small', onclick: async () => { const f = await importFontDialog(); if (f) renderCenter(); } }, icon('plus'), 'Import from Google Fonts')),
    S.fonts.length ? h('table', { class: 'list' }, h('tbody', {}, S.fonts.map((f) => h('tr', {},
      h('td', { style: `font-family:"${f.family}",system-ui;font-size:20px;font-weight:600`, text: f.family }),
      h('td', { class: 'sub', text: 'Imported from Google Fonts' }),
      h('td', { style: 'text-align:right' }, h('button', { class: 'icon', title: 'Remove', text: '🗑', onclick: () => removeFont(f) }))))))
      : h('div', { class: 'empty', text: 'Built-in fonts: Modern, Classic, Impact, Light. Import any Google font to use it in a theme.' }));
  fitPreviews();
}

async function themeEditor(base) {
  const isPreset = !!(base && base.preset);
  const editing = base && !isPreset ? base : null;
  const t = { ...THEME_BASE, ...(base || {}) };
  if (isPreset || !base) t.name = isPreset ? base.name + ' copy' : 'My theme';
  const prev = themePreview(t, 'Amazing grace\nhow sweet the sound\nThat saved a wretch like me');
  const redraw = () => { applyTheme(prev, prev.querySelector('.box'), prev.querySelector('.txt'), t, { video: true }); fitText(prev.querySelector('.box'), prev.querySelector('.txt'), { min: 6, max: 70 }); };
  const bind = (key, el, parse = (v) => v) => { el.addEventListener('input', () => { t[key] = parse(el.type === 'checkbox' ? el.checked : el.value); redraw(); sync(); }); return el; };
  const name = h('input', { type: 'text', value: t.name, oninput: (e) => { t.name = e.target.value; } });
  const type = bind('type', h('select', {}, h('option', { value: 'gradient', text: 'Gradient', selected: t.type === 'gradient' }), h('option', { value: 'solid', text: 'Solid color', selected: t.type === 'solid' }), h('option', { value: 'image', text: 'Picture', selected: t.type === 'image' }), h('option', { value: 'video', text: 'Video (MP4, loops)', selected: t.type === 'video' })));
  const c1 = bind('c1', h('input', { type: 'color', value: t.c1 })), c2 = bind('c2', h('input', { type: 'color', value: t.c2 }));
  const angle = bind('angle', h('input', { type: 'range', min: 0, max: 360, value: t.angle }), Number);
  const color = bind('color', h('input', { type: 'color', value: t.color }));
  const font = h('select', {});
  const fillFont = () => {
    const known = new Set(S.fonts.map((f) => 'gf:' + f.family));
    font.replaceChildren(...Object.entries(FONTS).map(([k, v]) => h('option', { value: k, text: v.label })),
      h('optgroup', { label: 'Google Fonts' }, ...S.fonts.map((f) => h('option', { value: 'gf:' + f.family, text: f.family })), ...(t.font.startsWith('gf:') && !known.has(t.font) ? [h('option', { value: t.font, text: t.font.slice(3) + ' (not installed)' })] : [])),
      h('option', { value: '__import', text: 'Import from Google Fonts…' }));
    font.value = t.font;
  };
  fillFont();
  font.addEventListener('change', async () => {
    if (font.value === '__import') { const f = await importFontDialog(); if (f) t.font = 'gf:' + f.family; fillFont(); }
    else t.font = font.value;
    redraw(); requestAnimationFrame(redraw);
  });
  const weight = bind('weight', h('select', {}, [[300, 'Light'], [400, 'Regular'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra bold']].map(([v, l]) => h('option', { value: v, text: l, selected: t.weight === v }))), Number);
  const upper = bind('uppercase', h('input', { type: 'checkbox', checked: t.uppercase }));
  const shadow = bind('shadow', h('input', { type: 'checkbox', checked: t.shadow }));
  const align = bind('align', h('select', {}, ['left', 'center', 'right'].map((v) => h('option', { value: v, text: v[0].toUpperCase() + v.slice(1), selected: t.align === v }))));
  const valign = bind('valign', h('select', {}, [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']].map(([v, l]) => h('option', { value: v, text: l, selected: t.valign === v }))));
  const margin = bind('margin', h('input', { type: 'range', min: 2, max: 20, value: t.margin }), Number);
  const gradOnly = [c2, angle].map((el) => el.closest ? el : el);
  const rowC2 = h('label', { class: 'f' }, 'Second color', c2), rowAngle = h('label', { class: 'f' }, 'Angle', angle);
  const imgBtn = h('button', { class: 'btn', type: 'button', onclick: async () => { const [m] = await pickMedia({ types: ['image'], multiple: false }); if (m) { t.image = m.file; imgBtn.textContent = m.name; redraw(); } } }, S.media.find((m) => m.file === t.image)?.name || (t.image ? 'Picture chosen' : 'Choose a picture…'));
  const vidBtn = h('button', { class: 'btn', type: 'button', onclick: async () => { const [m] = await pickMedia({ types: ['video'], multiple: false }); if (m) { if (!/\.(mp4|webm)$/.test(m.file)) return toast('Use an MP4 or WebM video.'); t.video = m.file; vidBtn.textContent = m.name; redraw(); } } }, S.media.find((m) => m.file === t.video)?.name || (t.video ? 'Video chosen' : 'Choose a video…'));
  const rowVid = h('label', { class: 'f' }, 'Video (plays muted, loops)', vidBtn);
  const dim = bind('dim', h('input', { type: 'range', min: 0, max: 85, value: t.dim }), Number);
  const rowImg = h('label', { class: 'f' }, 'Picture', imgBtn), rowDim = h('label', { class: 'f' }, 'Darken (keeps text readable)', dim);
  function sync() { rowC2.style.display = rowAngle.style.display = t.type === 'gradient' ? '' : 'none'; rowImg.style.display = t.type === 'image' ? '' : 'none'; rowVid.style.display = t.type === 'video' ? '' : 'none'; rowDim.style.display = t.type === 'image' || t.type === 'video' ? '' : 'none'; }
  sync(); void gradOnly;
  const err = h('div', { class: 'err' });
  const body = h('div', { class: 'ed' },
    h('div', { class: 'edprev' }, prev, h('div', { class: 'sub', style: 'margin-top:8px', text: 'Live preview' })),
    h('div', { class: 'edform' },
      h('label', { class: 'f' }, 'Name', name),
      h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Background', type), h('label', { class: 'f' }, 'Color', c1)),
      h('div', { class: 'row2' }, rowC2, rowAngle),
      h('div', { class: 'row2' }, rowImg, rowDim), rowVid,
      h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Text color', color), h('label', { class: 'f' }, 'Font', font)),
      h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Weight', weight), h('label', { class: 'f' }, 'Margin', margin)),
      h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Align', align), h('label', { class: 'f' }, 'Position', valign)),
      h('div', { class: 'row2' }, h('label', { class: 'chk' }, upper, ' ALL CAPS'), h('label', { class: 'chk' }, shadow, ' Text shadow')), err));
  const buttons = [{ label: 'Close', value: null }];
  if (editing) buttons.unshift({ label: 'Delete', cls: 'danger', action: async () => {
    if (!(await confirmBox(`Delete the theme “${editing.name}”? Services using it fall back to the church default.`))) return false;
    try { await api('/themes/' + editing.id.split(':')[1], { method: 'DELETE' }); } catch (e) { err.textContent = e.message; return false; }
    S.themes = S.themes.filter((x) => x.id !== editing.id); cache.set('themes', S.themes);
    if (S.church.defaultTheme === editing.id) S.church.defaultTheme = 'preset:midnight';
    if (S.svc && S.svc.theme === editing.id) S.svc.theme = '';
    if (S.svc) S.svc.groups.forEach((g) => { if (g.theme === editing.id) g.theme = ''; });
    return true;
  } });
  buttons.push({ label: 'Use as church default', action: async () => {
    const saved = await saveTheme(); if (!saved) return false;
    try { await api('/church', { method: 'PUT', body: { defaultTheme: saved.id } }); S.church.defaultTheme = saved.id; const st = cache.get('status'); if (st) { st.church.defaultTheme = saved.id; cache.set('status', st); } } catch (e) { err.textContent = e.message; return false; }
    return saved;
  } });
  buttons.push({ label: editing ? 'Save' : 'Save as new theme', cls: 'primary', action: async () => (await saveTheme()) || false });
  async function saveTheme() {
    if (!t.name.trim()) { err.textContent = 'Please name this theme.'; return null; }
    const payload = { ...t }; delete payload.id; delete payload.preset;
    try {
      const saved = editing ? await api('/themes/' + editing.id.split(':')[1], { method: 'PUT', body: payload }) : await api('/themes', { method: 'POST', body: payload });
      S.themes = editing ? S.themes.map((x) => (x.id === saved.id ? saved : x)) : [...S.themes, saved];
      cache.set('themes', S.themes); return saved;
    } catch (e) { err.textContent = e.offline ? 'Themes can be saved when you are back online.' : e.message; return null; }
  }
  const r = await modal(editing ? 'Edit theme' : isPreset ? 'Customize preset' : 'New theme', body, buttons);
  if (r !== null) { renderMain(); }
}
const redrawAll = () => { renderSide(); renderCenter(); refreshLive(); };

// ---------- song refresh + paste-and-go ----------
async function refreshFromSong(g) {
  const song = S.songs.find((x) => x.id === g.songId);
  if (!song) return toast('That song is no longer in the library');
  if (!(await confirmBox('Rebuild these slides from the library version? Any edits you made to this item’s slides will be replaced.', 'Rebuild'))) return;
  const oldIdx = g.slides.findIndex((x) => x.id === S.live.slideId);
  g.slides = sectionsToSlides(song.sections, song.perSlide || 4, song.arrangement); g.title = song.title;
  if (S.live.groupId === g.id) { S.live.slideId = g.slides[Math.min(Math.max(oldIdx, 0), g.slides.length - 1)].id; publish(); }
  touch(); renderMain(); toast('Slides rebuilt from the library');
}

async function pasteSlides(g) {
  const text = h('textarea', { rows: 10, placeholder: 'Paste your text here — a sermon outline, quotes, announcements…' });
  const mode = h('select', {}, h('option', { value: 'blank', text: 'New slide at each blank line' }), h('option', { value: 'line', text: 'One slide per line' }), ...[2, 3, 4].map((n) => h('option', { value: n, text: `Every ${n} lines` })));
  const count = h('div', { class: 'sub' });
  const parse = () => textToSlides(text.value, /^\d+$/.test(mode.value) ? Number(mode.value) : mode.value);
  const upd = () => { const n = parse().length; count.textContent = n ? `${n} slide${n === 1 ? '' : 's'} will be added` : ''; };
  text.addEventListener('input', upd); mode.addEventListener('change', upd);
  const r = await modal('Paste slides', h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(560px,86vw)' }, h('label', { class: 'f' }, 'Text', text), h('label', { class: 'f' }, 'Split', mode), count),
    [{ label: 'Cancel', value: null }, { label: 'Add slides', cls: 'primary', action: () => (parse().length ? true : false) }]);
  if (!r) return;
  const slides = parse();
  if (g.slides.length === 1 && !g.slides[0].text.trim()) g.slides = slides; else g.slides.push(...slides);
  touch(); renderMain(); toast(`${slides.length} slide${slides.length === 1 ? '' : 's'} added`);
}

// ---------- live engine ----------
function currentRef() { return S.live.groupId && S.svc ? flattenService(S.svc.groups).find((x) => x.slide.id === S.live.slideId) : null; }
function goLive(groupId, slideId, { noHistory } = {}) {
  if (S.frozen) return toast('Output is frozen — press F to unfreeze');
  const prev = S.live.slideId;
  if (!noHistory && prev && prev !== slideId) { S.history.push({ groupId: S.live.groupId, slideId: prev }); if (S.history.length > 50) S.history.shift(); }
  const prevGroup = S.live.groupId;
  S.live = { groupId, slideId, mode: 'slide' };
  S.videoPaused = false; syncMusicForGroup(prevGroup, groupId);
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
  return { by: clientId, n: ++S.n, mode: S.live.mode, church: S.church.name, theme: resolveTheme(cur && cur.group),
    slide: cur ? { text: cur.slide.text, kind: cur.slide.kind, label: cur.slide.label, ref: cur.slide.ref || '', media: cur.slide.media || null } : null,
    next: nxt ? { text: nxt.slide.text || (nxt.slide.media ? (nxt.slide.media.name || 'Media') : '') } : null,
    music: S.music ? { file: S.music.file, name: S.music.name || '', volume: S.music.volume, fadeIn: S.music.fadeIn, fadeOut: S.music.fadeOut } : null, musicFadeOut: S.lastFadeOut, mix: S.mix,
    ref: S.svc && cur ? { serviceId: S.svc.id, groupId: cur.group.id, slideId: cur.slide.id } : null };
}
function publish({ force } = {}) {
  if (S.frozen && !force) return;
  const p = payload();
  cache.set('last_live', p);
  if (bc) bc.postMessage(p);
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify({ type: 'live', payload: p }));
}

function refreshLive() {
  const scr = document.getElementById('livescreen'); if (!scr) return;
  const cur = currentRef(); const txt = document.getElementById('livetxt');
  const badge = document.getElementById('livebadge');
  const lt = resolveTheme(cur && cur.group);
  applyTheme(scr, scr.querySelector('.box'), txt, lt, { background: false });
  scr.style.background = S.live.mode === 'slide' && cur ? themeCss(lt).background : '#000';
  backdrop(scr, S.live.mode === 'slide' && cur && !(cur.slide.media) ? lt : null);
  const holder = scr.querySelector('.pmedia'); const box = scr.querySelector('.box'); const m = S.live.mode === 'slide' && cur && cur.slide.media;
  if (m) { if (holder.dataset.file !== m.file) { holder.replaceChildren(mediaThumb(m, { bare: true })); holder.dataset.file = m.file; } holder.style.display = 'block'; box.style.display = 'none'; scr.style.background = '#000'; }
  else { holder.style.display = 'none'; holder.dataset.file = ''; if (holder.firstChild) holder.replaceChildren(); box.style.display = ''; }
  document.getElementById('vctl').classList.toggle('hidden', !(m && m.type === 'video'));
  const shown = S.live.mode === 'logo' ? { text: S.church.name } : S.live.mode === 'blank' || !cur || m ? { text: '' } : cur.slide;
  badge.textContent = S.frozen ? '❄ FROZEN' : S.live.mode === 'blank' ? 'BLANK' : S.live.mode === 'logo' ? 'LOGO' : cur ? 'LIVE' : '';
  badge.className = 'badge' + (S.frozen ? ' frozen' : '');
  if (!m) fitSlide(box, txt, shown, { min: 6, max: 60 });
  document.getElementById('bBlank').classList.toggle('active', S.live.mode === 'blank');
  document.getElementById('bLogo').classList.toggle('active', S.live.mode === 'logo');
  document.getElementById('bFreeze').classList.toggle('activew', S.frozen);
  const flat = S.svc ? flattenService(S.svc.groups) : []; const idx = flat.findIndex((x) => cur && x.slide.id === cur.slide.id);
  document.getElementById('livepos').textContent = cur ? `${idx + 1} / ${flat.length}` : '';
  const nx = idx >= 0 ? flat[idx + 1] : null;
  document.getElementById('nextline').replaceChildren(...(nx ? [h('b', { text: 'Next: ' }), (nx.slide.text || (nx.slide.media && (nx.slide.media.name || 'Media')) || '').split('\n')[0]] : cur ? ['End of service'] : []));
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
  S.music = p.music ? { ...p.music, auto: true } : null; if (p.mix) S.mix = p.mix; if (p.musicFadeOut != null) S.lastFadeOut = p.musicFadeOut;
  if (p.ref && (!S.svc || S.svc.id !== p.ref.serviceId) && S.services.some((s) => s.id === p.ref.serviceId) && !S.dirty) { await openService(p.ref.serviceId); renderMain(); }
  S.live = { groupId: p.ref ? p.ref.groupId : null, slideId: p.ref ? p.ref.slideId : null, mode: p.mode || 'slide' };
  if (p.ref && S.view === 'item' && groupById(p.ref.groupId) && S.itemId !== p.ref.groupId) { S.itemId = p.ref.groupId; renderSide(); renderCenter(); }
  refreshLive();
}

// ---------- outputs / team / account ----------
const KIND_LABEL = { main: 'Main screen (projector)', stream: 'Stream / overflow overlay', stage: 'Stage monitor' };
const POS_PRESETS = { 'Lower third': { pos: 'bottom', band: 30, inset: 6, width: 88 }, 'Wide lower': { pos: 'bottom', band: 24, inset: 4, width: 96 }, 'Top banner': { pos: 'top', band: 24, inset: 5, width: 92 }, 'Upper third': { pos: 'top', band: 34, inset: 6, width: 88 }, 'Full frame': { pos: 'middle', band: 80, inset: 6, width: 88 } };
async function showOutputs() {
  try { S.outputs = await api('/outputs'); } catch { /* offline: use what we have */ }
  let selId = S.outputs[0] && S.outputs[0].id;
  const wrap = h('div', { class: 'outs' });
  const redraw = () => {
    const o = S.outputs.find((x) => x.id === selId) || S.outputs[0]; if (!o) return;
    const c = o.config;
    const url = `${location.origin}/output/${o.token}`;
    const save = async (patch, name) => { try { const r = await api('/outputs/' + o.id, { method: 'PUT', body: { ...(name !== undefined ? { name } : {}), config: patch } }); Object.assign(o, r); redraw(); } catch (e) { toast(e.message); } };
    const list = h('div', { class: 'olist' }, S.outputs.map((x) => h('button', { class: 'oitem' + (x.id === o.id ? ' sel' : ''), onclick: () => { selId = x.id; redraw(); } }, h('b', { text: x.name }), h('span', { class: 'sub', text: KIND_LABEL[x.config.kind].split(' (')[0] + ' · ' + x.config.ratio }))),
      h('button', { class: 'btn small', onclick: async () => { const r = await api('/outputs', { method: 'POST', body: { name: 'Output ' + (S.outputs.length + 1), config: { kind: 'stream', transparent: true } } }); S.outputs.push(r); selId = r.id; redraw(); } }, icon('plus'), 'Add output'));
    const name = h('input', { type: 'text', value: o.name, onchange: (e) => e.target.value.trim() && save({}, e.target.value.trim()) });
    const kind = h('select', { onchange: (e) => save({ kind: e.target.value, ...(e.target.value === 'stream' ? { transparent: true } : {}) }) }, Object.entries(KIND_LABEL).map(([k, l]) => h('option', { value: k, text: l, selected: c.kind === k })));
    const ratio = h('select', { onchange: (e) => save({ ratio: e.target.value }) }, ['16:9', '16:10', '4:3'].map((r) => h('option', { value: r, text: r, selected: c.ratio === r })));
    const clear = h('input', { type: 'checkbox', checked: c.transparent, onchange: (e) => save({ transparent: e.target.checked }) });
    const audio = h('input', { type: 'checkbox', checked: c.audio, onchange: (e) => save({ audio: e.target.checked }) });
    // live preview of where the text will sit
    const pv = h('div', { class: 'opv' + (c.transparent ? ' clear' : ''), style: `aspect-ratio:${c.ratio.replace(':', '/')}` }, h('div', { class: 'opv-band', style: `height:${c.band}%;width:${c.width}%;${c.pos === 'top' ? `top:${c.inset}%` : c.pos === 'bottom' ? `bottom:${c.inset}%` : 'top:50%;transform:translate(-50%,-50%)'};left:50%;${c.pos === 'middle' ? '' : 'transform:translateX(-50%)'}` }, h('span', { text: 'Amazing grace, how sweet the sound' })));
    const slider = (label, key, lo, hi) => { const out = h('span', { class: 'sub', text: c[key] + '%' }); return h('label', { class: 'f' }, h('span', { class: 'row' }, label, out), h('input', { type: 'range', min: lo, max: hi, value: c[key], oninput: (e) => { out.textContent = e.target.value + '%'; }, onchange: (e) => save({ [key]: Number(e.target.value) }) })); };
    const posSeg = h('div', { class: 'seg2' }, ['top', 'middle', 'bottom'].map((p) => h('button', { class: 'btn small' + (c.pos === p ? ' primary' : ''), text: p[0].toUpperCase() + p.slice(1), onclick: () => save({ pos: p }) })));
    const stream = c.kind === 'stream';
    wrap.replaceChildren(list, h('div', { class: 'oedit' },
      h('label', { class: 'f' }, 'Name', name), h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Type', kind), h('label', { class: 'f' }, 'Aspect ratio', ratio)),
      stream && h('label', { class: 'chk' }, clear, ' Transparent background (text only — pictures and video stay solid)'),
      c.kind !== 'stage' && h('label', { class: 'chk' }, audio, ' Plays sound (music and video) from this output'),
      c.kind === 'stage' && h('div', { class: 'sub', text: 'Shows the current slide text, the next slide and a clock. Pictures and video appear as a label.' }),
      stream && h('div', {}, h('div', { class: 'sub', style: 'margin-bottom:6px', text: 'Text position' }), h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' }, Object.entries(POS_PRESETS).map(([l, v]) => h('button', { class: 'btn small', text: l, onclick: () => save(v) }))), pv,
        h('div', { style: 'display:flex;flex-direction:column;gap:6px;margin-top:8px' }, posSeg, slider('Text area height', 'band', 15, 100), slider('Distance from edge', 'inset', 0, 30), slider('Text area width', 'width', 40, 100))),
      !stream && c.kind !== 'stage' && h('div', { class: 'sub', text: 'Pictures and video are letterboxed (black bars) when they don\u2019t match this ratio.' }),
      h('hr'), h('label', { class: 'f' }, 'Private link', h('input', { type: 'text', readOnly: true, value: url, onfocus: (e) => e.target.select() })),
      h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px' },
        h('button', { class: 'btn small primary', text: 'Open on this computer', onclick: () => window.open(url, 'wp-output-' + o.id, 'popup,width=1280,height=720') }),
        h('button', { class: 'btn small', text: 'Copy link', onclick: () => { navigator.clipboard && navigator.clipboard.writeText(url); toast('Link copied'); } }),
        h('button', { class: 'btn small', text: 'New link…', onclick: async () => { if (await confirmBox('Make a new private link? The old link stops working and anything using it (OBS, vMix, a projector) must be updated.', 'New link')) { Object.assign(o, await api(`/outputs/${o.id}/regenerate`, { method: 'POST' })); redraw(); } } }),
        S.outputs.length > 1 && h('button', { class: 'btn small danger', text: 'Delete', onclick: async () => { if (await confirmBox(`Delete “${o.name}”?`)) { await api('/outputs/' + o.id, { method: 'DELETE' }); S.outputs = S.outputs.filter((x) => x.id !== o.id); selId = S.outputs[0].id; redraw(); } } })),
      stream && h('div', { class: 'sub', text: 'In OBS or vMix add a Browser source with this link, sized to match the ratio. Anyone with the link can view the output, so keep it private.' })));
  };
  redraw();
  await modal('Outputs', wrap, [{ label: 'Done', cls: 'primary', value: null }]);
  cache.set('outputs', S.outputs);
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

// ================= Phase 3: scripture, media, music =================
const mediaUrl = (f) => '/media/' + f;
const fmtSize = (n) => (n > 1e8 ? (n / 1e9).toFixed(2) + ' GB' : n > 1e5 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');

function mediaThumb(m, { bare } = {}) {
  const wrap = h('div', { class: 'mthumb' + (bare ? ' bare' : '') });
  wrap.style.objectFit = m.fit === 'cover' ? 'cover' : 'contain';
  if (m.type === 'video') { const v = h('video', { src: mediaUrl(m.file) + '#t=0.1', preload: 'metadata', muted: true }); v.muted = true; v.style.objectFit = m.fit === 'cover' ? 'cover' : 'contain'; wrap.append(v, !bare && h('span', { class: 'vbadge' }, icon('play'))); }
  else { const i = h('img', { src: mediaUrl(m.file), alt: '', loading: 'lazy' }); i.style.objectFit = m.fit === 'cover' ? 'cover' : 'contain'; wrap.append(i); }
  return wrap;
}

// ---- upload with progress ----
function uploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/media?name=' + encodeURIComponent(file.name));
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* */ } x.status < 300 ? resolve(d) : reject(new Error(d.error || 'Upload failed')); };
    x.onerror = () => reject(new Error('Upload failed — check your connection.'));
    x.send(file);
  });
}
async function uploadFiles(files, ui) {
  const out = [];
  for (const f of files) {
    const row = h('div', { class: 'uprow' }, h('span', { text: f.name }), h('progress', { max: 1, value: 0 }));
    ui && ui.append(row);
    try { const m = await uploadFile(f, (v) => { row.querySelector('progress').value = v; }); if (!S.media.some((x) => x.id === m.id)) S.media.unshift(m); out.push(m); row.remove(); }
    catch (e) { row.replaceChildren(h('span', { class: 'bad', text: f.name + ': ' + e.message })); setTimeout(() => row.remove(), 5000); }
  }
  cache.set('media', S.media);
  return out;
}
const mediaTile = (m, { onclick, sel } = {}) => h('div', { class: 'mtile' + (sel ? ' sel' : ''), onclick },
  h('div', { class: 'mt-img' }, m.type === 'audio' ? h('div', { class: 'aicon' }, icon('music')) : mediaThumb({ file: m.file, type: m.type, fit: 'cover' }, { bare: true })),
  h('div', { class: 'mt-name', text: m.name, title: m.name }), h('div', { class: 'mt-sub', text: m.type + ' · ' + fmtSize(m.size) }));

/** Pick from the library (and upload new). Returns array of media rows. */
async function pickMedia({ types = ['image', 'video', 'audio'], multiple = true } = {}) {
  let chosen = []; const grid = h('div', { class: 'mgrid' }); const ups = h('div', { class: 'uplist' });
  const accept = { image: 'image/*', video: 'video/*', audio: 'audio/*' };
  const draw = () => {
    const items = S.media.filter((m) => types.includes(m.type));
    grid.replaceChildren(...items.map((m) => mediaTile(m, { sel: chosen.includes(m.id), onclick: () => { chosen = multiple ? (chosen.includes(m.id) ? chosen.filter((x) => x !== m.id) : [...chosen, m.id]) : [m.id]; draw(); } })));
    if (!items.length) grid.replaceChildren(h('div', { class: 'empty', text: 'Nothing here yet — upload a file.' }));
  };
  const inp = h('input', { type: 'file', multiple, accept: types.map((t) => accept[t]).join(','), class: 'hidden', onchange: async () => { const added = await uploadFiles([...inp.files], ups); added.forEach((m) => { if (!chosen.includes(m.id) && types.includes(m.type)) chosen = multiple ? [...chosen, m.id] : [m.id]; }); inp.value = ''; draw(); } });
  draw();
  const body = h('div', { class: 'picker' }, h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => inp.click() }, icon('upload'), 'Upload…'), inp, h('span', { class: 'sub', text: 'Images, ' + (types.includes('video') ? 'videos, ' : '') + 'or audio you have the rights to use.' })), ups, grid);
  const r = await modal('Choose ' + (types.length === 1 ? types[0] : 'media'), body, [{ label: 'Cancel', value: null }, { label: 'Choose', cls: 'primary', action: () => (chosen.length ? true : (toast('Pick something first'), false)) }]);
  return r ? chosen.map((id) => S.media.find((m) => m.id === id)).filter(Boolean) : [];
}

function renderMedia() {
  const ups = h('div', { class: 'uplist' });
  const inp = h('input', { type: 'file', multiple: true, accept: 'image/*,video/*,audio/*', class: 'hidden', onchange: async () => { await uploadFiles([...inp.files], ups); inp.value = ''; renderMedia(); } });
  const tiles = S.media.map((m) => mediaTile(m, { onclick: () => mediaActions(m) }));
  const zone = h('div', { class: 'dropzone', ondragover: (e) => { e.preventDefault(); zone.classList.add('over'); }, ondragleave: () => zone.classList.remove('over'), ondrop: async (e) => { e.preventDefault(); zone.classList.remove('over'); await uploadFiles([...e.dataTransfer.files], ups); renderMedia(); } },
    icon('upload'), h('span', { text: 'Drop images, videos and music here, or ' }), h('button', { class: 'btn small', onclick: () => inp.click() }, 'Choose files'), inp);
  $main.replaceChildren(h('div', { class: 'view-head' }, h('h2', { text: 'Media' }), h('span', { class: 'sub', text: S.media.length + ' files' })), zone, ups,
    tiles.length ? h('div', { class: 'mgrid' }, tiles) : h('div', { class: 'empty', text: 'No media yet.' }));
}
async function mediaActions(m) {
  const r = await modal(m.name, h('div', { class: 'mpreview' }, m.type === 'audio' ? h('audio', { src: mediaUrl(m.file), controls: true }) : m.type === 'video' ? h('video', { src: mediaUrl(m.file), controls: true }) : h('img', { src: mediaUrl(m.file) }), h('div', { class: 'sub', text: m.type + ' · ' + fmtSize(m.size) })),
    [{ label: 'Delete', cls: 'danger', value: 'del' }, { label: 'Rename', value: 'ren' }, { label: 'Done', cls: 'primary', value: null }]);
  if (r === 'ren') { const v = await promptText('Rename', 'Name', m.name); if (v) { await api('/media/' + m.id, { method: 'PUT', body: { name: v } }); m.name = v; cache.set('media', S.media); } }
  if (r === 'del' && await confirmBox(`Delete “${m.name}”? Slides, themes or music that use it will show nothing.`)) { await api('/media/' + m.id, { method: 'DELETE' }); S.media = S.media.filter((x) => x.id !== m.id); cache.set('media', S.media); }
  renderMedia();
}
async function addMediaSlides(g) {
  const picked = await pickMedia({ types: ['image', 'video'], multiple: true });
  if (!picked.length) return;
  for (const m of picked) g.slides.push({ id: uid(), kind: 'media', label: '', text: '', ref: '', media: { file: m.file, type: m.type, name: m.name, fit: 'contain', loop: false, mute: false } });
  touch(); renderCenter(); renderSide();
}

// ---- scripture ----
const tById = () => S.translations;
const verseHtml = (verses) => verses.map((v) => h('span', { class: 'vs' }, h('sup', { text: v.v }), ' ' + v.text + ' '));
async function scriptureDialog(g) {
  const tsel = h('select', {}, S.translations.map((t) => h('option', { value: t.abbr, text: t.abbr + ' — ' + t.name, selected: t.abbr === S.bibleAbbr })));
  const ref = h('input', { type: 'text', placeholder: 'e.g. John 3:16-18 or Psalm 23', autocomplete: 'off' });
  const nums = h('input', { type: 'checkbox', checked: localStorage.getItem('wp_pref_vnums') !== '0' });
  const size = h('select', {}, [['140', 'Large text (fewer words per slide)'], ['220', 'Medium'], ['320', 'Small (more per slide)']].map(([v, l]) => h('option', { value: v, text: l, selected: v === (localStorage.getItem('wp_pref_vsize') || '220') })));
  const prev = h('div', { class: 'vprev', text: 'Type a reference to preview it.' });
  const found = h('div', { class: 'sub', style: 'margin:6px 0' });
  const q = h('input', { type: 'search', placeholder: 'Or search for words…', autocomplete: 'off' });
  const results = h('div', { class: 'vres' });
  let data = null, timer = 0, seq = 0;
  const build = () => {
    if (!data) return [];
    const full = formatRef(data.book.name, data.verses, data.ends) + ' (' + data.translation + ')';
    const parts = splitPassage(data.verses, { maxChars: Number(size.value), numbers: nums.checked });
    return parts.map((p, i) => ({ id: uid(), kind: 'scripture', label: parts.length > 1 ? `${formatRef(data.book.name, data.verses.filter((v) => p.verses.some((x) => x.c === v.c && x.v === v.v)), data.ends)}` : '', text: p.text, ref: full }));
  };
  const draw = () => { const sl = build(); found.textContent = data ? `${sl.length} slide${sl.length === 1 ? '' : 's'}` : ''; };
  const look = async () => {
    const my = ++seq; const v = ref.value.trim(); if (!v) { data = null; prev.textContent = 'Type a reference to preview it.'; draw(); return; }
    try { const d = await api(`/bible/passage?t=${encodeURIComponent(tsel.value)}&ref=${encodeURIComponent(v)}`); if (my !== seq) return; data = d; prev.replaceChildren(h('b', { text: formatRef(d.book.name, d.verses, d.ends) + ' (' + d.translation + ')' }), h('div', {}, verseHtml(d.verses))); }
    catch (e) { if (my !== seq) return; data = null; prev.replaceChildren(h('span', { class: 'bad', text: e.offline ? 'Scripture lookup needs a connection.' : e.message })); }
    draw();
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(look, 250); };
  ref.oninput = later; tsel.onchange = () => { S.bibleAbbr = tsel.value; localStorage.setItem('wp_pref_bible', tsel.value); look(); }; size.onchange = nums.onchange = draw;
  let qt = 0; q.oninput = () => { clearTimeout(qt); qt = setTimeout(async () => { if (q.value.trim().length < 3) return results.replaceChildren(); try { const r = await api(`/bible/search?t=${encodeURIComponent(tsel.value)}&q=${encodeURIComponent(q.value)}`); results.replaceChildren(...r.slice(0, 30).map((x) => h('div', { class: 'vr', onclick: () => { ref.value = `${x.bookName} ${x.c}:${x.v}`; look(); } }, h('b', { text: `${x.bookName} ${x.c}:${x.v}` }), ' ' + x.text))); } catch { /* offline */ } }, 300); };
  const body = h('div', { class: 'scrip' }, h('label', { class: 'f' }, 'Translation', tsel), h('label', { class: 'f' }, 'Reference', ref), prev, found,
    h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Slide size', size), h('label', { class: 'chk' }, nums, ' Show verse numbers')), h('hr'), q, results);
  setTimeout(() => ref.focus(), 30);
  const r = await modal('Add scripture', body, [{ label: 'Cancel', value: null }, { label: 'Add to service', cls: 'primary', action: () => (data ? true : (toast('Enter a reference first'), false)) }]);
  if (!r) return;
  localStorage.setItem('wp_pref_vnums', nums.checked ? '1' : '0'); localStorage.setItem('wp_pref_vsize', size.value);
  g.slides.push(...build()); touch(); renderCenter(); renderSide();
}

function renderScripture() {
  const ref = h('input', { type: 'text', placeholder: 'Look up a passage, e.g. Romans 8:28-30', style: 'max-width:380px' });
  const tsel = h('select', {}, S.translations.map((t) => h('option', { value: t.abbr, text: t.abbr, selected: t.abbr === S.bibleAbbr })));
  const out = h('div', { class: 'vprev big', text: 'Look up a passage to read it here.' });
  const go = async () => { try { const d = await api(`/bible/passage?t=${encodeURIComponent(tsel.value)}&ref=${encodeURIComponent(ref.value)}`); out.replaceChildren(h('b', { text: formatRef(d.book.name, d.verses, d.ends) + ' (' + d.translation + ')' }), h('div', {}, verseHtml(d.verses)), S.svc && curGroup() && curGroup().type !== 'song' && h('button', { class: 'btn small', style: 'margin-top:10px', onclick: async () => { const g = curGroup(); const parts = splitPassage(d.verses, { maxChars: 220 }); const full = formatRef(d.book.name, d.verses, d.ends) + ' (' + d.translation + ')'; g.slides.push(...parts.map((p) => ({ id: uid(), kind: 'scripture', label: '', text: p.text, ref: full }))); touch(); renderSide(); toast('Added to “' + g.name + '”'); } }, icon('plus'), 'Add to open item')); } catch (e) { out.replaceChildren(h('span', { class: 'bad', text: e.message })); } };
  ref.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  const rows = S.translations.map((t) => h('tr', {}, h('td', {}, h('b', { text: t.abbr })), h('td', { text: t.name }), h('td', { class: 'sub', text: t.license }), h('td', { class: 'sub', text: t.verses.toLocaleString() + ' verses' }),
    h('td', {}, !t.builtin && h('button', { class: 'icon', title: 'Remove', text: '🗑', onclick: async () => { if (await confirmBox(`Remove ${t.abbr}? Slides already made from it stay as they are.`, 'Remove')) { await api('/bible/translations/' + t.id, { method: 'DELETE' }); S.translations = S.translations.filter((x) => x.id !== t.id); cache.set('translations', S.translations); renderScripture(); } } }))));
  $main.replaceChildren(h('div', { class: 'view-head' }, h('h2', { text: 'Scripture' }), ref, tsel, h('button', { class: 'btn primary', onclick: go }, 'Look up')), out,
    h('div', { class: 'view-head', style: 'margin-top:26px' }, h('h3', { text: 'Translations' }), h('button', { class: 'btn', onclick: importBibleDialog }, icon('upload'), 'Import a translation…')),
    h('table', { class: 'list' }, h('tbody', {}, rows)));
}
async function importBibleDialog() {
  const file = h('input', { type: 'file', accept: '.txt,.csv,.json,.xml,.osis,.zefania' });
  const abbr = h('input', { type: 'text', placeholder: 'e.g. NKJV', maxlength: 12 }), name = h('input', { type: 'text', placeholder: 'Full name' });
  const lic = h('input', { type: 'text', placeholder: 'e.g. Public Domain, or Licensed through our church' });
  const info = h('div', { class: 'sub', text: 'Supported: plain text (“John 3:16 For God…”), CSV, JSON, Zefania XML, OSIS XML.' }); const err = h('div', { class: 'bad' });
  file.onchange = () => { const f = file.files[0]; if (f && !name.value) name.value = f.name.replace(/\.[^.]+$/, ''); if (f && !abbr.value) abbr.value = f.name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase(); };
  const body = h('div', { class: 'scrip' }, h('label', { class: 'f' }, 'File', file), h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Abbreviation', abbr), h('label', { class: 'f' }, 'Name', name)), h('label', { class: 'f' }, 'License note (required)', lic), info, err);
  await modal('Import a Bible translation', body, [{ label: 'Cancel', value: null }, { label: 'Import', cls: 'primary', action: async () => {
    err.textContent = ''; if (!file.files[0]) { err.textContent = 'Choose a file.'; return false; }
    try { const content = await file.files[0].text(); const r = await api('/bible/import', { method: 'POST', body: { abbr: abbr.value.trim(), name: name.value.trim(), license: lic.value.trim(), filename: file.files[0].name, content } }); toast(`Imported ${r.verses.toLocaleString()} verses (${r.format})`); S.translations = await api('/bible/translations'); cache.set('translations', S.translations); return true; } catch (e) { err.textContent = e.message; return false; } } }]);
  renderScripture();
}

// ---- music & audio ----
async function musicDialog(g) {
  const m = g.music ? { ...g.music } : null; let cur = m; const nameEl = h('b', { text: cur ? cur.name || cur.file : 'None' });
  const vol = h('input', { type: 'range', min: 0, max: 100, value: cur ? cur.volume : 70 });
  const fin = h('input', { type: 'number', min: 0, max: 30, step: 0.5, value: cur ? cur.fadeIn : 4, style: 'width:80px' }), fout = h('input', { type: 'number', min: 0, max: 30, step: 0.5, value: cur ? cur.fadeOut : 3, style: 'width:80px' });
  const choose = h('button', { class: 'btn', onclick: async () => { const [a] = await pickMedia({ types: ['audio'], multiple: false }); if (a) { cur = { ...(cur || {}), file: a.file, name: a.name }; nameEl.textContent = a.name; } } }, 'Choose track…');
  const body = h('div', { class: 'scrip' }, h('div', { class: 'sub', text: 'Plays when you go live on this item and keeps playing under the slides. It fades out when you move to something without music.' }), h('div', { class: 'row' }, nameEl, choose), h('label', { class: 'f' }, 'Volume', vol), h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Fade in (seconds)', fin), h('label', { class: 'f' }, 'Fade out (seconds)', fout)));
  const r = await modal('Background music — ' + g.name, body, [{ label: 'Cancel', value: null }, ...(g.music ? [{ label: 'Remove music', cls: 'danger', value: 'rm' }] : []), { label: 'Save', cls: 'primary', action: () => (cur && cur.file ? true : (toast('Choose a track first'), false)) }]);
  if (r === 'rm') { delete g.music; } else if (r) { g.music = { file: cur.file, name: cur.name || '', volume: Number(vol.value), fadeIn: Number(fin.value), fadeOut: Number(fout.value) }; } else return;
  touch(); renderCenter(); renderSide();
}
function syncMusicForGroup(prevId, nextId) {
  const g = groupById(nextId); const pg = groupById(prevId);
  if (g && g.music) { if (!S.music || S.music.file !== g.music.file) S.music = { ...g.music, auto: true }; else { S.music = { ...S.music, ...g.music, auto: true }; } }
  else if (S.music && S.music.auto && pg && pg.music) { S.lastFadeOut = S.music.fadeOut; S.music = null; }
  updateAudioUi();
}
function toggleMusic() {
  if (S.music) { S.lastFadeOut = S.music.fadeOut ?? 3; S.music = null; }
  else { const g = groupById(S.live.groupId) || curGroup(); const mu = g && g.music; if (!mu) return toast('This item has no music — add some with the Music button.'); S.music = { ...mu, auto: false }; }
  publish({ force: true }); updateAudioUi();
}
function setMix(k, v) { S.mix = { ...S.mix, [k]: Number(v) / 100 }; clearTimeout(setMix.t); setMix.t = setTimeout(() => publish({ force: true }), 60); }
function sendCmd(action) { const m = { type: 'cmd', action }; if (bc) bc.postMessage(m); if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(m)); }
function toggleVideo() { S.videoPaused = !S.videoPaused; sendCmd(S.videoPaused ? 'pause' : 'play'); updateAudioUi(); }
function updateAudioUi() {
  const t = document.getElementById('atrack'), b = document.getElementById('bMusic'); if (!t || !b) return;
  t.textContent = S.music ? S.music.name || 'Playing' : 'Off'; b.replaceChildren(icon(S.music ? 'stop' : 'play'), S.music ? 'Stop' : 'Play');
  const pt = document.getElementById('bPlayT'); if (pt) pt.textContent = S.videoPaused ? 'Play video' : 'Pause video';
}

// ---- offline media prep: cache every referenced file so the service runs with no internet ----
async function prepareService() {
  if (!S.svc || !('caches' in window)) return;
  const files = new Set();
  for (const g of S.svc.groups) {
    if (g.music) files.add(g.music.file);
    for (const sl of g.slides || []) if (sl.media) files.add(sl.media.file);
    const th = resolveTheme(g); if (th && th.type === 'image' && th.image) files.add(th.image); if (th && th.type === 'video' && th.video) files.add(th.video);
  }
  if (!files.size) { S.prep = null; renderPrep(); return; }
  try {
    const c = await caches.open('wp-media'); let done = 0; S.prep = { total: files.size, done: 0, fail: 0 }; renderPrep();
    for (const f of files) {
      const key = mediaUrl(f);
      try { if (!(await c.match(key))) { const r = await fetch(key, { credentials: 'same-origin' }); if (r.ok && r.status === 200) await c.put(key, r); else S.prep.fail++; } }
      catch { S.prep.fail++; }
      S.prep.done = ++done; renderPrep();
    }
  } catch { /* storage unavailable */ }
}
function renderPrep() {
  const el = document.getElementById('prep'); if (!el) return;
  const p = S.prep; el.textContent = !p ? '' : p.done < p.total ? `Saving media for offline… ${p.done}/${p.total}` : p.fail ? `${p.fail} media file${p.fail > 1 ? 's' : ''} not saved offline` : 'Media saved for offline';
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
boot();
