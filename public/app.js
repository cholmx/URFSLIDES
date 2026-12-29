import { qrSvg } from '/qr.mjs';
import { parsePptx } from '/pptx.mjs';
import { parseSongText } from '/songimport.mjs';
import { fontCss, ready, validRect, dimOf, textOnly, NO_BACKGROUND, SECTION_KINDS, GROUP_TYPES, KIND_BADGE, kindColor, uid, parseLyrics, sectionsToSlides, textToSlides, flattenService, fitText, fitSlide, backdrop, countdownTarget, fmtCountdown, slideActive, slideWindowLabel, dateKey, splitPassage, formatRef, applyTheme, themeCss, mediaUrl, mediaKey, applyFontCss, PRESET_THEMES, FONTS, THEME_BASE, DEFAULT_THEME, resolveThemeById } from '/lib.mjs';

const CFG = window.WP_SUPABASE || null;
const backend = CFG && CFG.url ? await (await import('/backend.mjs')).createBackend(CFG) : null; // null = the Node server
const root = document.getElementById('app');
const clientId = uid();
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('wp-live') : null;

const S = {
  sel: new Set(), lib: { open: localStorage.getItem('wp_lib2') === '1', tab: 'songs', q: {} },
  user: null, church: { name: 'My Church', defaultTheme: 'preset:midnight' }, outputs: [], songs: [], services: [], themes: [], fonts: [], media: [], translations: [], mix: { music: 1, video: 1 }, music: null, lastFadeOut: 3, videoPaused: false, prep: null, bibleAbbr: localStorage.getItem('wp_pref_bible') || 'WEB',
  svc: null, view: 'home', itemId: null, songQuery: '',
  live: { groupId: null, slideId: null, mode: 'slide' }, frozen: false, history: [], n: 0,
  cd: null, loopTimer: null, undo: [], redo: [], snap: null, snapAt: 0, wsOpen: false, online: true, saveState: 'saved', conflict: null, thumb: 220, lastSeen: 0,
};


try { const ap = localStorage.getItem('wp_appearance'); if (ap === 'light' || ap === 'dark') document.documentElement.dataset.theme = ap; else if (ap !== 'auto') document.documentElement.dataset.theme = 'dark'; } catch { document.documentElement.dataset.theme = 'dark'; }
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
  check: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.2l2.4 2.4 4.6-5"/>', phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>', keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', loop: '<path d="M17 3l3 3-3 3"/><path d="M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3"/><path d="M20 13v2a3 3 0 0 1-3 3H4"/>',
  warn: '<path d="M12 4l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
};
const GLYPH = { '⇪': 'upload', '▮': 'pause',  '＋': 'plus', '✎': 'pencil', '⧉': 'copy', '✕': 'x', '🗑': 'trash', '↑': 'up', '↓': 'down', '↺': 'history', '◀': 'prev', '▶': 'next', '🖥': 'display', '♪': 'music', '👥': 'users' };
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
const toast = (msg, act) => {
  const t = h('div', { class: 'toast' }, h('span', { text: msg }));
  if (act) t.append(h('button', { class: 'toastbtn', text: act.label, onclick: () => { t.remove(); act.run(); } }));
  document.body.append(t); setTimeout(() => t.remove(), act ? 8000 : 2400);
};
/** Delete with a way back: the item disappears at once, and is only really deleted after 8 seconds unless the operator taps Undo. */
function deferDelete(label, remove, restore, commit) {
  remove();
  let undone = false;
  const timer = setTimeout(async () => { if (!undone) { try { await commit(); } catch (e) { restore(); toast(e.message || 'Could not delete'); } } }, 8000);
  toast(label, { label: 'Undo', run: () => { undone = true; clearTimeout(timer); restore(); } });
}

// ---------- API + offline cache ----------
const cache = {
  get: (k) => { try { return JSON.parse(localStorage.getItem('wp_' + k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('wp_' + k, JSON.stringify(v)); } catch { /* storage full */ } },
  del: (k) => localStorage.removeItem('wp_' + k),
};
async function api(path, { method = 'GET', body } = {}) {
  if (backend) {
    try { const d = await backend.api(path, { method, body }); setOnline(true); return d; }
    catch (e) { if (e.offline) setOnline(false); else if (e.status !== 0) setOnline(true); throw e; }
  }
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
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); close(null); } });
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
// Built-in presets can be edited or deleted like any theme: that is stored as an override theme with `base` = the preset's id.
const effPresets = () => PRESET_THEMES.map((p) => { const o = S.themes.find((x) => x.base === p.id); return o ? { ...p, ...o, id: p.id, preset: true, ovId: o.id } : p; });
const customThemes = () => S.themes.filter((x) => !x.base);
const allThemes = () => [...effPresets().filter((p) => !p.hidden), ...customThemes()];
const themeById = (id) => effPresets().find((p) => p.id === id) || customThemes().find((t) => t.id === id) || resolveThemeById(id, []);
function resolveTheme(g, s) {
  const own = s && s.theme && themeById(s.theme); // a slide's own theme beats its item's
  const t = own || (g && themeById(g.theme)) || (S.svc && themeById(S.svc.theme)) || themeById(S.church.defaultTheme) || DEFAULT_THEME;
  const base = textOnly(g && g.size && !own ? { ...t, size: g.size } : t); // themes are text only; the background comes from the slide's own look
  const withGroup = g && g.look && Object.keys(g.look).length ? { ...base, ...g.look } : base; // an item's background goes under each slide's own look
  const out = s && s.look && Object.keys(s.look).length ? { ...withGroup, ...s.look } : withGroup;
  return s && validRect(s.box) ? { ...out, rect: s.box } : out; // an item's own text size beats its theme's (a slide's own beats both)
}
/** 2026-12-27 → Sun, Dec 27, 2026 */
const fmtDay = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : (d || ''); };
const fmtDate = (s) => (s ? new Date(s.replace(' ', 'T') + (s.includes('T') || s.endsWith('Z') ? '' : 'Z')).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '');

// ---------- boot ----------
async function boot() {
  let st;
  if (window.WP_NEEDS_CONFIG) { root.replaceChildren(h('div', { class: 'auth' }, h('h1', { text: 'Supabase is not connected' }), h('p', { text: 'This site was built without its Supabase address and key. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to the project settings, then publish again.' }))); return; }
  try { st = await api('/status'); cache.set('status', st); }
  catch (e) { st = e.offline ? cache.get('status') : null; if (!st) { root.replaceChildren(h('div', { class: 'auth' }, h('p', { text: 'Cannot reach the server.' }))); return; } }
  S.church = st.church || S.church;
  if (st.needsSetup) return renderAuth('setup');
  if (!st.user) return renderAuth('login');
  S.user = st.user;
  // A phone only needs the remote: send it there (add ?full=1 to the address to see the whole app)
  if (window.matchMedia('(max-width:760px) and (pointer:coarse)').matches && !/[?&]full=1/.test(location.search)) {
    try { const r = await api('/remote'); if (r && r.token) { location.replace('/remote/' + r.token); return; } } catch { /* offline: fall through to the app */ }
  }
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
  if (backend && S.online) api('/bible/passage?t=WEB&ref=Genesis%201%3A1').catch(() => {}); // fetch the Bible once so scripture works offline
  // pre-cache every service for offline use
  if (S.online) for (const s of services.slice(0, 12)) api('/services/' + s.id).then((d) => cache.set('svc_' + s.id, d)).catch(() => {});
  const last = cache.get('open_service');
  if (last && services.some((s) => s.id === last)) { await openService(last, { quiet: true }); if (S.svc && S.itemId) S.view = 'item'; }
  prepareService();
}

// ---------- auth screens ----------
function renderAuth(mode) {
  const setup = mode === 'setup', join = mode === 'join', create = setup || join;
  const err = h('div', { class: 'err' });
  const f = {
    church: h('input', { type: 'text', placeholder: 'Church name', value: S.church.name === 'My Church' ? '' : S.church.name }),
    name: h('input', { type: 'text', placeholder: 'Your name' }),
    email: h('input', { type: 'email', placeholder: 'Email', autocomplete: 'username' }),
    pw: h('input', { type: 'password', placeholder: create ? 'Password (8+ characters)' : 'Password', autocomplete: create ? 'new-password' : 'current-password' }),
  };
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    try {
      if (setup) await api('/setup', { method: 'POST', body: { churchName: f.church.value, name: f.name.value, email: f.email.value, password: f.pw.value } });
      else if (join) await api('/join', { method: 'POST', body: { email: f.email.value, password: f.pw.value } });
      else await api('/login', { method: 'POST', body: { email: f.email.value, password: f.pw.value } });
      location.reload();
    } catch (ex) { err.textContent = ex.offline ? 'You are offline.' : ex.message; }
  } },
  h('span', { class: 'mark' }, icon('play')),
  h('h1', { text: setup ? 'Welcome' : join ? 'Join your team' : 'Sign in' }),
  h('p', { text: setup ? 'Create your church account. You will be the administrator and can add your team afterwards.' : join ? 'Use the email your administrator added, and choose a password.' : S.church.name }),
  setup && f.church, setup && f.name, f.email, f.pw, err,
  h('button', { class: 'btn primary', type: 'submit', text: create ? 'Create account' : 'Sign in' }),
  backend && !setup && h('button', { class: 'btn small', type: 'button', style: 'margin-top:6px', text: join ? 'I already have an account' : 'I was invited — create my account', onclick: () => renderAuth(join ? 'login' : 'join') }));
  root.replaceChildren(h('div', { class: 'auth' }, form));
  f.email.focus();
}

// the Library panel is a drawer: give the screen back when the window gets small
addEventListener('resize', () => { if (S.lib.open && innerWidth < 1000 && document.querySelector('.shell')) { S.lib.open = false; localStorage.setItem('wp_lib2', '0'); renderLib(); } if (document.querySelector('.shell')) { clearTimeout(window.__rz); window.__rz = setTimeout(() => { try { renderCenter(); refreshLive(); } catch { /* */ } }, 150); } });
// ---------- main render ----------
/** Small pop-up menu under a button; closes on any outside click. */
function popMenu(anchor, entries, side) {
  document.querySelectorAll('.popmenu').forEach((m) => m.remove());
  const r = anchor.getBoundingClientRect();
  const m = h('div', { class: 'popmenu', style: `top:${r.bottom + 6}px;${side === 'left' ? 'left:' + Math.max(8, r.left) + 'px' : 'right:' + Math.max(8, innerWidth - r.right) + 'px'}` },
    ...entries.map(([label, sub, fn]) => h('button', { class: 'pm', onclick: () => { m.remove(); fn(); } }, h('b', { text: label }), h('span', { class: 'sub', text: sub }))));
  document.body.append(m);
  setTimeout(() => document.addEventListener('click', function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('click', off); } }), 0);
}
const toolsMenu = (anchor) => popMenu(anchor, [
  ['Undo last change', 'Ctrl+Z — brings back an edit or a deleted slide', () => undoEdit(1)],
  ['Redo', 'Ctrl+Shift+Z', () => undoEdit(-1)],
  ['Phone remote', 'Control the slides from a phone', showRemote],
  ['Pre-service checklist', 'Check everything is ready; backups', showChecklist],
  ['Song usage report', 'Which songs were used, for CCLI', showSongReport],
]);

let $side, $main, $foot, $status, $liveWrap;
const NAV = [['home', 'Services', 'Your services and the order of each one'], ['songs', 'Songs', 'Your song library'], ['media', 'Media files', 'Pictures, videos and music'], ['themes', 'Themes', 'How the words look']];
const NAV_LABEL = { home: 'Services', item: 'Services', songs: 'Songs', media: 'Media files', themes: 'Themes' };
/** The page menu: slides out from the left over everything. */
function openNav() {
  if (document.querySelector('.navdrawer')) return closeNav();
  const go = (id) => { closeNav(); S.view = id; renderMain(); };
  const cur = S.view === 'item' ? 'home' : S.view;
  const scrim = h('div', { class: 'navscrim', onclick: closeNav });
  const drawer = h('nav', { class: 'navdrawer', 'aria-label': 'Pages' }, h('div', { class: 'brand' }, h('span', { class: 'mark' }, icon('play')), 'Presenter'),
    ...NAV.map(([id, label, sub]) => h('button', { class: 'navitem' + (cur === id ? ' on' : ''), onclick: () => go(id) }, h('b', { text: label }), h('span', { class: 'sub', text: sub }))));
  document.body.append(scrim, drawer);
  requestAnimationFrame(() => { scrim.classList.add('on'); drawer.classList.add('on'); });
  document.addEventListener('keydown', navEsc);
}
function navEsc(e) { if (e.key === 'Escape') closeNav(); }
function closeNav() {
  document.removeEventListener('keydown', navEsc);
  document.querySelectorAll('.navscrim,.navdrawer').forEach((el) => { el.classList.remove('on'); setTimeout(() => el.remove(), 220); });
}
function renderMain() {
  const tab = (id, label) => h('button', { class: 'tab' + ((S.view === id) || (id === 'home' && S.view === 'item') ? ' on' : ''), text: label, onclick: () => { S.view = id; renderMain(); } });
  const shell = h('div', { class: 'shell' },
    (() => { $side = h('div', { class: 'side' }); $side.addEventListener('click', (e) => { if (e.target.closest('.item, .additem')) closeSide(); }); return $side; })(),
    h('div', { class: 'sidescrim', onclick: () => closeSide() }),
    h('div', { class: 'topbar' },
      h('button', { class: 'btn small mbtn', title: 'Show the service list and screen controls', 'aria-label': 'Service and screen controls', onclick: () => document.querySelector('.shell').classList.toggle('sideopen') }, icon('list'), h('span', { text: 'Service' })),
      h('button', { class: 'btn small navbtn', id: 'navbtn', title: 'Go to Services, Songs, Media files or Themes', 'aria-haspopup': 'true', onclick: openNav }, icon('list'), h('span', { id: 'navlabel', text: NAV_LABEL[S.view] || 'Services' }), ' ▾'),
      h('div', { class: 'spacer' }),
      h('span', { class: 'pill', id: 'wspill' }, h('span', { class: 'dot' }), h('span', { text: '' })),
      h('button', { class: 'btn small' + (S.lib.open ? ' on' : ''), title: 'Songs, Bible verses and media you can add to your service', onclick: toggleLib }, icon('plus'), h('span', { class: 'lb', text: 'Library' })),
      h('button', { class: 'btn small', title: 'Phone remote, pre-service checklist, song usage report', onclick: (e) => toolsMenu(e.currentTarget), text: 'Tools ▾' }),
      h('button', { class: 'searchpill', title: 'Find any slide, song or passage (/ or Ctrl+K)', onclick: openSearch }, icon('search'), h('span', { text: 'Find…' }), h('kbd', { text: '/' })),
      h('button', { class: 'btn small', title: 'Displays — projector, stage screen, stream overlay', onclick: showDisplays }, icon('display'), h('span', { class: 'lb', text: 'Displays' })),
      h('button', { class: 'btn small', title: 'Account and settings (appearance, team, shortcuts)', onclick: showAccount }, h('span', { class: 'acctname', text: S.user.name }), ' ▾')),
    (() => { $main = h('div', { class: 'main' }); wireMainDrop($main); return $main; })(),
    (() => { $foot = h('div', { class: 'foot' }); return $foot; })(),
    h('div', { class: 'mbar' }, h('button', { class: 'btn', text: '◀  Previous', onclick: () => step(-1) }), h('button', { class: 'btn primary', text: 'Next  ▶', onclick: () => step(1) })));
  root.replaceChildren(shell);
  renderSide(); renderCenter(); renderFoot(); renderLib(); updateStatus(); refreshLive();
}

const closeSide = () => { const s = document.querySelector('.shell'); if (s) s.classList.remove('sideopen'); };
function updateStatus() {
  const p = document.getElementById('wspill'); if (!p) return;
  const dot = p.firstChild, txt = p.lastChild;
  const ok = S.online && S.wsOpen;
  dot.className = 'dot ' + (ok ? 'ok' : S.online ? 'warn' : 'bad'); p.classList.toggle('problem', !ok); p.title = ok ? 'Live sync on: your changes reach the projector, stage screen and phones instantly' : S.online ? 'Reconnecting… your changes are safe on this computer' : 'Offline: everything keeps working and your changes are saved on this computer. They sync when the internet returns.';
  txt.textContent = ok ? 'Live sync on' : S.online ? 'Reconnecting…' : 'Offline – saving on this computer';
  if ($status) $status.textContent = saveLabel();
  const fp = document.getElementById('footpill'); if (fp) { fp.firstChild.className = 'dot ' + (S.online ? 'ok' : 'bad'); fp.lastChild.textContent = S.online ? 'Online' : 'Offline'; }
}
const fmtT = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const saveLabel = () => ({ saved: 'All changes saved' + (S.savedAt ? ' · ' + fmtT(S.savedAt) : ''), unsaved: 'Saving…', offline: 'Saved on this device — will sync when online', conflict: 'Conflict — choose a version' }[S.saveState] || '');

function renderFoot() {
  $status = h('span', { text: saveLabel() });
  const range = h('input', { type: 'range', min: 140, max: 360, value: S.thumb, oninput: (e) => { S.thumb = +e.target.value; document.documentElement.style.setProperty('--thumb', S.thumb + 'px'); fitAll(); } });
  $foot.replaceChildren(h('span', { text: 'Thumbnail size', title: 'How big the slide cards look on this screen. This does not change the text on the projector.' }), range, h('div', { class: 'spacer' }), h('span', { id: 'prep', class: 'sub' }), $status,
    h('span', { class: 'pill', id: 'footpill' }, h('span', { class: 'dot ' + (S.online ? 'ok' : 'bad') }), h('span', { text: S.online ? 'Online' : 'Offline' })));
}

// ----- sidebar -----
function renderSide() {
  const svc = S.svc;
  const head = h('div', {}, h('div', { class: 'brand' }, h('span', { class: 'mark' }, icon('play')), 'Presenter'), h('div', { class: 'svc-head' },
    h('div', { class: 'eyebrow', text: svc ? (fmtDay(svc.date) || 'Service') : 'Service' }),
    h('h3', { text: svc ? svc.title : 'No service open' })));
  const list = h('div', { class: 'items' }); wireLibDrop(list);
  if (!svc) list.append(h('div', { class: 'empty', text: 'Open or create a service from the Services page (menu at the top left).' }));
  else {
    if (!svc.groups.length) list.append(h('div', { class: 'empty', text: 'Nothing in this service yet. Add a song, a sermon or announcements.' }));
    svc.groups.forEach((g, i) => {
      const t = GROUP_TYPES[g.type];
      const el = h('div', { class: 'item' + (S.itemId === g.id && S.view === 'item' ? ' sel' : '') + (S.live.groupId === g.id && S.live.mode === 'slide' ? ' liveitem' : ''), draggable: true, dataset: { id: g.id },
        onclick: () => { S.itemId = g.id; S.view = 'item'; S.editMode = false; S.sel.clear(); renderMain(); } },
      h('span', { class: 'gdot', style: `background:${t.color}`, title: t.label }),
      h('span', { class: 't', text: g.title || t.label }), h('span', { class: 'n', text: g.slides.length }),
      h('span', { class: 'ctl' },
        h('button', { class: 'icon', text: '↑', title: 'Move up', disabled: i === 0, onclick: (e) => { e.stopPropagation(); moveGroup(i, i - 1); } }),
        h('button', { class: 'icon', text: '↓', title: 'Move down', disabled: i === svc.groups.length - 1, onclick: (e) => { e.stopPropagation(); moveGroup(i, i + 1); } }),
        h('button', { class: 'icon', text: '✕', title: 'Remove', onclick: (e) => { e.stopPropagation(); removeGroup(g.id); } })));
      sortable(el, list, (from, to) => moveGroup(svc.groups.findIndex((x) => x.id === from), svc.groups.findIndex((x) => x.id === to)));
      list.append(el);
    });
    list.append(h('button', { class: 'additem', onclick: addItemDialog }, icon('plus'), 'Add to service'));
  }
  $liveWrap = h('div', { class: 'liveboxwrap' },
    h('div', { class: 'livelabel' }, h('span', { text: 'Main output' }), h('span', { id: 'livepos' })),
    h('div', { class: 'screen', id: 'livescreen', title: 'Double-click to fix a typo in the live text', ondblclick: liveEdit }, h('span', { class: 'badge', id: 'livebadge' }), h('div', { class: 'box' }, h('div', { class: 'txt', id: 'livetxt' }), h('div', { class: 'ref', id: 'liveref' })), h('div', { class: 'pmedia' })),
    h('div', { class: 'livebtns' },
      h('button', { class: 'btn pn', text: '◀  Previous', title: 'Previous slide (←)', onclick: () => step(-1) }),
      h('button', { class: 'btn', id: 'bBlank', text: 'Black', title: 'B — turn the whole screen black', onclick: () => toggleMode('blank') }),
      h('button', { class: 'btn', id: 'bClear', text: 'Hide words', title: 'C — hide the words but keep the background or video', onclick: () => toggleMode('clear') }),
      h('button', { class: 'btn', id: 'bLogo', text: 'Logo', title: 'L — show your church name', onclick: () => toggleMode('logo') }),
      h('button', { class: 'btn', id: 'bFreeze', text: 'Hold', title: 'F — hold the screen exactly as it is while you get the next slide ready (nothing changes until you press Hold again)', onclick: toggleFreeze }),
      h('button', { class: 'btn pn primary', text: 'Next  ▶', title: 'Next slide (→ or Space)', onclick: () => step(1) })),
    h('div', { class: 'vctl hidden', id: 'vctl' },
      h('button', { class: 'btn small', id: 'bPlay', onclick: toggleVideo }, icon('pause'), h('span', { id: 'bPlayT', text: 'Pause video' })),
      h('button', { class: 'btn small', onclick: () => { sendCmd('restart'); S.videoPaused = false; updateAudioUi(); } }, icon('restart'), 'Restart')),
    h('div', { class: 'nextline', id: 'nextline' }),
    h('div', { class: 'audio' },
      h('div', { class: 'arow' }, h('span', { class: 'alabel', text: 'Music' }), h('span', { class: 'atrack', id: 'atrack' }), h('button', { class: 'btn small', id: 'bMusic', onclick: toggleMusic }, icon('play'), 'Play')),
      h('label', { class: 'arow', id: 'mvolRow' }, h('span', { class: 'alabel', text: 'Music vol' }), h('input', { type: 'range', min: 0, max: 100, value: Math.round(S.mix.music * 100), oninput: (e) => setMix('music', e.target.value) })),
      h('label', { class: 'arow', id: 'vvolRow' }, h('span', { class: 'alabel', text: 'Video vol' }), h('input', { type: 'range', min: 0, max: 100, value: Math.round(S.mix.video * 100), oninput: (e) => setMix('video', e.target.value) }))));
  $liveWrap.classList.toggle('idle', !svc);
  $side.replaceChildren(head, list, $liveWrap); updateAudioUi(); scheduleOutline(); refreshLive(); tickTimer(); // the live preview is rebuilt with the sidebar, so redraw it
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
/** Phones only run a service: no songs, media or theme pages there. */
const onPhone = () => window.matchMedia('(max-width:760px)').matches;
function renderCenter() {
  const nl = document.getElementById('navlabel'); if (nl) nl.textContent = NAV_LABEL[S.view] || 'Services';
  if (onPhone() && ['songs', 'media', 'themes'].includes(S.view)) S.view = 'home';
  if (S.view === 'songs') return renderSongs();
  if (S.view === 'themes') return renderThemes();
  if (S.view === 'scripture') { S.view = 'home'; }
  if (S.view === 'media') return renderMedia();
  if (S.view === 'item' && curGroup()) return renderItem();
  S.view = 'home'; renderHome();
}

/** First-run guide: three steps, in the order people actually need them. */
function gettingStarted() {
  const step = (n, title, text, btn, fn, done) => h('div', { class: 'gstep' + (done ? ' done' : '') }, h('div', { class: 'gnum', text: done ? '✓' : String(n) }),
    h('div', { class: 'gtxt' }, h('b', { text: title }), h('div', { class: 'sub', text })), h('button', { class: 'btn small' + (done ? '' : ' primary'), text: btn, onclick: fn }));
  return h('div', { class: 'card gs' }, h('h3', { text: 'Welcome — let’s get you ready for Sunday' }),
    step(1, 'Add your songs', 'Paste lyrics one song at a time, or import many files at once.', S.songs.length ? 'Add more' : 'Add songs', () => { S.view = 'songs'; renderMain(); }, S.songs.length > 0),
    step(2, 'Connect the projector', 'Plug it in, then choose which screen shows the slides.', 'Set up displays', showDisplays, false),
    step(3, 'Build your first service', 'Pick songs, scripture and announcements in the order you’ll use them.', 'New service', newServiceDialog, false));
}
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function loadFullService(s) { return S.svc && S.svc.id === s.id ? S.svc : await api('/services/' + s.id); }
/** A one-page order of service for the band, pastor and tech team. */
async function printOrder(s) {
  let svc; try { svc = await loadFullService(s); } catch (e) { return toast(e.offline ? 'You are offline.' : e.message); }
  const rows = svc.groups.map((g, i) => {
    const song = g.type === 'song' && g.songId ? S.songs.find((x) => x.id === g.songId) : null;
    const t = (GROUP_TYPES[g.type] || {}).label || g.type;
    let detail = '';
    if (g.type === 'song') detail = (song && song.arrangement ? song.arrangement.map((i2) => (song.sections[i2] || {}).label).filter(Boolean).join(' · ') : '') + (song && song.ccli ? `   CCLI #${song.ccli}` : '');
    else if (g.type === 'countdown') detail = 'Countdown';
    else detail = [...new Set(g.slides.map((x) => x.ref).filter(Boolean))].join(', ') || g.slides.map((x) => (x.text || '').split('\n')[0]).filter(Boolean).slice(0, 3).join(' / ');
    return `<tr><td class="n">${i + 1}</td><td><b>${esc(g.title || t)}</b><div class="d">${esc(detail)}</div></td><td class="k">${esc(t)}</td></tr>`;
  }).join('');
  const w = window.open('', '_blank'); if (!w) return toast('Allow pop-ups to print.');
  w.document.write(`<!doctype html><title>${esc(svc.title)}</title><style>body{font:15px/1.4 Inter,system-ui,sans-serif;margin:40px;color:#111}h1{margin:0 0 2px;font-size:28px}.m{color:#666;margin-bottom:22px}table{width:100%;border-collapse:collapse}td{padding:9px 6px;border-bottom:1px solid #ddd;vertical-align:top}.n{width:30px;color:#888}.k{width:110px;color:#666;text-align:right}.d{color:#555;font-size:13px}</style><h1>${esc(svc.title)}</h1><div class="m">${esc([svc.date, fmtClock(svc.time) !== '—' ? fmtClock(svc.time) : ''].filter(Boolean).join(' · '))}</div><table>${rows}</table>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
}
/** Which songs were used between two dates, with CCLI numbers: what churches report to CCLI. */
async function showSongReport() {
  const d = new Date(); const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const from = h('input', { type: 'date', value: iso(first) }), to = h('input', { type: 'date', value: iso(d) });
  const out = h('div', { class: 'report' }); let rows = [];
  const run = async () => {
    out.replaceChildren(h('div', { class: 'empty', text: 'Counting…' }));
    const inRange = S.services.filter((s) => s.date && s.date >= from.value && s.date <= to.value);
    const tally = new Map();
    for (const s of inRange) {
      let svc; try { svc = await loadFullService(s); } catch { continue; }
      const seen = new Set();
      for (const g of svc.groups) { if (g.type !== 'song' || seen.has(g.songId || g.title)) continue; seen.add(g.songId || g.title); const lib = S.songs.find((x) => x.id === g.songId); const key = g.songId || g.title; const t = tally.get(key) || { title: (lib && lib.title) || g.title, ccli: (lib && lib.ccli) || '', copyright: (lib && lib.copyright) || '', dates: [] }; t.dates.push(s.date); tally.set(key, t); }
    }
    rows = [...tally.values()].sort((x, y) => y.dates.length - x.dates.length || x.title.localeCompare(y.title));
    out.replaceChildren(h('div', { class: 'sub', text: `${inRange.length} service${inRange.length === 1 ? '' : 's'} in this range` }), rows.length ? h('table', { class: 'list' }, h('thead', {}, h('tr', {}, ['Song', 'CCLI #', 'Times', 'Dates'].map((t) => h('th', { text: t })))), h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, h('b', { text: r.title })), h('td', { text: r.ccli || '—' }), h('td', { text: String(r.dates.length) }), h('td', { class: 'sub', text: r.dates.join(', ') }))))) : h('div', { class: 'empty', text: 'No songs were used in this range.' }));
  };
  from.onchange = run; to.onchange = run;
  const csv = () => { const q = (v) => '"' + String(v).replace(/"/g, '""') + '"'; const text = ['Song,CCLI #,Times used,Dates', ...rows.map((r) => [r.title, r.ccli, r.dates.length, r.dates.join(' ')].map(q).join(','))].join('\r\n'); const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); const x = h('a', { href: url, download: `song-usage-${from.value}-to-${to.value}.csv` }); document.body.append(x); x.click(); x.remove(); URL.revokeObjectURL(url); };
  run();
  await modal('Song usage report', h('div', { class: 'scrip', style: 'min-width:min(620px,88vw)' }, h('div', { class: 'row', style: 'gap:10px;align-items:center' }, h('label', { class: 'f' }, 'From', from), h('label', { class: 'f' }, 'To', to)), out), [{ label: 'Download CSV', action: () => { csv(); return false; } }, { label: 'Done', cls: 'primary', value: null }]);
}
function nextServiceCard() {
  const today = new Date().toISOString().slice(0, 10);
  const sorted = [...S.services].sort((x, y) => (x.date || '').localeCompare(y.date || ''));
  const s = sorted.find((x) => x.date >= today) || sorted[sorted.length - 1]; if (!s) return null;
  return h('div', { class: 'card nextsvc' }, h('div', {}, h('div', { class: 'sub', text: s.date >= today ? 'Next service' : 'Most recent service' }), h('h3', { text: s.title }), h('div', { class: 'sub', text: [fmtDay(s.date), fmtClock(s.time) !== '—' ? fmtClock(s.time) : ''].filter(Boolean).join(' · ') })),
    h('button', { class: 'btn primary', text: 'Open service', onclick: async () => { await openService(s.id); S.view = 'item'; S.itemId = S.svc.groups[0] && S.svc.groups[0].id; if (!S.itemId) S.view = 'home'; renderMain(); } }));
}
/** Phones: a big picture of the slide that comes next (or the first one), at the top of the Services page. Tap it to show it. */
function renderPhoneNext() {
  const wrap = document.getElementById('phnext'); if (!wrap) return;
  const flat = S.svc ? flattenService(S.svc.groups) : [];
  const idx = flat.findIndex((x) => S.live.slideId && x.slide.id === S.live.slideId);
  const nx = flat[idx + 1];
  if (!flat.length || !nx) { wrap.replaceChildren(h('div', { class: 'sub', text: flat.length ? 'That was the last slide.' : '' })); return; }
  const scr = h('div', { class: 'screen' }, h('div', { class: 'box' }, h('div', { class: 'txt' }), h('div', { class: 'ref' })));
  const box = scr.querySelector('.box'), txt = scr.querySelector('.txt'); const m = nx.slide.media;
  wrap.replaceChildren(h('div', { class: 'phlabel' }, h('b', { text: idx < 0 ? 'Start with' : 'Next' }), h('span', { class: 'sub', text: (nx.group.title || (GROUP_TYPES[nx.group.type] || {}).label || '') })), h('button', { class: 'phbig', title: 'Tap to show this slide', onclick: () => step(1) }, scr));
  if (m) { scr.style.background = '#000'; box.style.display = 'none'; scr.append(h('div', { class: 'pmedia', style: 'display:block' }, mediaThumb(m, { bare: true }))); return; }
  const t = resolveTheme(nx.group, nx.slide); applyTheme(scr, box, txt, t, { background: false }); scr.style.background = themeCss(t).background;
  requestAnimationFrame(() => fitSlide(box, txt, withSiblings(nx.group, nx.slide), { min: 6, max: 60 }));
}
function renderHome() {
  const tile = (icon, label, fn) => h('button', { class: 'tile', onclick: fn }, h('span', { class: 'big', text: icon }), label);
  const banner = S.conflict ? conflictBanner() : null;
  $main.replaceChildren(...[
    banner,
    !S.services.length ? gettingStarted() : null,
    S.services.length && !S.svc ? nextServiceCard() : null,
    S.svc && S.svc.groups.length ? h('div', { id: 'phnext', class: 'phnext' }) : null,
    S.svc && !S.svc.groups.length ? h('div', { class: 'card nextsvc' }, h('div', {}, h('h3', { text: `“${S.svc.title}” is open and empty` }), h('div', { class: 'sub', text: 'Add the first thing for the service: a song, a sermon, announcements…' })), h('button', { class: 'btn primary noph', text: 'Add the first item', onclick: addItemDialog })) : null,
    null && h('div', { class: 'card qs' }, h('h3', { text: 'Quick Start' }), h('div', { class: 'tiles' },
      tile('＋', 'New Service', newServiceDialog),
      tile('♪', 'Songs', () => { S.view = 'songs'; renderMain(); }),
      tile('⇪', 'Import slides', () => importSlidesDialog(null)),
      tile('🖥', 'Displays', showDisplays),
      S.user.isAdmin && tile('👥', 'Team', showTeam))),
    h('div', { class: 'row', style: 'align-items:center;gap:12px;justify-content:space-between;margin-top:18px' }, h('h3', { class: 'section', style: 'margin:0', text: 'Services' }), h('div', { class: 'row noph', style: 'gap:8px;align-items:center' }, S.services.length > 4 &&  h('input', { type: 'search', class: 'svcfind', placeholder: 'Find a service…', oninput: (e) => { const q = e.target.value.toLowerCase(); document.querySelectorAll('table.list tbody tr').forEach((r) => { r.style.display = r.textContent.toLowerCase().includes(q) ? '' : 'none'; }); } }), h('button', { class: 'btn small primary', text: 'New service', onclick: newServiceDialog }))),
    S.services.length ? h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, ['Date', 'Time', 'Name', 'Last modified', '', '', '', ''].map((t) => h('th', { text: t })))),
      h('tbody', {}, S.services.map((s) => h('tr', { class: 'row', onclick: async () => { await openService(s.id); S.view = 'item'; S.itemId = S.svc.groups[0] && S.svc.groups[0].id; if (!S.itemId) S.view = 'home'; renderMain(); } },
        h('td', { text: fmtDay(s.date) || '—' }), h('td', { text: fmtClock(s.time) }), h('td', {}, h('b', { text: s.title }), S.svc && S.svc.id === s.id && h('span', { class: 'sub', text: '  (open)' })),
        h('td', { class: 'sub', text: fmtDate(s.updatedAt) }),
        h('td', {}, h('button', { class: 'btn small', title: 'Change the name, date or start time', text: 'Edit', onclick: (e) => { e.stopPropagation(); editServiceDetails(s); } })),
        h('td', {}, h('button', { class: 'icon', title: 'Print the order of service', text: '🖨', onclick: (e) => { e.stopPropagation(); printOrder(s); } })),
        h('td', {}, h('button', { class: 'icon', title: 'Duplicate', text: '⧉', onclick: (e) => { e.stopPropagation(); duplicateService(s); } })),
        h('td', {}, h('button', { class: 'icon', title: 'Delete', text: '🗑', onclick: (e) => { e.stopPropagation(); deleteService(s); } })))))
    ) : h('div', { class: 'empty', text: 'No services yet — click New Service to start Sunday’s plan.' })].filter(Boolean));
  renderPhoneNext();
}

const pruneBar = (el) => { el.querySelectorAll('.grp').forEach((x) => { if (!x.querySelector('button')) x.remove(); }); return el; };
/** One plain sentence saying where this item's look comes from, so overlapping theme / size settings are never a mystery. */
function lookLine(g) {
  const t = resolveTheme(g, null); const own = g.slides.filter((s) => !s.media && (s.theme || s.size || (s.look && Object.keys(s.look).length))).length;
  const from = g.theme ? 'set on this item' : S.svc && S.svc.theme ? 'from the service' : 'your church’s default';
  return h('div', { class: 'lookline' }, h('span', { text: `Look: “${t.name}” theme (${from})` }), own ? h('span', { text: ` · ${own} slide${own === 1 ? '' : 's'} with ${own === 1 ? 'its' : 'their'} own look` }) : null,
    h('span', { class: 'sub', text: ' — a slide’s own look beats the item’s, the item’s beats the service’s.' }));
}
function renderItem() {
  const g = curGroup(); const t = GROUP_TYPES[g.type];
  const emptyPrompt = !g.slides.length && g.type !== 'song' ? h('div', { class: 'emptyitem' }, h('b', { text: 'No slides yet' }), h('div', { class: 'sub', text: 'Add your first slide, look up a Bible verse, or paste your notes.' }),
    h('div', { class: 'row', style: 'gap:8px;justify-content:center;flex-wrap:wrap' }, h('button', { class: 'btn primary', text: 'Add a slide', onclick: () => editSlide(g, null) }), h('button', { class: 'btn', text: 'Bible verse', onclick: () => scriptureDialog(g) }), h('button', { class: 'btn', text: 'Paste text', onclick: () => pasteSlides(g) }))) : null;
  const grid = h('div', { class: 'grid' + (S.editMode ? ' selecting' : '') });
  g.slides.forEach((s, i) => grid.append(slideCard(g, s, i)));
  if (g.slides.length || g.type === 'song') grid.append(h('div', { class: 'slide add', onclick: () => editSlide(g, null) }, h('div', { class: 'sh' }, h('span', { class: 'lab', text: '.' })), h('div', { class: 'thumb' }, icon('plus'), 'Add slide')));
  $main.replaceChildren(...[
    S.conflict ? conflictBanner() : null,
    h('div', { class: 'view-head' },
      h('h2', {}, h('span', { class: 'gdot', style: `background:${t.color}` }), g.title || t.label),
      ...(g.slides.length ? [h('button', { class: 'btn small', title: 'Choose the theme and background for every slide in this item', text: 'Style all', onclick: () => slidesSettings(g, g.slides) }), h('button', { class: 'btn small' + (S.editMode ? ' primary' : ''), title: 'Pick slides to change their settings, duplicate or delete them', onclick: () => { S.editMode = !S.editMode; if (!S.editMode) S.sel.clear(); renderCenter(); } }, S.editMode ? 'Done' : 'Edit slides')] : [])),
    pruneBar(h('div', { class: 'itembar' },
    h('div', { class: 'grp' }, g.type !== 'song' && h('button', { class: 'btn small primary', title: 'Add a slide, a Bible verse, pictures, or text', onclick: (e) => popMenu(e.currentTarget, [['Slide', 'Type a new slide', () => editSlide(g, null)], ['Bible verse', 'Look up a passage', () => scriptureDialog(g)], ['Photo / video', 'From your media files', () => addMediaSlides(g)], ['Paste text', 'Turn notes into slides', () => pasteSlides(g)], ['PDF', 'Each page becomes a slide', () => importPdfDialog(g)], ['Folder of pictures', 'Every picture becomes a slide', () => importPicturesDialog(g)], ['PowerPoint / Google Slides', 'Bring in a deck', () => importSlidesDialog(g)]], 'left') }, icon('plus'), 'Add ▾')),
    h('div', { class: 'grp' }, h('button', { class: 'btn small' + (g.music ? ' on' : ''), title: 'Background music that plays while this item is on screen', onclick: () => musicDialog(g) }, icon('music'), g.music ? 'Music: ' + (g.music.name || 'on') : 'Music'), g.type === 'looping' && h('button', { class: 'btn small' + (g.loop && g.loop.on ? ' on' : ''), title: 'Slides advance automatically when this item goes live', onclick: () => loopDialog(g) }, icon('loop'), g.loop && g.loop.on ? `Loop · ${g.loop.seconds}s` : 'Loop'), ['looping', 'announcements', 'countdown'].includes(g.type) && h('button', { class: 'btn small' + (g.countdown ? ' on' : ''), onclick: () => countdownDialog(g) }, icon('clock'), g.countdown ? 'Countdown: ' + cdSummary(g.countdown) : 'Countdown')))),
    selectionBar(g),
    emptyPrompt,
    grid].filter(Boolean));
  fitAll();
}

const toggleSel = (id) => { if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); renderCenter(); };
function selectionBar(g) {
  const picked = g.slides.filter((s) => S.sel.has(s.id));
  S.sel = new Set(picked.map((s) => s.id));
  if (!g.slides.length) return null;
  if (!S.editMode) return null;
  if (!picked.length) return h('div', { class: 'selbar' }, h('b', { text: 'Pick the slides to change' }), h('button', { class: 'btn small', onclick: () => { S.sel = new Set(g.slides.map((x) => x.id)); renderCenter(); } }, 'Select all'), h('button', { class: 'btn small', onclick: () => { S.editMode = false; renderCenter(); } }, 'Done'));
  const n = picked.length;
  return h('div', { class: 'selbar' }, h('b', { text: `${n} slide${n > 1 ? 's' : ''} selected` }),
    h('button', { class: 'btn small primary', onclick: () => (n === 1 ? editSlide(g, picked[0]) : slidesSettings(g, picked)) }, icon('palette'), n === 1 ? 'Edit / style' : 'Style'),
    h('button', { class: 'btn small', onclick: () => { for (const p of [...picked].reverse()) { const i = g.slides.indexOf(p); g.slides.splice(i + 1, 0, { ...p, id: uid() }); } S.sel.clear(); touch(); renderCenter(); renderSide(); } }, 'Duplicate'),
    h('button', { class: 'btn small', onclick: async () => { if (!(await confirmBox(`Delete ${n} slide${n > 1 ? 's' : ''}?`, 'Delete'))) return; g.slides = g.slides.filter((x) => !S.sel.has(x.id)); S.sel.clear(); touch(); renderCenter(); renderSide(); undoToast(`Deleted ${n} slide${n > 1 ? 's' : ''}`); } }, 'Delete'),
    h('button', { class: 'btn small', onclick: () => { S.sel = new Set(g.slides.map((x) => x.id)); renderCenter(); } }, 'Select all'),
    h('button', { class: 'btn small', onclick: () => { S.sel.clear(); S.editMode = false; renderCenter(); } }, 'Done'));
}
/** Settings for several slides at once: which theme they use and what is behind the words. */
async function slidesSettings(g, slides) {
  const same = slides.every((x) => x.theme === slides[0].theme) ? slides[0].theme || '' : '__mixed';
  const themeSel = h('select', {}, ...(same === '__mixed' ? [h('option', { value: '__keep', text: 'Different on each — leave as they are' })] : []), h('option', { value: '', text: 'Same as the item' }), ...allThemes().map((t) => h('option', { value: t.id, text: t.name, selected: same === t.id })));
  let pic = null, vid = null;
  const bgSel = h('select', {}, [['__keep', 'Leave as they are'], ['', 'Plain black'], ['solid', 'A colour'], ['image', 'A picture'], ['video', 'A video']].map(([v, l]) => h('option', { value: v, text: l })));
  const col = h('input', { type: 'color', value: '#1d1146' });
  const picBtn = h('button', { type: 'button', class: 'btn small', text: 'Choose picture…', onclick: async () => { const [m] = await pickMedia({ types: ['image'], multiple: false }); if (m) { pic = m; picBtn.textContent = m.name; } } });
  const vidBtn = h('button', { type: 'button', class: 'btn small', text: 'Choose video…', onclick: async () => { const [m] = await pickMedia({ types: ['video'], multiple: false }); if (m) { if (!/\.(mp4|webm)$/.test(m.file)) return toast('Use an MP4 or WebM video.'); vid = m; vidBtn.textContent = m.name; } } });
  const dim = h('input', { type: 'range', min: 0, max: 85, value: 0 }), dimRow = h('label', { class: 'f' }, 'Darken the picture (optional)', dim);
  const sync = () => { col.style.display = bgSel.value === 'solid' ? '' : 'none'; picBtn.style.display = bgSel.value === 'image' ? '' : 'none'; vidBtn.style.display = bgSel.value === 'video' ? '' : 'none'; dimRow.style.display = bgSel.value === 'image' || bgSel.value === 'video' ? '' : 'none'; };
  bgSel.onchange = sync; sync();
  const r = await modal(`Style ${slides.length === 1 ? 'this slide' : slides.length + ' slides'}`, h('div', { class: 'scrip', style: 'min-width:min(460px,86vw)' },
    h('label', { class: 'f' }, 'Theme (how the words look)', themeSel), h('label', { class: 'f' }, 'Background', bgSel, col, picBtn, vidBtn), dimRow),
    [{ label: 'Cancel', value: null }, { label: 'Apply', cls: 'primary', value: true, action: () => {
      if (bgSel.value === 'image' && !pic) { toast('Choose a picture first.'); return false; }
      if (bgSel.value === 'video' && !vid) { toast('Choose a video first.'); return false; }
      return true; } }]);
  if (!r) return;
  for (const x of slides) {
    if (themeSel.value !== '__keep') x.theme = themeSel.value;
    if (bgSel.value === '__keep') continue;
    const look = { ...(x.look || {}) }; for (const k of ['type', 'c1', 'c2', 'image', 'video', 'dim', 'angle']) delete look[k];
    if (bgSel.value === 'solid') Object.assign(look, { type: 'solid', c1: col.value, c2: col.value });
    else if (bgSel.value === 'image') Object.assign(look, { type: 'image', image: pic.file, dim: Number(dim.value) });
    else if (bgSel.value === 'video') Object.assign(look, { type: 'video', video: vid.file, dim: Number(dim.value) });
    if (Object.keys(look).length) x.look = look; else delete x.look;
  }
  touch(); renderCenter(); renderSide(); fitPreviews && fitPreviews(); refreshLive();
}
/** Type straight into a slide on the dashboard: double-click its words, click away to keep, Esc to undo. */
function editInline(g, s, card) {
  const txt = card.querySelector('.txt'); if (!txt || txt.isContentEditable) return;
  const ref = card.querySelector('.ref'); const hasRef = !!ref && g.type !== 'song' && (s.kind === 'quote' || s.kind === 'scripture' || !!s.ref); // the name / reference line can be changed or cleared too
  const was = s.text || '', wasRef = s.ref || ''; let cancelled = false;
  const editable = (el) => { try { el.contentEditable = 'plaintext-only'; } catch { /* older browsers */ } if (!el.isContentEditable) el.contentEditable = 'true'; el.classList.add('editing'); };
  card.draggable = false; editable(txt);
  if (hasRef) { ref.style.display = ''; ref.textContent = wasRef; ref.dataset.ph = s.kind === 'quote' ? 'Who said it' : 'Reference'; editable(ref); }
  txt.focus();
  const sel = getSelection(); sel.selectAllChildren(txt); sel.collapseToEnd();
  const done = () => {
    txt.removeEventListener('focusout', out); if (hasRef) ref.removeEventListener('focusout', out);
    txt.contentEditable = 'false'; txt.classList.remove('editing'); if (hasRef) { ref.contentEditable = 'false'; ref.classList.remove('editing'); } card.draggable = true;
    const now = cancelled ? was : txt.innerText.replace(/\n+$/, ''), nowRef = hasRef && !cancelled ? ref.innerText.replace(/\s+/g, ' ').trim() : wasRef;
    if (now === was && nowRef === wasRef) { renderCenter(); return; }
    s.text = now; if (hasRef) s.ref = nowRef; touch(); renderCenter(); renderSide(); undoToast('Slide changed');
    if (S.live.slideId === s.id) publish();
    offerSaveToSong(g, s, was);
  };
  const out = (e) => { if (e.relatedTarget && (e.relatedTarget === txt || e.relatedTarget === ref)) return; done(); };
  const keys = (e) => { if (e.key === 'Escape') { cancelled = true; document.activeElement && document.activeElement.blur(); } e.stopPropagation(); };
  txt.addEventListener('focusout', out); txt.addEventListener('keydown', keys); txt.addEventListener('click', (e) => e.stopPropagation());
  if (hasRef) { ref.addEventListener('focusout', out); ref.addEventListener('keydown', keys); ref.addEventListener('click', (e) => e.stopPropagation()); }
}
function slideCard(g, s, i) {
  const isSong = g.type === 'song';
  const color = isSong ? kindColor(s.kind) : '#8b93a1';
  const badge = isSong ? (KIND_BADGE[s.kind] || (/\d+/.exec(s.label) || [''])[0]) : String(i + 1);
  const card = h('div', { class: 'slide', draggable: true, dataset: { id: s.id }, style: `--ring:${color}`, onclick: (e) => { if (S.editMode || e.ctrlKey || e.metaKey || e.shiftKey) { S.editMode = true; toggleSel(s.id); return; } goLive(g.id, s.id); }, ondblclick: (e) => { if (s.media) editSlide(g, s); else editInline(g, s, e.currentTarget); } },
    h('div', { class: 'sh', style: `color:${color}` },
      h('span', { class: 'lab', text: s.label || (s.media ? (s.media.name || (s.media.type === 'video' ? 'Video' : 'Image')) : g.type === 'welcome' ? 'Welcome' : `Slide ${i + 1}`) }),
      h('span', { class: 'cardbtns' }, s.music ? h('button', { class: 'musicdot', title: `Music starts on this slide: ${s.music.name || 'a song'} — click to change or remove`, onclick: (e) => { e.stopPropagation(); musicDialog(g, s); } }, icon('music')) : null, h('button', { class: 'editdot', title: 'Edit this slide', text: '✎', onclick: (e) => { e.stopPropagation(); editSlide(g, s); } }),
      h('button', { class: 'pickdot' + (S.sel.has(s.id) ? ' on' : ''), title: 'Select this slide', onclick: (e) => { e.stopPropagation(); toggleSel(s.id); } }, S.sel.has(s.id) ? '✓' : ''))),
    h('div', { class: 'thumb' },
      s.media ? mediaThumb(s.media) : h('div', { class: 'box' }, h('div', { class: 'txt', text: s.text || (g.type === 'countdown' ? '10:00' : '') }), h('div', { class: 'ref', text: s.ref || '' })),
      badge && h('span', { class: 'bdg', style: `color:${isSong ? color : '#fff'}`, text: badge })));
  const win = ['looping', 'announcements'].includes(g.type) ? slideWindowLabel(s) : '';
  if (win) { card.querySelector('.thumb').append(h('span', { class: 'win', text: win })); if (!slideActive(s)) card.classList.add('inactive'); }
  if (S.live.slideId === s.id && S.live.mode !== undefined) card.classList.toggle('live', true);
  if (S.sel.has(s.id)) card.classList.add('picked');
  const th = card.querySelector('.thumb'); th._slide = !s.text && !s.media && g.type === 'countdown' ? { ...s, text: '10:00' } : withSiblings(g, s);
  if (s.media) th.style.background = '#000'; else applyTheme(th, th.querySelector('.box'), th.querySelector('.txt'), resolveTheme(g, s), { video: true, still: true });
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
  void size;
}));
const fitPreviews = () => requestAnimationFrame(() => document.querySelectorAll('.tprev').forEach((el) => fitText(el.querySelector('.box'), el.querySelector('.txt'), { min: 6, max: 56 })));

// ---------- songs view ----------
function renderSongs() {
  const q = S.songQuery.toLowerCase();
  const songs = S.songs.filter((s) => !q || s.title.toLowerCase().includes(q) || s.lyrics.toLowerCase().includes(q));
  const search = h('input', { type: 'search', placeholder: 'Search songs and lyrics…', value: S.songQuery, style: 'max-width:340px', oninput: (e) => { S.songQuery = e.target.value; const pos = e.target.selectionStart; renderSongs(); const i = $main.querySelector('input[type=search]'); i.focus(); i.setSelectionRange(pos, pos); } });
  $main.replaceChildren(
    h('div', { class: 'view-head' }, h('h2', { text: 'Songs' }), search, h('button', { class: 'btn', onclick: importSongsDialog }, icon('upload'), 'Import songs'), h('button', { class: 'btn primary', onclick: () => songDialog(null) }, icon('plus'), 'New song')),
    songs.length ? h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, ['Title', 'Sections', 'CCLI', '', '', ''].map((t) => h('th', { text: t })))),
      h('tbody', {}, (S.songSort === 'new' ? [...songs].sort((x, y) => y.id - x.id) : songs).map((s) => h('tr', { class: 'row', onclick: () => songDialog(s) },
        h('td', {}, h('b', { text: s.title })),
        h('td', {}, h('span', { class: 'sections' }, s.sections.map((x) => h('span', { class: 'chip', style: `color:${kindColor(x.kind)}`, text: x.label })))),
        h('td', { class: 'sub', text: s.ccli }),
        h('td', {}, S.svc && h('button', { class: 'btn small', text: 'Add to service', onclick: (e) => { e.stopPropagation(); addSongToService(s); } })),
        h('td', {}, h('button', { class: 'icon', title: 'Make a copy', text: '⧉', onclick: (e) => { e.stopPropagation(); duplicateSong(s); } })),
        h('td', {}, h('button', { class: 'icon', title: 'Delete', text: '🗑', onclick: (e) => { e.stopPropagation(); deleteSong(s); } })))))
    ) : h('div', { class: 'empty', text: S.songs.length ? 'No matches.' : 'No songs yet. Add your first song — just paste the lyrics.' }));
}

async function importSongsDialog() {
  let rows = [];
  const list = h('div', { class: 'songpick', style: 'max-height:280px;overflow:auto' });
  const err = h('div', { class: 'err' }), summary = h('div', { class: 'sub' });
  const have = () => new Set(S.songs.map((x) => x.title.trim().toLowerCase()));
  const draw = () => {
    const h0 = have();
    rows.forEach((r) => { r.dup = h0.has(r.title.trim().toLowerCase()); });
    list.replaceChildren(...rows.map((r) => h('label', { style: 'display:flex;gap:8px;align-items:center;padding:4px 6px' },
      h('input', { type: 'checkbox', checked: r.on, onchange: (e) => { r.on = e.target.checked; draw(); } }),
      h('input', { type: 'text', value: r.title, style: 'flex:1', oninput: (e) => { r.title = e.target.value; } }),
      h('span', { class: 'sub', text: r.dup ? 'already in library' : r.sections + ' sections' }))));
    const n = rows.filter((r) => r.on).length;
    summary.textContent = rows.length ? `${n} of ${rows.length} will be added. Songs already in the library are unticked.` : 'Choose files or paste songs to see them here.';
  };
  const add = (name, text) => {
    for (const s of parseSongText(name, text)) {
      const sections = parseLyrics(s.lyrics).length; if (!sections) continue;
      const dup = have().has(s.title.trim().toLowerCase()) || rows.some((r) => r.title.trim().toLowerCase() === s.title.trim().toLowerCase());
      rows.push({ ...s, sections, on: !dup });
    }
    draw();
  };
  const readSongFiles = async (files) => { err.textContent = ''; for (const f of files) { if (f.size > 500000) { err.textContent = `“${f.name}” is too large to be a song and was skipped.`; continue; } add(f.name, await f.text()); } };
  const file = h('input', { type: 'file', multiple: true, class: 'hidden', accept: '.txt,.cho,.crd,.chordpro,.pro,.pro6,.xml,.onsong,text/plain,application/xml,text/xml', onchange: async () => { await readSongFiles([...file.files]); file.value = ''; } });
  const zone = h('div', { class: 'dropzone', ondragover: (e) => { e.preventDefault(); zone.classList.add('over'); }, ondragleave: () => zone.classList.remove('over'), ondrop: async (e) => { e.preventDefault(); zone.classList.remove('over'); await readSongFiles([...e.dataTransfer.files]); } },
    icon('upload'), h('span', { text: 'Drop song files here, or ' }), h('button', { class: 'btn small', type: 'button', onclick: () => file.click() }, 'Choose files'), file);
  const paste = h('textarea', { rows: 6, placeholder: 'Or paste several songs here. Put a line of --- between songs, and the song title on the first line of each.' });
  const body = h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(620px,86vw)' },
    zone, h('div', { class: 'sub', text: 'Works with ProPresenter 6 (.pro6), OpenSong, ChordPro, OpenLyrics and plain text — many files at once. Chords are removed, and each song is split into Verse / Chorus sections.' }),
    paste, h('button', { class: 'btn small', type: 'button', text: 'Add pasted songs', onclick: () => { add('Pasted song', paste.value); paste.value = ''; } }), list, summary, err);
  draw();
  const r = await modal('Import songs', body, [{ label: 'Cancel', value: null }, { label: 'Import', cls: 'primary', action: async () => {
    const pick = rows.filter((x) => x.on && x.title.trim()); if (!pick.length) { err.textContent = 'Nothing selected to import.'; return false; }
    try {
      const res = await api('/songs/bulk', { method: 'POST', body: { songs: pick.map((x) => ({ title: x.title, ccli: x.ccli, copyright: x.copyright, lyrics: x.lyrics, sections: parseLyrics(x.lyrics) })) } });
      S.songs = [...S.songs, ...res.songs].sort((a, b) => a.title.localeCompare(b.title)); cache.set('songs', S.songs);
      return res.imported;
    } catch (e) { err.textContent = e.offline ? 'You are offline — import once you reconnect.' : e.message; return false; }
  } }]);
  if (r) { renderSongs(); toast(`Imported ${r} song${r === 1 ? '' : 's'}`); }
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
  let arr = ((song && song.arrangement && song.arrangement.length && (song.sections || []).length === sections.length) ? song.arrangement : sections.map((_, i) => i)).map((idx) => ({ id: uid(), idx })); // if the lyrics now split into different sections, start the order afresh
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
  // live view of the slides these lyrics will make, in the order the song plays
  const spHead = h('div', { class: 'sub', style: 'margin-bottom:8px' }), spGrid = h('div', { class: 'sprev' });
  let spTimer = 0;
  function drawSlides() {
    const slides = sectionsToSlides(sections, Number(f.per.value) || 4, arr.map((a) => a.idx), null);
    spHead.textContent = slides.length ? `Slides — ${slides.length} in this song` : 'Slides will show here as you type';
    const theme = resolveTheme(null, null);
    spGrid.replaceChildren(...slides.map((sl, i) => {
      const txt = h('div', { class: 'txt', text: sl.text }), box = h('div', { class: 'box' }, txt), scr = h('div', { class: 'screen tprev' }, box);
      applyTheme(scr, box, txt, theme);
      return h('div', { class: 'spc' }, h('div', { class: 'sub spl', style: `color:${kindColor(sl.kind)}`, text: `${i + 1} · ${sl.label}` }), scr);
    }));
    requestAnimationFrame(() => spGrid.querySelectorAll('.tprev').forEach((el) => fitText(el.querySelector('.box'), el.querySelector('.txt'))));
  }
  const queueSlides = () => { clearTimeout(spTimer); spTimer = setTimeout(drawSlides, 120); };
  f.lyrics.addEventListener('input', queueSlides); f.per.addEventListener('change', drawSlides);
  const origDraw = draw; draw = function () { origDraw(); queueSlides(); };
  const body = h('div', { class: 'songed' }, h('div', { class: 'songed-form', style: 'display:flex;flex-direction:column;gap:14px;min-width:0' },
    h('label', { class: 'f' }, 'Title', f.title),
    h('div', { style: 'display:grid;grid-template-columns:1fr 2fr 1fr;gap:10px' }, h('label', { class: 'f' }, 'CCLI #', f.ccli), h('label', { class: 'f' }, 'Copyright', f.copy), h('label', { class: 'f' }, 'Per slide', f.per)),
    h('label', { class: 'f' }, 'Lyrics', f.lyrics, h('span', { class: 'sub', text: 'Separate sections with a blank line and start each with its name (Verse 1, Chorus, Bridge). To repeat a section, just add its name again, or drag it into the arrangement below.' })),
    h('div', {}, h('div', { class: 'sub', style: 'margin-bottom:6px', text: 'Arrangement — the order this song plays (drag to reorder, × to remove)' }), arrBox),
    h('div', {}, h('div', { class: 'sub', style: 'margin-bottom:6px', text: 'Add a section' }), palette), err),
    h('div', { class: 'songed-prev' }, spHead, spGrid));
  drawSlides();
  const btns = [{ label: 'Cancel', value: null }, { label: 'Save', cls: 'primary', action: async () => {
    if (!f.title.value.trim()) { err.textContent = 'Please enter a title.'; return false; }
    if (!sections.length) { err.textContent = 'Add some lyrics first.'; return false; }
    if (!arr.length) { err.textContent = 'The arrangement is empty. Add at least one section.'; return false; }
    try {
      const payload = { title: f.title.value, ccli: f.ccli.value, copyright: f.copy.value, lyrics: f.lyrics.value, sections, arrangement: arr.map((a) => a.idx), perSlide: Number(f.per.value) };
      const saved = song ? await api('/songs/' + song.id, { method: 'PUT', body: payload }) : await api('/songs', { method: 'POST', body: payload });
      S.songs = song ? S.songs.map((x) => (x.id === saved.id ? saved : x)) : [...S.songs, saved];
      S.songs.sort((a, b) => a.title.localeCompare(b.title)); cache.set('songs', S.songs);
      if (song) await syncServiceSongs(song, saved);
      return saved;
    } catch (e) { err.textContent = e.offline ? 'You are offline — songs can be edited once you reconnect.' : e.message; return false; }
  } }];
  const r = await modal(song ? 'Edit song' : 'New song', body, btns);
  if (r) renderSongs();
}

function insertGroup(g, index) {
  const at = index == null || index < 0 || index > S.svc.groups.length ? S.svc.groups.length : index;
  S.svc.groups.splice(at, 0, g); touch(); S.itemId = g.id;
  if (S.view !== 'item' && S.view !== 'home') S.view = 'item'; if (S.view === 'home') S.view = 'item';
  renderSide(); renderCenter(); renderFoot();
}
/** The copyright / CCLI line to show with a song, per this device's choice (Account → "Song credits"). */
function songFooter(song) {
  const where = localStorage.getItem('wp_songfooter') || 'last';
  const text = [song.copyright, song.ccli ? 'CCLI Song # ' + song.ccli : ''].filter(Boolean).join('  ·  ');
  return where === 'off' || !text ? null : { text, where };
}
/** A short fingerprint of a song's slides, remembered on each copy in a service so we can tell later whether the copy is still untouched. */
const slidesSig = (slides) => { let x = 5381; for (const ch of slides.map((s) => s.text).join('\u0001')) x = ((x * 33) ^ ch.charCodeAt(0)) >>> 0; return x.toString(36); };
/** A song's slides, with a blank one first so the screen is clean until you are ready for the words. */
const songSlides = (song) => { const s = sectionsToSlides(song.sections, song.perSlide || 4, song.arrangement, songFooter(song)); return s.length ? [{ id: uid(), kind: 'intro', text: '', label: 'Blank' }, ...s] : s; };
async function duplicateSong(s) {
  try {
    const { id, ...rest } = s; const saved = await api('/songs', { method: 'POST', body: { ...rest, title: s.title + ' (copy)' } });
    S.songs = [...S.songs, saved].sort((x, y) => x.title.localeCompare(y.title)); cache.set('songs', S.songs); renderSongs(); toast('Made a copy');
  } catch (e) { toast(e.offline ? 'You are offline — songs can be copied once you reconnect.' : e.message); }
}
function deleteSong(s) {
  const was = S.songs;
  deferDelete(`Deleted “${s.title}”`, () => { S.songs = S.songs.filter((x) => x.id !== s.id); cache.set('songs', S.songs); renderSongs(); },
    () => { S.songs = was; cache.set('songs', S.songs); if (S.view === 'songs') renderSongs(); },
    () => api('/songs/' + s.id, { method: 'DELETE' }));
}
function addSongToService(song, index) {
  if (!S.svc) return toast('Open a service first');
  { const slides = songSlides(song); insertGroup({ id: uid(), type: 'song', title: song.title, songId: song.id, built: slidesSig(slides), notes: '', slides }, index); }
  toast(`Added “${song.title}”`);
}
async function addScriptureToService(refText, abbr, index) {
  if (!S.svc) return toast('Open a service first');
  try {
    const d = await api(`/bible/passage?t=${encodeURIComponent(abbr)}&ref=${encodeURIComponent(refText)}`);
    const slides = passageSlides(d, { maxChars: Number(localStorage.getItem('wp_pref_vsize') || 220), numbers: localStorage.getItem('wp_pref_vnums') !== '0' });
    insertGroup({ id: uid(), type: 'sermon', title: formatRef(d.book.name, d.verses, d.ends), notes: '', slides }, index);
    toast(`Added ${formatRef(d.book.name, d.verses, d.ends)}`);
  } catch (e) { toast(e.offline ? 'Scripture lookup needs a connection.' : e.message); }
}
function addMediaToService(m, index) {
  if (!S.svc) return toast('Open a service first');
  if (m.type === 'audio') return toast('Drop music onto an item or one of its slides to play it there.');
  insertGroup({ id: uid(), type: 'looping', title: mBase(m).replace(/\.[^.]+$/, '').slice(0, 60), notes: '', loop: { on: false, seconds: 8 }, slides: [{ id: uid(), kind: 'media', label: '', text: '', ref: '', media: { file: m.file, type: m.type, name: mBase(m), fit: 'contain', loop: false, mute: false } }] }, index);
  toast(`Added “${mBase(m)}”`);
}

// ---------- library panel: songs, scripture and media beside the service; click or drag to add ----------
const LIB_MIME = 'application/x-wp-lib';
let libDragKind = ''; document.addEventListener('dragend', () => { libDragKind = ''; const l = document.querySelector('.lib'); if (l) l.classList.remove('away'); });
document.addEventListener('drop', () => { const l = document.querySelector('.lib'); if (l) l.classList.remove('away'); });
const libDrag = (e, data) => { setTimeout(() => document.querySelector('.lib') && document.querySelector('.lib').classList.add('away'), 0); libDragKind = data.audio ? 'audio' : data.kind; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData(LIB_MIME, JSON.stringify(data)); e.dataTransfer.setData('text/plain', ''); dragId = null; };
/** Drop a picture or video from the Library on a song: it becomes the background of every slide in that song. */
function setItemBackground(g, m) {
  const isVid = /\.(mp4|webm)$/i.test(m.file), isImg = /\.(jpe?g|png|gif|webp)$/i.test(m.file);
  if (!isVid && !isImg) return toast(m.type === 'audio' ? 'That is music, not a picture or video.' : 'Use a picture, or an MP4 or WebM video.');
  const BG = ['type', 'c1', 'c2', 'image', 'video', 'dim', 'angle'];
  const look = { ...(g.look || {}) }; for (const k of BG) delete look[k];
  Object.assign(look, isVid ? { type: 'video', video: m.file, dim: 0 } : { type: 'image', image: m.file, dim: 0 });
  g.look = look;
  for (const x of g.slides) if (x.look) { const l = { ...x.look }; for (const k of BG) delete l[k]; if (Object.keys(l).length) x.look = l; else delete x.look; }
  touch(); renderCenter(); renderSide(); refreshLive(); if (S.live.groupId === g.id) publish();
  toast(`Background set for “${g.title || 'this item'}”`);
}
/** The middle of the screen takes drops too: songs and verses are added to the end of the playlist; on a song's page a picture or video becomes the background of the whole song. */
/** Music dropped from the Library: on a slide it starts with that slide; on an item it plays under the whole item. */
function setMusicFor(g, s, a) {
  const tgt = s || g; const keep = tgt.music;
  tgt.music = { file: a.file, name: mBase(a).replace(/\.[^.]+$/, ''), volume: keep ? keep.volume : 70, fadeIn: keep ? keep.fadeIn : 4, fadeOut: keep ? keep.fadeOut : 3 };
  touch(); renderCenter(); renderSide();
  if (S.live.groupId === g.id) { syncMusicForGroup(); publish({ force: true }); }
  toast(s ? `“${tgt.music.name}” will start on this slide` : `“${tgt.music.name}” will play under “${g.title || (GROUP_TYPES[g.type] || {}).label || 'this item'}”`);
}
/** A picture or video dropped on a looping item joins its loop as one more slide. */
function addToLoop(g, m, after) {
  if (m.type === 'audio') return toast('Music is added from an item’s Music button.');
  const sl = { id: uid(), kind: 'media', label: '', text: '', ref: '', media: { file: m.file, type: m.type, name: mBase(m), fit: 'contain', loop: false, mute: false } };
  const i = after ? g.slides.findIndex((x) => x.id === after) : -1; if (i >= 0) g.slides.splice(i + 1, 0, sl); else g.slides.push(sl);
  touch(); renderCenter(); renderSide(); toast(`Added “${mBase(m)}” to the loop`);
}
function setSlideBackground(g, s, m) {
  const isVid = /\.(mp4|webm)$/i.test(m.file), isImg = /\.(jpe?g|png|gif|webp)$/i.test(m.file);
  if (!isVid && !isImg) return toast(m.type === 'audio' ? 'That is music, not a picture or video.' : 'Use a picture, or an MP4 or WebM video.');
  const look = { ...(s.look || {}) }; for (const k of ['type', 'c1', 'c2', 'image', 'video', 'dim', 'angle']) delete look[k];
  s.look = Object.assign(look, isVid ? { type: 'video', video: m.file, dim: 0 } : { type: 'image', image: m.file, dim: 0 });
  touch(); renderCenter(); renderSide(); refreshLive(); if (S.live.slideId === s.id) publish();
  toast('Background set for this slide');
}
function wireMainDrop(el) {
  // a picture or video dropped on a slide becomes that slide's background; dropped elsewhere on the page, the whole item's
  const bgTarget = () => { const g = S.view === 'item' && curGroup(); return g && !['looping', 'countdown'].includes(g.type) && !g.slides.every((x) => x.media) ? g : null; };
  const loopTarget = () => { const g = S.view === 'item' && curGroup(); return g && g.type === 'looping' ? g : null; };
  const cardOf = (e) => { const c = e.target.closest && e.target.closest('.slide[data-id]'); return c ? c : null; };
  const clearOver = () => { el.classList.remove('bgover'); el.querySelectorAll('.slide.bgover').forEach((x) => x.classList.remove('bgover')); };
  el.addEventListener('dragover', (e) => {
    if (!S.svc || !e.dataTransfer.types.includes(LIB_MIME)) return; e.preventDefault(); clearOver();
    const c = (libDragKind === 'audio' && S.view === 'item') || (libDragKind === 'media' && (bgTarget() || loopTarget())) ? cardOf(e) : null; if (c) c.classList.add('bgover'); else el.classList.add('bgover');
  });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) clearOver(); });
  el.addEventListener('drop', (e) => {
    const card = cardOf(e); clearOver(); const raw = e.dataTransfer.getData(LIB_MIME); if (!raw || !S.svc) return; e.preventDefault();
    try {
      const data = JSON.parse(raw), g = bgTarget(), lg = loopTarget();
      { const am = data.kind === 'media' ? S.media.find((x) => x.id === data.id) : null, ig = S.view === 'item' && curGroup();
        if (am && am.type === 'audio') { if (!ig) return toast('Open an item first, then drop the music on it or on one of its slides.'); const s = card && ig.slides.find((x) => x.id === card.dataset.id); return setMusicFor(ig, s || null, am); } }
      if (data.kind === 'media' && lg) { const m = S.media.find((x) => x.id === data.id); if (m) addToLoop(lg, m, card && card.dataset.id); }
      else if (data.kind === 'media' && g) { const m = S.media.find((x) => x.id === data.id); const s = card && g.slides.find((x) => x.id === card.dataset.id); if (m && s && !s.media) setSlideBackground(g, s, m); else if (m) setItemBackground(g, m); }
      else dropToService(data, S.svc.groups.length);
    } catch { /* ignore a bad drop */ }
  });
}
function dropToService(data, index) {
  if (data.kind === 'song') { const s = S.songs.find((x) => x.id === data.id); if (s) addSongToService(s, index); }
  else if (data.kind === 'scripture') addScriptureToService(data.ref, data.t, index);
  else if (data.kind === 'media') { const m = S.media.find((x) => x.id === data.id); if (m) addMediaToService(m, index); }
}
function libDropIndex(list, e) {
  const items = [...list.querySelectorAll('.item')];
  const i = items.findIndex((el) => { const r = el.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
  return i < 0 ? items.length : i;
}
function wireLibDrop(list) {
  const clear = () => list.querySelectorAll('.libover,.bgover').forEach((x) => x.classList.remove('libover', 'bgover'));
  // a picture or video dropped ON an item becomes that item's background; dropped between items or below them it is added as its own item
  const onItem = (e) => { if (libDragKind !== 'media' && libDragKind !== 'audio') return null; const el = e.target.closest && e.target.closest('.item[data-id]'); const g = el && S.svc && S.svc.groups.find((x) => x.id === el.dataset.id); return g && (libDragKind === 'audio' || g.type !== 'countdown') ? { el, g } : null; };
  list.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes(LIB_MIME) || !S.svc) return;
    e.preventDefault(); clear();
    const hit = onItem(e); if (hit) return hit.el.classList.add('bgover');
    const items = [...list.querySelectorAll('.item')], i = libDropIndex(list, e);
    (items[i] || list.querySelector('.additem') || list).classList.add('libover');
  });
  list.addEventListener('dragleave', (e) => { if (!list.contains(e.relatedTarget)) clear(); });
  list.addEventListener('drop', (e) => {
    const raw = e.dataTransfer.getData(LIB_MIME); if (!raw || !S.svc) return;
    e.preventDefault(); const hit = onItem(e), i = libDropIndex(list, e); clear();
    try { const data = JSON.parse(raw); if (hit && data.kind === 'media') { const m = S.media.find((x) => x.id === data.id); if (m && m.type === 'audio') return setMusicFor(hit.g, null, m); if (m) return hit.g.type === 'looping' ? addToLoop(hit.g, m) : setItemBackground(hit.g, m); } dropToService(data, i); } catch { /* ignore a bad drop */ }
  });
}
let $lib = null;
function renderLib() {
  const shell = document.querySelector('.shell'); if (!shell) return;
  shell.classList.toggle('withlib', !!S.lib.open);
  const keep = S.lib.open && $lib && $lib.isConnected && !$lib.classList.contains('out') ? $lib : null; // switching tabs refills the open panel instead of sliding it out and in again
  if ($lib && !keep) { $lib.remove(); $lib = null; }
  shell.querySelector('.libhandle')?.remove();
  if (!S.lib.open) { shell.append(h('button', { class: 'libhandle', title: 'Open the Library: songs, Bible verses, pictures and video', onclick: toggleLib }, 'Library')); return; }
  const tabBtn = (id, label) => h('button', { class: 'tab' + (S.lib.tab === id ? ' on' : ''), text: label, onclick: () => { S.lib.tab = id; renderLib(); } });
  const body = h('div', { class: 'libbody' });
  const hint = h('div', { class: 'sub libhint', text: S.svc ? 'Click + or drag into the service list.' : 'Open a service to add to it.' });
  const input = h('input', { type: 'search', placeholder: S.lib.tab === 'songs' ? 'Search songs and lyrics…' : S.lib.tab === 'scripture' ? 'e.g. John 3:16-18' : S.lib.tab === 'audio' ? 'Search music…' : 'Search media…', value: S.lib.q[S.lib.tab] || '', autocomplete: 'off' });
  const tsel = S.lib.tab === 'scripture' ? h('select', { class: 'libsel' }, S.translations.map((t) => h('option', { value: t.abbr, text: t.abbr, selected: t.abbr === S.bibleAbbr }))) : null;
  const row = (title, sub, data, onAdd, extra) => h('div', { class: 'librow', draggable: true, ondragstart: (e) => libDrag(e, data), ondblclick: onAdd },
    extra || null, h('div', { class: 'lt' }, h('div', { class: 'l1', text: title }), sub && h('div', { class: 'l2', text: sub })),
    h('button', { class: 'icon', title: 'Add to service', text: '＋', onclick: (e) => { e.stopPropagation(); onAdd(); } }));
  let seq = 0;
  const fill = async () => {
    const q = input.value.trim(); S.lib.q[S.lib.tab] = input.value;
    if (S.lib.tab === 'songs') {
      const ql = q.toLowerCase();
      const hits = S.songs.filter((s) => !ql || s.title.toLowerCase().includes(ql) || s.lyrics.toLowerCase().includes(ql)).slice(0, 120);
      body.replaceChildren(...(hits.length ? hits.map((s) => row(s.title, s.author || (s.ccli ? 'CCLI ' + s.ccli : ''), { kind: 'song', id: s.id }, () => addSongToService(s))) : [h('div', { class: 'empty' }, S.songs.length ? 'No matches.' : [h('div', { text: 'No songs yet.' }), h('button', { class: 'btn small primary', style: 'margin-top:10px', text: 'Add your first song', onclick: () => { S.view = 'songs'; renderMain(); } })])]));
    } else if (S.lib.tab === 'audio') {
      const ql = q.toLowerCase(); let playing = null;
      const hits = S.media.filter((m) => m.type === 'audio' && (!ql || m.name.toLowerCase().includes(ql)));
      hint.textContent = hits.length ? 'Drag music onto an item to play under all its slides, or onto one slide to start there.' : '';
      body.replaceChildren(...(hits.length ? hits.map((m) => {
        const row = h('div', { class: 'librow audiorow', draggable: true, title: mBase(m) + ' — drag onto an item or a slide', ondragstart: (e) => libDrag(e, { kind: 'media', id: m.id, audio: true }) },
          h('button', { class: 'icon', title: 'Listen', onclick: (e) => { e.stopPropagation(); const b = e.currentTarget; if (playing && playing.b === b) { playing.a.pause(); playing = null; b.textContent = '▶'; return; } if (playing) { playing.a.pause(); playing.b.textContent = '▶'; } const au = new Audio(mediaUrl(m.file)); au.volume = 0.7; au.play().catch(() => {}); au.onended = () => { b.textContent = '▶'; playing = null; }; playing = { a: au, b }; b.textContent = '❚❚'; } }, '▶'),
          h('div', { class: 'grow' }, h('b', { text: mBase(m).replace(/\.[^.]+$/, '') }), h('span', { class: 'sub', text: fmtSize(m.size) })),
          (S.view === 'item' && curGroup()) ? h('button', { class: 'icon', text: '♪', title: 'Play under this whole item', onclick: (e) => { e.stopPropagation(); setMusicFor(curGroup(), null, m); } }) : null);
        return row;
      }) : [h('div', { class: 'empty' }, 'No music yet.', h('div', { class: 'sub', text: 'Upload songs on the Media files page (MP3, M4A, OGG, WAV or FLAC).' }))]));
    } else if (S.lib.tab === 'media') {
      const ql = q.toLowerCase();
      const hits = S.media.filter((m) => m.type !== 'audio' && (!ql || m.name.toLowerCase().includes(ql)));
      body.replaceChildren(...(hits.length ? [h('div', { class: 'libmedia' }, hits.map((m) => h('div', { class: 'libtile', draggable: true, title: mBase(m) + ' — click + or drag', ondragstart: (e) => libDrag(e, { kind: 'media', id: m.id }), ondblclick: () => addMediaToService(m) },
        mediaThumb({ file: m.file, type: m.type, fit: 'cover' }, { bare: true }), h('button', { class: 'icon', text: '＋', title: 'Add to the service as its own item', onclick: (e) => { e.stopPropagation(); addMediaToService(m); } }), (S.view === 'item' && curGroup() && !['looping', 'countdown'].includes(curGroup().type)) ? h('button', { class: 'icon bgbtn', text: '🖼', title: 'Use as the background of this whole item', onclick: (e) => { e.stopPropagation(); setItemBackground(curGroup(), m); } }) : (S.view === 'item' && curGroup() && curGroup().type === 'looping' ? h('button', { class: 'icon bgbtn', text: '↻', title: 'Add to this loop', onclick: (e) => { e.stopPropagation(); addToLoop(curGroup(), m); } }) : null), h('div', { class: 'l2', text: mBase(m) }))))] : [h('div', { class: 'empty', text: 'No pictures or videos yet — upload them on the Media files page.' })]));
    } else {
      const my = ++seq; if (!q) { body.replaceChildren(h('div', { class: 'empty', text: 'Type a passage, like Romans 8:28-30 or Psalm 23.' })); return; }
      try {
        const d = await api(`/bible/passage?t=${encodeURIComponent(tsel.value)}&ref=${encodeURIComponent(q)}`); if (my !== seq) return;
        const label = formatRef(d.book.name, d.verses, d.ends) + ' (' + d.translation + ')';
        body.replaceChildren(row(label, d.verses.length + ' verse' + (d.verses.length > 1 ? 's' : ''), { kind: 'scripture', ref: q, t: tsel.value }, () => addScriptureToService(q, tsel.value)), h('div', { class: 'libverses' }, verseHtml(d.verses.slice(0, 12))));
      } catch (e) { if (my === seq) body.replaceChildren(h('div', { class: 'empty', text: e.offline ? 'Scripture lookup needs a connection.' : e.message })); }
    }
  };
  let tm = 0; input.oninput = () => { clearTimeout(tm); tm = setTimeout(fill, S.lib.tab === 'scripture' ? 300 : 60); };
  if (tsel) tsel.onchange = () => { S.bibleAbbr = tsel.value; localStorage.setItem('wp_pref_bible', tsel.value); fill(); };
  const kids = [h('div', { class: 'libhead' }, h('b', { text: 'Library' }), h('span', { class: 'sub', text: 'drag or click + to add' }), h('button', { class: 'icon', title: 'Hide', text: '✕', onclick: toggleLib })),
    h('div', { class: 'seg libseg' }, tabBtn('songs', 'Songs'), tabBtn('scripture', 'Bible'), tabBtn('media', 'Media'), tabBtn('audio', 'Audio')),
    h('div', { class: 'libsearch' }, input, tsel), hint, body];
  if (keep) keep.replaceChildren(...kids); else { $lib = h('div', { class: 'lib' }, ...kids); shell.append($lib); }
  fill();
}
function toggleLib() {
  const closing = S.lib.open && $lib;
  S.lib.open = !S.lib.open; localStorage.setItem('wp_lib2', S.lib.open ? '1' : '0');
  if (closing) { $lib.classList.add('out'); setTimeout(renderLib, 180); } else renderLib();
}
addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.lib.open && !document.querySelector('dialog[open], .popmenu, .navdrawer')) { const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) && t.value) return; toggleLib(); } });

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
  refreshSongsOnOpen();
  S.undo = []; S.redo = []; S.snap = snapNow();
  S.itemId = S.svc.groups[0] ? S.svc.groups[0].id : null;
  if (S.view === 'item' && !S.itemId) S.view = 'home';
}

/** Opening a service brings its songs up to date with the library, but only copies nobody edited by hand. */
function refreshSongsOnOpen() {
  let n = 0;
  for (const g of S.svc.groups) {
    if (g.type !== 'song' || !g.songId) continue;
    const song = S.songs.find((x) => x.id === g.songId); if (!song) continue;
    const fresh = songSlides(song), sig = slidesSig(fresh);
    if (!g.built) { if (slidesSig(g.slides) === sig) { g.built = sig; n += 0.001; } continue; } // older copy: remember it matches the library
    if (sig === g.built || slidesSig(g.slides) !== g.built) continue; // library unchanged, or this copy was edited here
    g.slides = fresh; g.title = song.title; g.built = sig; n++;
  }
  if (n) { touch(); const k = Math.floor(n); if (k) toast(k === 1 ? 'Updated a song from the library' : `Updated ${k} songs from the library`); }
}

function touch() { // mark edited -> autosave
  recordUndo();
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
    if (S.svc === svc && r.merged) { // combined with a teammate's changes on the server
      if (snapshot === JSON.stringify([svc.title, svc.date, svc.groups, svc.theme])) {
        Object.assign(svc, { groups: r.groups, title: r.title, date: r.date, theme: r.theme, version: r.version, updatedAt: r.updatedAt });
        S.dirty = false; S.saveState = 'saved'; S.savedAt = new Date(); cache.del('pending_' + svc.id); cache.set('svc_' + svc.id, r);
        if (!groupById(S.itemId)) S.itemId = svc.groups[0] && svc.groups[0].id;
        renderSide(); renderCenter(); refreshLive(); toast('Combined with changes from ' + (r.mergedWith || 'a teammate'));
      } else setTimeout(retrySave, 100);
    } else if (S.svc === svc) {
      svc.version = r.version; svc.updatedAt = r.updatedAt;
      if (snapshot === JSON.stringify([svc.title, svc.date, svc.groups, svc.theme])) { S.dirty = false; S.saveState = 'saved'; cache.del('pending_' + svc.id); }
      else { cache.set('pending_' + svc.id, { title: svc.title, date: svc.date, groups: svc.groups, theme: svc.theme || '', baseVersion: svc.version }); setTimeout(retrySave, 100); }
      cache.set('svc_' + svc.id, { ...r, groups: JSON.parse(snapshot)[2], title: svc.title });
      const row = S.services.find((x) => x.id === svc.id); if (row) { row.title = svc.title; row.updatedAt = r.updatedAt; row.version = r.version; }
    }
  } catch (e) {
    if (e.status === 409) { S.conflict = { current: e.data.current, merged: e.data.merged, conflicts: e.data.conflicts, by: e.data.by }; S.saveState = 'conflict'; renderCenter(); if (e.data.conflicts) reviewConflict(); }
    else if (e.offline) S.saveState = 'offline';
    else { S.saveState = 'offline'; toast('Could not save: ' + e.message); }
  } finally { saving = false; updateStatus(); }
}
function conflictBanner() {
  const C = S.conflict;
  return h('div', { class: 'banner' }, h('span', { text: C.conflicts ? 'You and ' + (C.by || 'a teammate') + ' changed the same items.' : 'Someone else changed this service while you were editing.' }), h('div', { class: 'spacer' }),
    C.conflicts && h('button', { class: 'btn small primary', text: 'Review', onclick: reviewConflict }),
    h('button', { class: 'btn small', text: 'Use their version', onclick: () => { cache.del('pending_' + S.svc.id); S.svc = C.current; S.conflict = null; S.dirty = false; S.saveState = 'saved'; S.snap = snapNow(); renderMain(); } }),
    h('button', { class: 'btn small' + (C.conflicts ? '' : ' primary'), text: 'Keep mine', onclick: () => { S.svc.version = C.current.version; S.conflict = null; S.saveState = 'unsaved'; renderMain(); retrySave(); } }));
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
  const time = h('input', { type: 'time', value: '10:00' });
  let templates = []; try { templates = await api('/templates'); } catch { /* offline: no templates */ }
  const copy = h('select', {}, h('option', { value: '', text: 'Start empty' }), templates.length ? h('optgroup', { label: 'Templates' }, ...templates.map((t) => h('option', { value: 't' + t.id, text: `${t.name} (${t.items} item${t.items === 1 ? '' : 's'})` }))) : null, h('optgroup', { label: 'Copy a service' }, ...S.services.map((s) => h('option', { value: s.id, text: `Copy of “${s.title}”${s.date ? ' (' + s.date + ')' : ''}` }))));
  const del = h('button', { class: 'btn small danger hidden', type: 'button', text: 'Delete this template', onclick: async () => {
    const id = Number(copy.value.slice(1)); if (!(await confirmBox('Delete this template? Services already made from it are not affected.'))) return;
    await api('/templates/' + id, { method: 'DELETE' }); copy.querySelector(`option[value="t${id}"]`).remove(); copy.value = ''; del.classList.add('hidden');
  } });
  copy.addEventListener('change', () => del.classList.toggle('hidden', !copy.value.startsWith('t')));
  const r = await modal('New service', h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(420px,86vw)' }, h('label', { class: 'f' }, 'Title', title), h('label', { class: 'f' }, 'Date', date), h('label', { class: 'f' }, 'Start time', time), h('label', { class: 'f' }, 'Start from', copy), del),
    [{ label: 'Cancel', value: null }, { label: 'Create', cls: 'primary', action: async () => { try { return await api('/services', { method: 'POST', body: { title: title.value, date: date.value, time: time.value, copyFrom: copy.value && !copy.value.startsWith('t') ? copy.value : undefined, templateId: copy.value.startsWith('t') ? Number(copy.value.slice(1)) : undefined } }); } catch (e) { toast(e.offline ? 'You are offline.' : e.message); return false; } } }]);
  if (!r) return;
  S.services.unshift({ id: r.id, title: r.title, date: r.date, time: r.time || '', version: r.version, updatedAt: r.updatedAt }); cache.set('services', S.services);
  cache.set('svc_' + r.id, r);
  await openService(r.id); S.view = S.itemId ? 'item' : 'home'; renderMain();
}
async function duplicateService(s) {
  try { const r = await api('/services', { method: 'POST', body: { title: s.title + ' (copy)', date: '', copyFrom: s.id } }); S.services.unshift({ id: r.id, title: r.title, date: r.date, version: r.version, updatedAt: r.updatedAt }); renderCenter(); toast('Duplicated'); } catch (e) { toast(e.message); }
}
function deleteService(s) {
  const was = S.services, wasOpen = S.svc && S.svc.id === s.id ? { svc: S.svc, itemId: S.itemId } : null;
  deferDelete(`Deleted “${s.title}”`, () => {
    S.services = S.services.filter((x) => x.id !== s.id); cache.set('services', S.services);
    if (wasOpen) { S.svc = null; S.itemId = null; cache.del('open_service'); }
    renderMain(); renderSide();
  }, () => {
    S.services = was; cache.set('services', S.services);
    if (wasOpen) { S.svc = wasOpen.svc; S.itemId = wasOpen.itemId; cache.set('open_service', s.id); }
    renderMain(); renderSide();
  }, () => api('/services/' + s.id, { method: 'DELETE' }));
}
const fmtClock = (t) => { if (!/^\d\d:\d\d$/.test(t || '')) return '—'; const [h24, m] = t.split(':').map(Number); return `${h24 % 12 || 12}:${String(m).padStart(2, '0')} ${h24 < 12 ? 'AM' : 'PM'}`; };
/** Name, date and start time of a service. The start time is what a "service starts in…" countdown counts down to. */
async function editServiceDetails(s) {
  const title = h('input', { type: 'text', value: s.title, maxlength: 120 }), date = h('input', { type: 'date', value: s.date || '' }), time = h('input', { type: 'time', value: s.time || '' });
  const r = await modal('Edit service', h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(420px,86vw)' },
    h('label', { class: 'f' }, 'Name', title), h('label', { class: 'f' }, 'Date', date), h('label', { class: 'f' }, 'Start time', time, h('span', { class: 'sub', text: 'A countdown set to “this service’s start time” counts down to this.' }))),
    [{ label: 'Cancel', value: null }, { label: 'Save', cls: 'primary', action: async () => { try { return await api('/services/' + s.id, { method: 'PATCH', body: { title: title.value, date: date.value, time: time.value } }); } catch (e) { toast(e.message); return false; } } }]);
  if (!r) return;
  Object.assign(s, { title: r.title, date: r.date, time: r.time || '' });
  if (S.svc && S.svc.id === s.id) { Object.assign(S.svc, { title: r.title, date: r.date, time: r.time || '' }); renderSide(); }
  S.services.sort((a, b) => (b.date || '').localeCompare(a.date || '')); cache.set('services', S.services); renderMain();
}
function moveGroup(a, b) { const gs = S.svc.groups; if (a < 0 || b < 0 || b >= gs.length) return; gs.splice(b, 0, gs.splice(a, 1)[0]); touch(); renderSide(); }
function removeGroup(id) {
  const at = S.svc.groups.findIndex((g) => g.id === id); if (at < 0) return;
  const gone = S.svc.groups[at], was = S.itemId, wasView = S.view;
  S.svc.groups = S.svc.groups.filter((g) => g.id !== id);
  if (S.itemId === id) { S.itemId = S.svc.groups[0] && S.svc.groups[0].id; if (!S.itemId) S.view = 'home'; }
  touch(); renderMain();
  toast(`Removed “${gone.title || (GROUP_TYPES[gone.type] || {}).label || 'item'}”`, { label: 'Undo', run: () => {
    if (!S.svc || S.svc.groups.some((g) => g.id === id)) return;
    S.svc.groups.splice(Math.min(at, S.svc.groups.length), 0, gone); S.itemId = was === id ? id : S.itemId; if (wasView === 'item' && was === id) S.view = 'item';
    touch(); renderMain(); } });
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
  const fill = () => { const t = q.value.toLowerCase(); pick.replaceChildren(...S.songs.filter((s) => !t || s.title.toLowerCase().includes(t)).slice(0, 50).map((s) => h('div', { onclick: (e) => { e.target.closest('dialog').close(); addSongToService(s); } }, h('span', { text: s.title }), h('span', { class: 'sub', text: s.ccli })))); if (!pick.children.length) pick.append(h('div', { class: 'sub', text: S.songs.length ? 'No matches' : 'No songs in the library yet (Songs page)' })); };
  q.addEventListener('input', fill); fill();
  const choice = (type, intro) => h('button', { class: 'btn choice', onclick: (e) => {
    e.target.closest('dialog').close();
    const t = GROUP_TYPES[type];
    const g = { id: uid(), type, title: t.label, notes: '', slides: ['sermon', 'looping', 'announcements'].includes(type) ? [] : [{ id: uid(), kind: '', label: '', text: type === 'welcome' ? 'Welcome' : '' }] };
    if (type === 'looping') g.loop = { on: true, seconds: 8 };
    if (type === 'countdown') g.countdown = { mode: 'service', time: '10:00', weekly: true, days: [0], date: '', minutes: 5, seconds: 0, label: 'Service starts in', zero: 'welcome' };
    S.svc.groups.push(g); touch(); S.itemId = g.id; S.view = 'item'; renderMain();
  } }, h('span', { class: 'gdot', style: `background:${GROUP_TYPES[type].color}` }), h('span', {}, h('b', { text: GROUP_TYPES[type].label }), h('div', { class: 'sub', text: intro })));
  modal('Add to the service', h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(520px,86vw)' },
    h('div', { class: 'sub', text: 'A song from your library' }), q, pick,
    h('div', { class: 'sub', style: 'margin-top:6px', text: 'Or a new part of the service' }),
    h('div', { class: 'choices' }, choice('sermon', 'The message: Bible verses, quotes, photos and talking points'), choice('looping', 'Slides that rotate by themselves, like a pre-service loop'), choice('announcements', 'Event and news slides, with optional dates'), choice('countdown', 'A big timer before the service starts'), choice('welcome', 'A greeting screen to rest on'))), [{ label: 'Close', value: null }]);
}

/** Step one when adding a slide to a non-song item: what kind of slide is it? */
async function pickSlideType() {
  let chosen = null;
  const card = (k, icn, title, text) => h('button', { class: 'choice', type: 'button', onclick: (e) => { chosen = k; e.target.closest('dialog').close(); } }, h('b', { text: title }), h('span', { class: 'sub', text }));
  await modal('What kind of slide?', h('div', { class: 'choices' },
    card('plain', 'text', 'Plain', 'Just text'),
    card('scripture', 'book', 'Scripture', 'Text with a reference, like John 3:16'),
    card('quote', 'quote', 'Quote', 'Text with who said it'),
    card('media', 'image', 'Photo or video', 'Pictures or videos from your Media library')), [{ label: 'Cancel', value: null }]);
  return chosen;
}
async function editSlide(g, s) {
  const isNew = !s;
  if (isNew && g.type !== 'song') {
    const k = await pickSlideType(); if (!k) return;
    if (k === 'media') return addMediaSlides(g);
    s = null; var presetKind = k === 'plain' ? '' : k; // eslint-disable-line no-var
  }
  const slide = s || { id: uid(), kind: typeof presetKind === 'string' ? presetKind : '', label: '', text: '', ref: '' };
  if (slide.kind === 'point') slide.kind = ''; // the old "Point" type is just plain text
  let body, apply;
  if (slide.media) {
    const m = slide.media;
    const label = h('input', { type: 'text', value: slide.label, placeholder: m.name || 'Optional label (operator only)' });
    const fit = h('select', {}, h('option', { value: 'contain', text: 'Fit whole picture (bars if needed)', selected: m.fit !== 'cover' }), h('option', { value: 'cover', text: 'Fill the screen (may crop)', selected: m.fit === 'cover' }));
    const after = h('select', {}, h('option', { value: '', text: 'Stay on the last frame', selected: m.after !== 'next' }), h('option', { value: 'next', text: 'Go to the next slide', selected: m.after === 'next' }));
    const loop = h('input', { type: 'checkbox', checked: !!m.loop }), mute = h('input', { type: 'checkbox', checked: !!m.mute });
    body = h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(440px,86vw)' }, h('label', { class: 'f' }, 'Label', label), h('label', { class: 'f' }, 'Size on screen', fit),
      m.type === 'video' && h('label', { class: 'chk' }, loop, ' Loop the video'), m.type === 'video' && h('label', { class: 'chk' }, mute, ' Play without sound'),
      m.type === 'video' && h('label', { class: 'f' }, 'When the video ends', after));
    apply = () => { slide.label = label.value.trim(); m.fit = fit.value; m.loop = loop.checked; m.mute = mute.checked; m.after = loop.checked ? '' : after.value; };
  } else {
    const kinds = g.type === 'song' ? Object.entries(SECTION_KINDS).map(([k, v]) => [k, v.label]) : [['', 'Plain — just text'], ['scripture', 'Scripture — with a reference'], ['quote', 'Quote — with who said it']];
    const kind = h('select', {}, kinds.map(([k, l]) => h('option', { value: k, text: l, selected: slide.kind === k })));
    const label = h('input', { type: 'text', value: slide.label, placeholder: g.type === 'song' ? 'e.g. Verse 1' : 'Optional label (operator only)' });
    const ref = h('input', { type: 'text', value: slide.ref || '' });
    const refLbl = h('span', {}), refRow = h('label', { class: 'f' }, refLbl, ref);
    const syncRef = () => { const k = kind.value; refRow.style.display = g.type !== 'song' && k === '' ? 'none' : ''; refLbl.textContent = g.type === 'song' ? 'Credit line (copyright / CCLI, optional)' : k === 'quote' ? 'Who said it' : 'Reference'; ref.placeholder = g.type === 'song' ? '' : k === 'quote' ? 'e.g. C.S. Lewis' : 'e.g. John 3:16 (WEB)'; redraw && redraw(); };
    kind.addEventListener('change', syncRef);
    const themeSel = h('select', {}, h('option', { value: '', text: 'Same as the item' }), ...allThemes().map((t) => h('option', { value: t.id, text: t.name, selected: slide.theme === t.id })));
    const look = { ...(slide.look || {}) }; let sz = slide.size || 0;
    const eff = () => ({ ...resolveTheme(g, { theme: themeSel.value }), ...look });
    const txt = h('div', { class: 'txt', 'data-ph': 'Click here and type…' }); txt.textContent = slide.text || '';
    try { txt.contentEditable = 'plaintext-only'; if (txt.contentEditable !== 'plaintext-only') txt.contentEditable = 'true'; } catch { txt.contentEditable = 'true'; }
    txt.spellcheck = true;
    const refEl = h('div', { class: 'ref' }); const box = h('div', { class: 'box' }, txt, refEl); const prev = h('div', { class: 'screen tprev sled-prev' }, box);
    const fit = () => { const kv = kind.value, rv = ref.value.trim(); refEl.textContent = rv ? (kv === 'quote' ? '— ' + rv : rv) : ''; refEl.style.display = refEl.textContent ? '' : 'none'; if (refEl.textContent) refEl.style.fontSize = Math.max(4, box.clientHeight * 0.075) + 'px'; const reserve = refEl.textContent ? Math.ceil(refEl.offsetHeight + parseFloat(getComputedStyle(refEl).marginTop || 0)) : 0; fitText(box, txt, { reserve }); };
    ref.addEventListener('input', fit);
    const getText = () => (txt.querySelector('div,br') ? txt.innerText : txt.textContent);
    let rect = validRect(slide.box) ? { ...slide.box } : null;
    const redraw = () => { const t = eff(); if (rect) t.rect = rect; applyTheme(prev, box, txt, t, { video: true }); txt.dataset.size = String(sz || t.size || 0); fit(); sync(); };
    txt.addEventListener('input', () => fit());
    txt.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain')); });
    // toolbar
    const set = (k, v) => { if (v === '' || v === undefined) delete look[k]; else look[k] = v; redraw(); };
    const font = h('select', { title: 'Font' });
    const fillFont = () => { const cur = look.font || ''; font.replaceChildren(h('option', { value: '', text: 'Font: same as theme' }), ...Object.entries(FONTS).map(([k, v]) => h('option', { value: k, text: v.label })), h('optgroup', { label: 'Google Fonts' }, ...S.fonts.map((f) => h('option', { value: 'gf:' + f.family, text: f.family }))), h('option', { value: '__import', text: 'Import from Google Fonts…' })); font.value = cur; };
    fillFont();
    font.addEventListener('change', async () => { if (font.value === '__import') { const f = await importFontDialog(); if (f) look.font = 'gf:' + f.family; fillFont(); await loadFamily(look.font ? look.font.slice(3) : ''); redraw(); } else { set('font', font.value); requestAnimationFrame(redraw); } });
    const tb = (label, title, fn, on) => { const b = h('button', { type: 'button', class: 'tbb', title, onclick: () => { fn(); refreshTb(); } }, label); b._on = on; return b; };
    const color = h('input', { type: 'color', title: 'Text colour', value: eff().color, oninput: (e) => set('color', e.target.value) });
    let sizeLbl; const showSz = () => { if (sizeLbl) sizeLbl.textContent = sz ? sz + '%' : 'Auto'; };
    const sizeIn = h('input', { type: 'range', min: 0, max: 30, value: sz, title: 'Text size', oninput: (e) => { sz = Number(e.target.value); showSz(); redraw(); } });
    const bold = tb(h('b', { text: 'B' }), 'Bold', () => set('weight', eff().weight >= 700 ? 400 : 700), () => eff().weight >= 700);
    const ital = tb(h('i', { text: 'I' }), 'Italic', () => { if (look.italic) delete look.italic; else look.italic = true; redraw(); }, () => !!look.italic);
    const caps = tb('AA', 'ALL CAPS', () => set('uppercase', !eff().uppercase), () => eff().uppercase);
    const aligns = [['left', '⇤', 'Align left'], ['center', '↔', 'Centre'], ['right', '⇥', 'Align right']].map(([v, l, t]) => tb(l, t, () => set('align', v), () => eff().align === v));
    const valigns = [['top', '⤒', 'Text at the top'], ['middle', '↕', 'Text in the middle'], ['bottom', '⤓', 'Text at the bottom']].map(([v, l, t]) => tb(l, t, () => set('valign', v), () => eff().valign === v));
    const refreshTb = () => { for (const b of [bold, ital, caps, ...aligns, ...valigns]) b.classList.toggle('on', !!b._on()); };
    const bgSel = h('select', { title: 'Background' }, [['', 'Background: plain'], ['solid', 'A colour'], ['image', 'A picture'], ['video', 'A video']].map(([v, l]) => h('option', { value: v, text: l, selected: (look.type || '') === v })));
    const bgColor = h('input', { type: 'color', title: 'Background colour', value: look.c1 || eff().c1, oninput: (e) => { look.c1 = look.c2 = e.target.value; redraw(); } });
    const bgPic = h('button', { type: 'button', class: 'btn small', onclick: async () => { const [m] = await pickMedia({ types: ['image'], multiple: false }); if (m) { look.type = 'image'; look.image = m.file; if (look.dim == null) { look.dim = 0; dim.value = 0; } bgPic.textContent = m.name; redraw(); } } }, (S.media.find((m) => m.file === look.image) || {}).name || 'Choose picture…');
    const bgVid = h('button', { type: 'button', class: 'btn small', onclick: async () => { const [m] = await pickMedia({ types: ['video'], multiple: false }); if (m) { if (!/\.(mp4|webm)$/.test(m.file)) return toast('Use an MP4 or WebM video.'); look.type = 'video'; look.video = m.file; if (look.dim == null) { look.dim = 0; dim.value = 0; } bgVid.textContent = m.name; redraw(); } } }, (S.media.find((m) => m.file === look.video) || {}).name || 'Choose video…');
    const dim = h('input', { type: 'range', min: 0, max: 85, value: dimOf(eff()), title: 'Optional — darken the picture behind the words. Off by default.', oninput: (e) => { look.dim = Number(e.target.value); redraw(); } });
    const bgRow = h('div', { class: 'sled-bg' }, bgSel, bgColor, bgPic, bgVid, h('label', { class: 'sub' }, 'Darken ', dim));
    function sync() { const v = bgSel.value; bgColor.style.display = v === 'solid' ? '' : 'none'; bgPic.style.display = v === 'image' ? '' : 'none'; bgVid.style.display = v === 'video' ? '' : 'none'; dim.parentElement.style.display = v === 'image' || v === 'video' ? '' : 'none'; refreshTb(); }
    bgSel.addEventListener('change', () => { const v = bgSel.value; for (const k of ['type', 'c1', 'c2', 'image', 'video']) delete look[k]; if (v === 'solid') { look.type = 'solid'; look.c1 = look.c2 = bgColor.value; } else if (v === 'image' || v === 'video') { look.type = v; } redraw(); if ((v === 'image' && !look.image) ) bgPic.click(); if (v === 'video' && !look.video) bgVid.click(); });
    const reset = h('button', { type: 'button', class: 'btn small', onclick: () => { for (const k of Object.keys(look)) delete look[k]; sz = 0; sizeIn.value = 0; font.value = ''; bgSel.value = ''; color.value = eff().color; dim.value = dimOf(eff()); redraw(); } }, 'Reset to theme');
    themeSel.addEventListener('change', () => { color.value = eff().color; dim.value = dimOf(eff()); redraw(); });
    const cue = h('input', { type: 'text', maxlength: 120, placeholder: 'e.g. Pastor comes up · last time through', value: slide.cue || '' });
    const bar = h('div', { class: 'sled-bar' }, font, color, bold, ital, caps, h('span', { class: 'tbsep' }), ...aligns, h('span', { class: 'tbsep' }), ...valigns, reset);
    // move / resize the text box on this slide (percent of the screen); without it the theme decides
    const rectEl = h('div', { class: 'rectov', style: 'display:none' }, ...['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((m) => h('i', { class: 'hd hd-' + m, dataset: { m } })));
    prev.append(rectEl);
    const clampN = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), r1 = (v) => Math.round(v * 10) / 10;
    const placeRect = () => { if (!rect) return; Object.assign(rectEl.style, { left: rect.x + '%', top: rect.y + '%', width: rect.w + '%', height: rect.h + '%' }); };
    const moveBtn = h('button', { type: 'button', class: 'btn small', title: 'Drag the words to a new place on the slide, or pull the corners to resize them', onclick: () => {
      if (rectEl.style.display === 'none') {
        if (!rect) { const pr = prev.getBoundingClientRect(), br = box.getBoundingClientRect(); rect = { x: r1((br.left - pr.left) / pr.width * 100), y: r1((br.top - pr.top) / pr.height * 100), w: r1(br.width / pr.width * 100), h: r1(br.height / pr.height * 100) }; redraw(); }
        rectEl.style.display = ''; placeRect(); moveBtn.textContent = 'Done moving'; moveBtn.classList.add('primary');
      } else { rectEl.style.display = 'none'; moveBtn.textContent = '↔ Move text'; moveBtn.classList.remove('primary'); }
    } }, '↔ Move text');
    const posReset = h('button', { type: 'button', class: 'btn small', title: 'Put the words back where the theme puts them', onclick: () => { rect = null; rectEl.style.display = 'none'; moveBtn.textContent = '↔ Move text'; moveBtn.classList.remove('primary'); redraw(); } }, 'Reset position');
    rectEl.addEventListener('pointerdown', (e) => {
      e.preventDefault(); const mode = e.target.dataset && e.target.dataset.m ? e.target.dataset.m : 'move'; const pr = prev.getBoundingClientRect();
      const pos = (ev) => ({ x: (ev.clientX - pr.left) / pr.width * 100, y: (ev.clientY - pr.top) / pr.height * 100 }); const s0 = pos(e), r0 = { ...rect };
      const mv = (ev) => { const p = pos(ev), dx = p.x - s0.x, dy = p.y - s0.y; let { x, y, w, h: hh } = r0;
        if (mode === 'move') { x = clampN(x + dx, 0, 100 - w); y = clampN(y + dy, 0, 100 - hh); }
        else { if (mode.includes('e')) w = clampN(w + dx, 8, 100 - x); if (mode.includes('s')) hh = clampN(hh + dy, 8, 100 - y); if (mode.includes('w')) { const nx = clampN(x + dx, 0, x + w - 8); w += x - nx; x = nx; } if (mode.includes('n')) { const ny = clampN(y + dy, 0, y + hh - 8); hh += y - ny; y = ny; } }
        rect = { x: r1(x), y: r1(y), w: r1(w), h: r1(hh) }; placeRect(); redraw(); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    body = h('div', { class: 'sled' },
      h('div', { class: 'sled-wrap' }, prev, h('div', { class: 'sub', text: 'Click the slide and type. Use “More options” to change how it looks — only this slide changes.' }), h('div', { class: 'row', style: 'gap:8px;margin-top:6px' }, moveBtn, posReset)),
      h('label', { class: 'f' }, 'Theme for this slide', themeSel),
      (() => { bar.style.display = 'none'; bgRow.style.display = 'none'; const t = h('button', { type: 'button', class: 'btn small', text: 'More options ▾', onclick: () => { const on = bar.style.display === 'none'; bar.style.display = on ? '' : 'none'; bgRow.style.display = on ? '' : 'none'; t.textContent = on ? 'Fewer options ▴' : 'More options ▾'; } }); return h('div', { class: 'row' }, t); })(), bar, bgRow,
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:10px' }, h('label', { class: 'f' }, g.type === 'song' ? 'Section type' : 'Type', kind), h('label', { class: 'f' }, 'Label (operator only)', label)),
      refRow, h('label', { class: 'f' }, 'Cue for the stage screen (band and speaker only)', cue));
    showSz(); syncRef();
    requestAnimationFrame(() => { redraw(); requestAnimationFrame(() => { redraw(); txt.focus(); }); });
    apply = () => { slide.theme = themeSel.value; Object.assign(slide, { cue: cue.value.trim(), kind: kind.value, label: label.value.trim(), text: getText(), ref: g.type !== 'song' && kind.value === '' ? '' : ref.value.trim(), size: sz, look: { ...look } }); if (rect && validRect(rect)) slide.box = rect; else delete slide.box; };
  }
  if (['looping', 'announcements'].includes(g.type)) {
    const from = h('input', { type: 'date', value: slide.from || '' }), to = h('input', { type: 'date', value: slide.to || '' });
    body.insertBefore(h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Show from (optional)', from), h('label', { class: 'f' }, 'Show until (optional)', to)), body.children[2] || null); body.append(h('div', { class: 'sub', text: 'Outside these dates the slide is skipped automatically.' }));
    const inner = apply; apply = () => { inner(); slide.from = from.value; slide.to = to.value; };
  }
  const r = await modal(isNew ? 'Add slide' : 'Edit slide', body, [{ label: 'Cancel', value: null }, { label: 'Save', cls: 'primary', value: true }]);
  if (!r) return;
  const was = slide.text; apply();
  if (isNew) g.slides.push(slide);
  touch(); renderCenter(); renderSide(); if (!isNew) undoToast('Slide saved');
  if (S.live.slideId === slide.id) publish(); // fix a typo on the live slide without interruption
  if (!isNew) offerSaveToSong(g, slide, was);
}
/** When the words of a song slide are changed in a service, offer to put the same change in the library song. */
async function offerSaveToSong(g, slide, oldText) {
  const song = g.type === 'song' && g.songId && S.songs.find((x) => x.id === g.songId);
  if (!song || !oldText || !oldText.trim() || oldText === slide.text || !slide.text.trim()) return;
  if (!(await modal('Save to your song library?', h('div', { text: `You changed the words on this slide. Do you also want to change “${song.title}” in your library, so it is right next time?` }), [{ label: 'Only this service', value: false }, { label: 'Save to library', cls: 'primary', value: true }]))) return;
  const sections = song.sections.map((x) => ({ ...x }));
  const base = String(slide.label || '').replace(/\s*\(\d+\/\d+\)$/, '');
  const hit = sections.filter((x) => x.text.includes(oldText)); const sec = hit.find((x) => x.label === base) || hit[0];
  if (!sec) return toast('Could not find these words in the library song, so it was left as it is.');
  sec.text = sec.text.replace(oldText, () => slide.text);
  try {
    const r = await api('/songs/' + song.id, { method: 'PUT', body: { title: song.title, ccli: song.ccli, copyright: song.copyright, lyrics: sections.map((x) => `${x.label}\n${x.text}`).join('\n\n'), sections, arrangement: song.arrangement, perSlide: song.perSlide } });
    S.songs = S.songs.map((x) => (x.id === song.id ? r : x)); cache.set('songs', S.songs); toast('Saved to the library');
  } catch (e) { toast(e.message); }
}

// ---------- fonts (imported from Google Fonts, stored on our server) ----------
async function bustFonts() {
  if (backend) { try { const css = await backend.fontsCss(); localStorage.setItem('wp_fontcss', css); applyFontCss(css); } catch { /* offline */ } return; }
  return new Promise((res) => { const l = document.getElementById('fontcss'); l.onload = l.onerror = () => res(); l.href = '/fonts.css?v=' + Date.now(); });
}
async function loadFamily(family) { try { await Promise.race([document.fonts.load(`600 40px "${family}"`), new Promise((r) => setTimeout(r, 4000))]); } catch { /* ignore */ } }
// Pre-download every imported font file so the service works offline (the service worker keeps them).
async function warmFonts() {
  if (!S.online) return;
  try {
    if (backend) { const css = localStorage.getItem('wp_fontcss') || ''; applyFontCss(css); await bustFonts(); for (const m of (localStorage.getItem('wp_fontcss') || '').matchAll(/url\((https?:[^)]+\.woff2)\)/g)) fetch(m[1]).catch(() => {}); return; }
    const css = await (await fetch('/fonts.css')).text(); for (const m of css.matchAll(/url\((\/fonts\/[a-f0-9]+\.woff2)\)/g)) fetch(m[1]).catch(() => {});
  } catch { /* offline */ }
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
  applyTheme(el, box, txt, textOnly(t), { video: true });
  return el;
}
function themeCard(t, { selected, onclick, badge } = {}) {
  return h('div', { class: 'tcard' + (selected ? ' sel' : ''), onclick }, themePreview(t),
    h('div', { class: 'tname' }, h('span', { text: t.name }), badge && h('span', { class: 'sub', text: badge })));
}
async function sizeDialog(g, slides = null) {
  const th = resolveTheme({ ...g, size: 0 });
  const range = h('input', { type: 'range', min: 0, max: 30, value: (slides ? slides[0].size : g.size) || 0 }), lbl = h('div', { class: 'sub' });
  const clear = h('input', { type: 'checkbox' });
  const show = () => { lbl.textContent = Number(range.value) ? `${range.value}% of screen height` : `Same as the theme (${th.size ? th.size + '%' : 'as large as fits'})`; };
  range.addEventListener('input', show); show();
  const r = await modal(slides ? `Text size for ${slides.length} slide${slides.length > 1 ? 's' : ''}` : `Text size for “${g.title || GROUP_TYPES[g.type].label}”`, h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(420px,86vw)' },
    h('label', { class: 'f' }, slides ? 'Largest text size for the selected slides' : 'Largest text size for every slide in this item', range, lbl),
    !slides && h('label', { class: 'chk' }, clear, ' Also reset sizes set on individual slides'),
    h('div', { class: 'sub', text: 'Long text still shrinks to fit. A size set on a single slide (Edit slide) beats this.' })),
    [{ label: 'Cancel', value: null }, { label: 'Apply', cls: 'primary', value: true }]);
  if (!r) return;
  if (slides) slides.forEach((s) => { s.size = Number(range.value) || 0; }); else { g.size = Number(range.value) || 0; if (clear.checked) g.slides.forEach((s) => { s.size = 0; }); }
  touch(); renderSide(); renderMain(); refreshLive();
}
function pickTheme(g, slides = null) {
  const cur = slides ? (slides.every((s) => s.theme === slides[0].theme) ? slides[0].theme : null) : g ? g.theme : S.svc.theme;
  const inherited = g ? (themeById(S.svc.theme) || themeById(S.church.defaultTheme)) : themeById(S.church.defaultTheme);
  const grid = h('div', { class: 'tgrid' },
    h('div', { class: 'tcard' + (!cur ? ' sel' : ''), onclick: (e) => choose('', e) }, themePreview(inherited || DEFAULT_THEME), h('div', { class: 'tname' }, h('span', { text: slides ? 'Same as the item' : g ? 'Same as service' : 'Church default' }), h('span', { class: 'sub', text: inherited ? inherited.name : '' }))),
    ...allThemes().map((t) => themeCard(t, { selected: cur === t.id, onclick: (e) => choose(t.id, e) })));
  const all = g && S.svc.groups.length > 1 ? h('input', { type: 'checkbox' }) : null;
  function choose(id, e) {
    if (slides) slides.forEach((x) => { x.theme = id; });
    else if (g && all && all.checked) S.svc.groups.forEach((x) => { x.theme = id; });
    else if (g) g.theme = id; else S.svc.theme = id;
    touch(); e.target.closest('dialog').close(); renderSide(); renderMain();
  }
  modal(slides ? `Theme for ${slides.length} slide${slides.length > 1 ? 's' : ''}` : g ? `Theme for “${g.title || GROUP_TYPES[g.type].label}”` : 'Theme for this service', h('div', { style: 'min-width:min(720px,88vw)' }, grid, all && h('label', { class: 'chk', style: 'margin-top:14px' }, all, ' Use the chosen theme for every item in this service')), [{ label: 'Close', value: null }]);
  fitPreviews();
}

async function restorePresets() {
  if (!(await confirmBox('Bring back every preset exactly as it came, undoing your edits to them?', 'Restore'))) return;
  for (const o of S.themes.filter((x) => x.base)) { try { await api('/themes/' + o.id.split(':')[1], { method: 'DELETE' }); } catch (e) { return toast(e.message); } }
  S.themes = S.themes.filter((x) => !x.base); cache.set('themes', S.themes); renderCenter(); fitPreviews();
}
function renderThemes() {
  const def = S.church.defaultTheme;
  $main.replaceChildren(
    h('div', { class: 'view-head' }, h('h2', { text: 'Themes' }), h('button', { class: 'btn primary', onclick: () => themeEditor(null) }, icon('plus'), 'New theme')),
    h('div', { class: 'sub', style: 'margin:-8px 0 18px', text: 'A theme is how the words look: font, size, colour and position. Set one as the default, then choose a different one for an item or a slide. Backgrounds are added to slides separately.' }),
    h('h3', { class: 'section', style: 'margin-top:8px', text: 'Presets' }),
    h('div', { class: 'tgrid' }, effPresets().filter((p) => !p.hidden).map((t) => themeCard(t, { badge: def === t.id ? 'Default' : '', onclick: () => themeEditor(t) }))),
    ...(S.themes.some((x) => x.base) ? [h('div', { style: 'margin-top:10px' }, h('button', { class: 'btn small', text: 'Restore the original presets', onclick: restorePresets }))] : []),
    h('h3', { class: 'section', text: 'Your themes' }),
    customThemes().length ? h('div', { class: 'tgrid' }, customThemes().map((t) => themeCard(t, { badge: def === t.id ? 'Default' : '', onclick: () => themeEditor(t) })))
      : h('div', { class: 'empty', text: 'No custom themes yet. Choose New theme, or click any theme to edit or delete it.' }),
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
  if (!base) t.name = 'My theme';
  const prev = themePreview(t);
  const redraw = () => { applyTheme(prev, prev.querySelector('.box'), prev.querySelector('.txt'), textOnly(t), { video: true }); fitText(prev.querySelector('.box'), prev.querySelector('.txt'), { min: 6, max: 70 }); };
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
  const sizeLbl = h('span', { class: 'sub' });
  const size = bind('size', h('input', { type: 'range', min: 3, max: 30, value: t.size || 8 }), Number);
  const autoSize = h('input', { type: 'checkbox', checked: !t.size });
  const showSize = () => { size.disabled = autoSize.checked; sizeLbl.textContent = autoSize.checked ? 'Automatic — as large as fits' : 'Never larger than ' + t.size + '% of the screen height'; };
  autoSize.addEventListener('change', () => { t.size = autoSize.checked ? 0 : (Number(size.value) || 8); showSize(); redraw(); sync(); });
  size.addEventListener('input', showSize); showSize();
  const margin = bind('margin', h('input', { type: 'range', min: 10, max: 30, value: Math.max(10, t.margin) }), Number);
  const marginLbl = h('span', { class: 'sub' }); const showMargin = () => { marginLbl.textContent = t.margin + '% on each side'; };
  margin.addEventListener('input', showMargin); showMargin();
  const gradOnly = [c2, angle].map((el) => el.closest ? el : el);
  const rowC2 = h('label', { class: 'f' }, 'Second color', c2), rowAngle = h('label', { class: 'f' }, 'Angle', angle);
  const imgBtn = h('button', { class: 'btn', type: 'button', onclick: async () => { const [m] = await pickMedia({ types: ['image'], multiple: false }); if (m) { t.image = m.file; imgBtn.textContent = m.name; redraw(); } } }, S.media.find((m) => m.file === t.image)?.name || (t.image ? 'Picture chosen' : 'Choose a picture…'));
  const vidBtn = h('button', { class: 'btn', type: 'button', onclick: async () => { const [m] = await pickMedia({ types: ['video'], multiple: false }); if (m) { if (!/\.(mp4|webm)$/.test(m.file)) return toast('Use an MP4 or WebM video.'); t.video = m.file; vidBtn.textContent = m.name; redraw(); } } }, S.media.find((m) => m.file === t.video)?.name || (t.video ? 'Video chosen' : 'Choose a video…'));
  const rowVid = h('label', { class: 'f' }, 'Video (plays muted, loops)', vidBtn);
  const dim = bind('dim', h('input', { type: 'range', min: 0, max: 85, value: dimOf(t) }), Number);
  const rowImg = h('label', { class: 'f' }, 'Picture', imgBtn), rowDim = h('label', { class: 'f' }, 'Darken the picture (optional)', dim);
  function sync() { rowC2.style.display = rowAngle.style.display = t.type === 'gradient' ? '' : 'none'; rowImg.style.display = t.type === 'image' ? '' : 'none'; rowVid.style.display = t.type === 'video' ? '' : 'none'; rowDim.style.display = t.type === 'image' || t.type === 'video' ? '' : 'none'; }
  sync(); void gradOnly;
  const err = h('div', { class: 'err' });
  const body = h('div', { class: 'ed' },
    h('div', { class: 'edprev' }, prev, h('div', { class: 'sub', style: 'margin-top:8px', text: 'Live preview' })),
    h('div', { class: 'edform' },
      h('label', { class: 'f' }, 'Name', name),
      h('div', { class: 'sub', text: 'A theme is how the words look. Backgrounds are added to slides separately.' }),
      h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Text color', color), h('label', { class: 'f' }, 'Font', font)),
      h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Text size', h('span', { class: 'chk' }, autoSize, ' Automatic (as large as fits)'), size, sizeLbl), h('label', { class: 'f' }, 'Weight', weight)),
      h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Margin', margin, marginLbl), h('div')),
      h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Align', align), h('label', { class: 'f' }, 'Position', valign)),
      h('div', { class: 'row2' }, h('label', { class: 'chk' }, upper, ' ALL CAPS'), h('label', { class: 'chk' }, shadow, ' Text shadow')), err));
  const buttons = [{ label: 'Cancel', value: null }];
  if (isPreset) buttons.unshift({ label: 'Delete', cls: 'danger', action: async () => {
    if (!(await confirmBox(`Delete “${base.name}”? It disappears from the lists. Anything already using it keeps its look, and you can bring it back with “Restore the original presets”.`))) return false;
    try { await putOverride({ ...t, hidden: true }); } catch (e) { err.textContent = e.message; return false; }
    if (S.church.defaultTheme === base.id) { /* the default keeps working: it still resolves, it just isn't offered any more */ }
    return true;
  } });
  async function putOverride(data) {
    const payload = { ...data, base: base.id }; delete payload.id; delete payload.preset; delete payload.ovId;
    const saved = base.ovId ? await api('/themes/' + base.ovId.split(':')[1], { method: 'PUT', body: payload }) : await api('/themes', { method: 'POST', body: payload });
    S.themes = base.ovId ? S.themes.map((x) => (x.id === saved.id ? saved : x)) : [...S.themes, saved]; cache.set('themes', S.themes);
    return saved;
  }
  if (editing) buttons.unshift({ label: 'Delete', cls: 'danger', action: async () => {
    if (!(await confirmBox(`Delete the theme “${editing.name}”? Services using it fall back to the church default.`))) return false;
    try { await api('/themes/' + editing.id.split(':')[1], { method: 'DELETE' }); } catch (e) { err.textContent = e.message; return false; }
    S.themes = S.themes.filter((x) => x.id !== editing.id); cache.set('themes', S.themes);
    if (S.church.defaultTheme === editing.id) S.church.defaultTheme = 'preset:midnight';
    if (S.svc && S.svc.theme === editing.id) S.svc.theme = '';
    if (S.svc) S.svc.groups.forEach((g) => { if (g.theme === editing.id) g.theme = ''; g.slides.forEach((s) => { if (s.theme === editing.id) s.theme = ''; }); });
    return true;
  } });
  buttons.push({ label: 'Save & make default', action: async () => {
    const saved = await saveTheme(); if (!saved) return false;
    try { await api('/church', { method: 'PUT', body: { defaultTheme: saved.id } }); S.church.defaultTheme = saved.id; const st = cache.get('status'); if (st) { st.church.defaultTheme = saved.id; cache.set('status', st); } } catch (e) { err.textContent = e.message; return false; }
    return saved;
  } });
  buttons.push({ label: editing || isPreset ? 'Save' : 'Save as new theme', cls: 'primary', action: async () => (await saveTheme()) || false });
  async function saveTheme() {
    if (!t.name.trim()) { err.textContent = 'Please name this theme.'; return null; }
    const payload = { ...t }; delete payload.id; delete payload.preset;
    try {
      if (isPreset) { await putOverride({ ...t, hidden: false }); return { id: base.id }; }
      const saved = editing ? await api('/themes/' + editing.id.split(':')[1], { method: 'PUT', body: payload }) : await api('/themes', { method: 'POST', body: payload });
      S.themes = editing ? S.themes.map((x) => (x.id === saved.id ? saved : x)) : [...S.themes, saved];
      cache.set('themes', S.themes); return saved;
    } catch (e) { err.textContent = e.offline ? 'Themes can be saved when you are back online.' : e.message; return null; }
  }
  const rp = modal(editing || isPreset ? 'Edit theme' : 'New theme', body, buttons);
  requestAnimationFrame(() => { redraw(); requestAnimationFrame(redraw); }); // fit once the preview is on screen, not before
  const r = await rp;
  if (r !== null) { renderMain(); }
}
const redrawAll = () => { renderSide(); renderCenter(); refreshLive(); };

// ---------- song refresh + paste-and-go ----------
/** After a library song is edited, bring the copies in the open service up to date. Copies nobody touched update silently; hand-edited ones are only replaced if the operator agrees. */
async function syncServiceSongs(oldSong, newSong) {
  if (!S.svc) return;
  const key = (slides) => slides.map((s) => s.text).join('\u0001');
  const was = key(sectionsToSlides(oldSong.sections, oldSong.perSlide || 4, oldSong.arrangement, songFooter(oldSong)));
  const linked = S.svc.groups.filter((g) => g.type === 'song' && g.songId === newSong.id);
  if (!linked.length) return;
  const edited = linked.filter((g) => (g.built ? slidesSig(g.slides) !== g.built : key(g.slides) !== was));
  let rebuildEdited = false;
  if (edited.length) rebuildEdited = await confirmBox(`“${newSong.title}” is in this service with slides you edited by hand. Replace them with the new library version too?`, 'Replace');
  let n = 0;
  for (const g of linked) {
    if (edited.includes(g) && !rebuildEdited) continue;
    const oldIdx = g.slides.findIndex((x) => x.id === S.live.slideId);
    g.slides = songSlides(newSong); g.title = newSong.title; g.built = slidesSig(g.slides);
    if (S.live.groupId === g.id && oldIdx >= 0) { S.live.slideId = g.slides[Math.min(oldIdx, g.slides.length - 1)].id; publish(); }
    n++;
  }
  if (n) { touch(); renderSide(); renderCenter(); refreshLive(); toast('Updated in this service'); }
}

async function refreshFromSong(g) {
  const song = S.songs.find((x) => x.id === g.songId);
  if (!song) return toast('That song is no longer in the library');
  if (!(await confirmBox('Rebuild these slides from the library version? Any edits you made to this item’s slides will be replaced.', 'Rebuild'))) return;
  const oldIdx = g.slides.findIndex((x) => x.id === S.live.slideId);
  g.slides = songSlides(song); g.title = song.title; g.built = slidesSig(g.slides);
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
function tickTimer() {
  const el = document.getElementById('svctimer'); if (!el) return;
  if (!S.liveStart) { el.style.display = 'none'; return; }
  const sec = Math.floor((Date.now() - S.liveStart) / 1000), p2 = (n) => String(n).padStart(2, '0');
  el.textContent = `⏱ ${sec >= 3600 ? Math.floor(sec / 3600) + ':' : ''}${p2(Math.floor(sec / 60) % 60)}:${p2(sec % 60)}`; el.style.display = '';
}
setInterval(tickTimer, 1000);
function goLive(groupId, slideId, { noHistory } = {}) {
  if (S.frozen) return toast('The screen is on hold — click Release to carry on.');
  const prev = S.live.slideId;
  if (!noHistory && prev && prev !== slideId) { S.history.push({ groupId: S.live.groupId, slideId: prev }); if (S.history.length > 50) S.history.shift(); }
  const prevGroup = S.live.groupId;
  S.live = { groupId, slideId, mode: 'slide' };
  if (!S.liveStart) S.liveStart = Date.now();
  S.videoPaused = false; syncMusicForGroup(prevGroup, groupId); startAutomation(prevGroup, groupId);
  publish(); refreshLive(); armVideoNext();
}
/** A video set to "go to the next slide when it ends": time it from the file's length. */
function armVideoNext() {
  clearTimeout(S.vTimer);
  const cur = currentRef(); const m = cur && cur.slide.media;
  if (!m || m.type !== 'video' || m.after !== 'next' || m.loop || S.live.mode !== 'slide') return;
  const id = cur.slide.id, started = Date.now(); const v = document.createElement('video'); v.preload = 'metadata'; v.src = mediaUrl(m.file);
  v.onloadedmetadata = () => {
    if (!isFinite(v.duration)) return;
    S.vTimer = setTimeout(() => { if (S.live.slideId === id && S.live.mode === 'slide' && !S.frozen) step(1); }, Math.max(0, v.duration * 1000 + 400 - (Date.now() - started)));
  };
}
function step(d) {
  if (!S.svc) return;
  const flat = flattenService(S.svc.groups).filter((x) => x.slide.id === S.live.slideId || !['looping', 'announcements'].includes(x.group.type) || slideActive(x.slide)); if (!flat.length) return;
  let i = flat.findIndex((x) => x.slide.id === S.live.slideId);
  i = i < 0 ? (d > 0 ? 0 : flat.length - 1) : Math.max(0, Math.min(flat.length - 1, i + d));
  const t = flat[i];
  if (S.live.mode !== 'slide' || t.slide.id !== S.live.slideId) { goLive(t.group.id, t.slide.id); if (t.group.id !== S.itemId && S.view === 'item') { S.itemId = t.group.id; renderSide(); renderCenter(); refreshLive(); } }
}
function undoLive() { const p = S.history.pop(); if (p && groupById(p.groupId)) goLive(p.groupId, p.slideId, { noHistory: true }); }
function toggleMode(m) { if (S.frozen) return toast('Output is frozen'); S.live.mode = S.live.mode === m ? 'slide' : m; publish(); refreshLive(); }
function toggleFreeze() { S.frozen = !S.frozen; if (!S.frozen) publish(); refreshLive(); }

/** A slide plus the words of its item's other slides when they should share one text size (songs and sermons). */
function withSiblings(group, slide) {
  if (!slide || !group || !['song', 'sermon'].includes(group.type) || slide.media) return slide;
  const others = group.slides.filter((x) => x.id !== slide.id && x.text && !x.media).slice(0, 40).map((x) => x.text);
  return others.length ? { ...slide, fitWith: others } : slide;
}
function payload() {
  const cur = currentRef(); const flat = S.svc ? flattenService(S.svc.groups) : [];
  const idx = flat.findIndex((x) => cur && x.slide.id === cur.slide.id); const nxt = idx >= 0 ? flat[idx + 1] : null;
  return { by: clientId, n: ++S.n, mode: S.live.mode, church: S.church.name, theme: resolveTheme(cur && cur.group, cur && cur.slide),
    slide: cur ? { fitWith: withSiblings(cur.group, cur.slide).fitWith, text: cur.slide.text, kind: cur.slide.kind, label: cur.slide.label, ref: cur.slide.ref || '', cue: cur.slide.cue || '', media: cur.slide.media || null, size: cur.slide.size || 0 } : null,
    next: nxt ? { text: nxt.slide.text || (nxt.slide.media ? (nxt.slide.media.name || 'Media') : '') } : null,
    music: S.music ? { file: S.music.file, name: S.music.name || '', volume: S.music.volume, fadeIn: S.music.fadeIn, fadeOut: S.music.fadeOut } : null, musicFadeOut: S.lastFadeOut, mix: S.mix,
    alert: S.alert ? { text: S.alert } : null,
    cd: S.cd ? { remaining: Math.max(0, S.cd.target - Date.now()), style: S.cd.style, label: S.cd.label, look: S.cd.look || null } : null,
    ref: S.svc && cur ? { serviceId: S.svc.id, groupId: cur.group.id, slideId: cur.slide.id } : null };
}
/** A message across the bottom of every screen (and the top of the stage display), e.g. a nursery alert. */
function msgBox() {
  const inp = h('input', { type: 'text', id: 'msgIn', maxlength: 140, placeholder: 'Message to the screens (e.g. Nursery: room 3)…', value: S.alert || '' });
  const send = () => { const v = inp.value.trim(); if (!v) return; setAlert(v); };
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') send(); });
  const dur = h('select', { id: 'msgDur', title: 'How long the message stays up' }, [[0, 'Until hidden'], [10, '10 s'], [30, '30 s'], [60, '1 min']].map(([v, l]) => h('option', { value: v, text: l })));
  return h('div', { class: 'msgbox' }, inp, h('div', { class: 'row', style: 'gap:6px' }, h('button', { class: 'btn small primary', id: 'msgSend', text: 'Show', onclick: send }), dur, h('button', { class: 'btn small', id: 'msgHide', text: 'Hide', onclick: () => setAlert('') })));
}
let alertTimer = null;
function setAlert(text) {
  S.alert = text || ''; clearTimeout(alertTimer);
  const sec = Number(document.getElementById('msgDur') && document.getElementById('msgDur').value) || 0;
  if (text && sec) alertTimer = setTimeout(() => setAlert(''), sec * 1000);
  const b = document.getElementById('msgHide'); if (b) b.classList.toggle('active', !!text);
  publish({ force: true }); scheduleOutline();
}
function publish({ force, refresh } = {}) {
  if (S.frozen && !force) return;
  const p = payload(); if (refresh) p.refresh = true;
  cache.set('last_live', p);
  if (bc) bc.postMessage(p);
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify({ type: 'live', payload: p }));
}

/** Double-click the live preview to retype its text; the projector updates when you click away (Esc cancels). */
function liveEdit() {
  const cur = currentRef(); const txt = document.getElementById('livetxt');
  if (!cur || !txt || S.live.mode !== 'slide' || cur.slide.media || S.frozen || txt.isContentEditable) return;
  const ref = document.querySelector('#livescreen .ref'); const sl = cur.slide;
  const hasRef = !!ref && cur.group.type !== 'song' && (sl.kind === 'quote' || sl.kind === 'scripture' || !!sl.ref); // the name / reference can be changed or cleared as well
  const original = sl.text, originalRef = sl.ref || ''; let cancelled = false;
  const editable = (el) => { try { el.contentEditable = 'plaintext-only'; } catch { /* older browsers */ } if (!el.isContentEditable) el.contentEditable = 'true'; el.classList.add('editing'); };
  editable(txt); if (hasRef) { ref.style.display = ''; ref.textContent = originalRef; ref.dataset.ph = sl.kind === 'quote' ? 'Who said it' : 'Reference'; editable(ref); }
  txt.focus();
  const range = document.createRange(); range.selectNodeContents(txt); range.collapse(false); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
  const onKey = (e) => { if (e.key === 'Escape') { cancelled = true; document.activeElement && document.activeElement.blur(); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) document.activeElement && document.activeElement.blur(); e.stopPropagation(); };
  const onOut = (e) => {
    if (e.relatedTarget && (e.relatedTarget === txt || e.relatedTarget === ref)) return;
    for (const el of [txt, ref]) if (el) { el.removeEventListener('keydown', onKey); el.removeEventListener('focusout', onOut); el.contentEditable = 'false'; el.classList.remove('editing'); }
    const v = txt.innerText.replace(/\n+$/, ''), vr = hasRef ? ref.innerText.replace(/\s+/g, ' ').trim() : originalRef;
    if (!cancelled && (v !== original || vr !== originalRef) && S.svc) { sl.text = v; if (hasRef) sl.ref = vr; touch(); publish(); renderCenter(); toast('Live text updated'); }
    refreshLive();
  };
  for (const el of [txt, ref]) if (el && (el === txt || hasRef)) { el.addEventListener('keydown', onKey); el.addEventListener('focusout', onOut); }
}
function refreshLive() {
  const scr = document.getElementById('livescreen'); if (!scr) return;
  const cur = currentRef(); const txt = document.getElementById('livetxt');
  const fkey = S.live.mode + '|' + S.live.slideId; const ghost = scr.dataset.fk !== undefined && scr.dataset.fk !== fkey ? scr.cloneNode(true) : null; // picture of what was showing, faded out over the new one
  const badge = document.getElementById('livebadge');
  const lt = resolveTheme(cur && cur.group, cur && cur.slide);
  applyTheme(scr, scr.querySelector('.box'), txt, lt, { background: false });
  const themed = (S.live.mode === 'slide' || S.live.mode === 'clear' || S.live.mode === 'logo') && cur;
  scr.style.background = themed ? themeCss(lt).background : '#000';
  backdrop(scr, themed && !(cur.slide.media && S.live.mode === 'slide') ? lt : null);
  const holder = scr.querySelector('.pmedia'); const box = scr.querySelector('.box'); const m = S.live.mode === 'slide' && cur && cur.slide.media;
  if (m) { if (holder.dataset.file !== m.file) { holder.replaceChildren(mediaThumb(m, { bare: true })); holder.dataset.file = m.file; } holder.style.display = 'block'; box.style.display = 'none'; scr.style.background = '#000'; }
  else { holder.style.display = 'none'; holder.dataset.file = ''; if (holder.firstChild) holder.replaceChildren(); box.style.display = ''; }
  document.getElementById('vctl').classList.toggle('hidden', !(m && m.type === 'video'));
  const shown = S.live.mode === 'logo' ? { text: S.church.name } : S.live.mode === 'blank' || S.live.mode === 'clear' || !cur || m ? { text: '' } : withSiblings(cur.group, cur.slide);
  badge.textContent = S.frozen ? '❄ FROZEN' : S.live.mode === 'blank' ? 'BLANK' : S.live.mode === 'clear' ? 'CLEAR' : S.live.mode === 'logo' ? 'LOGO' : cur ? 'LIVE' : '';
  badge.className = 'badge' + (S.frozen ? ' frozen' : '');
  if (!m) fitSlide(box, txt, shown, { min: 6, max: 60 });
  scr.dataset.fk = fkey;
  const bgk = JSON.stringify([scr.style.background, themed && !(cur.slide.media && S.live.mode === 'slide') && lt.type === 'video' ? lt.video : '']); const sameBg = scr.dataset.bgk === bgk; scr.dataset.bgk = bgk;
  if (ghost && sameBg) { ghost.querySelectorAll('.bgwrap').forEach((e) => e.remove()); ghost.style.background = 'none'; } // same background: it keeps playing, only the words crossfade
  if (ghost) { ghost.removeAttribute('id'); ghost.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id')); ghost.classList.add('ghost'); ghost.querySelectorAll('.badge').forEach((e) => e.remove()); ghost.style.animationPlayState = 'paused'; scr.append(ghost); // the old picture stays until the new background has loaded, then fades away
    ready(scr).then(() => { ghost.style.animationPlayState = ''; setTimeout(() => ghost.remove(), 380); }); setTimeout(() => ghost.remove(), 2000); }
  document.getElementById('bBlank').classList.toggle('active', S.live.mode === 'blank');
  document.getElementById('bClear').classList.toggle('active', S.live.mode === 'clear');
  document.getElementById('bLogo').classList.toggle('active', S.live.mode === 'logo');
  document.getElementById('bFreeze').classList.toggle('activew', S.frozen); document.getElementById('bFreeze').textContent = S.frozen ? 'Release' : 'Hold';
  const flat = S.svc ? flattenService(S.svc.groups) : []; const idx = flat.findIndex((x) => cur && x.slide.id === cur.slide.id);
  document.getElementById('livepos').textContent = cur ? `${idx + 1} / ${flat.length}` : '';
  const nx = idx >= 0 ? flat[idx + 1] : null;
  renderPhoneNext();
  document.getElementById('nextline').replaceChildren(...(nx ? [h('b', { text: 'Next: ' }), (nx.slide.text || (nx.slide.media && (nx.slide.media.name || 'Media')) || '').split('\n')[0]] : cur ? ['End of service'] : S.svc ? ['Nothing on screen yet — click a slide to show it.'] : []));
  document.querySelectorAll('.slide[data-id]').forEach((el) => {
    const on = el.dataset.id === S.live.slideId && S.live.mode === 'slide';
    el.classList.toggle('live', on);
    const sh = el.querySelector('.sh'); const c = el.dataset.kindcolor || '#8b93a1';
    if (sh) { sh.style.background = on ? c : ''; sh.style.color = on ? '#fff' : c; el.style.setProperty('--ring', c); }
  });
  document.querySelectorAll('.item[data-id]').forEach((el) => el.classList.toggle('liveitem', el.dataset.id === S.live.groupId && S.live.mode === 'slide'));
}

// ---------- keyboard: customizable shortcuts ----------
const ACTIONS = [
  ['next', 'Next slide', ['ArrowRight', 'ArrowDown', 'Space', 'PageDown'], () => step(1)],
  ['prev', 'Previous slide', ['ArrowLeft', 'ArrowUp', 'PageUp'], () => step(-1)],
  ['blank', 'Blank the screen', ['b'], () => toggleMode('blank')],
  ['clear', 'Clear the text, keep the background', ['c'], () => toggleMode('clear')],
  ['logo', 'Show the logo', ['l'], () => toggleMode('logo')],
  ['freeze', 'Freeze / unfreeze output', ['f'], toggleFreeze],
  ['back', 'Back to the previous live slide', ['u'], undoLive],
  ['welcome', 'Jump to the Welcome screen', ['w'], () => goWelcome()],
  ['music', 'Start / stop background music', ['m'], toggleMusic],
  ['search', 'Search everything', ['/', 'ctrl+k'], () => openSearch()],
];
const keyMap = () => { const saved = cache.get('keys') || {}; return Object.fromEntries(ACTIONS.map(([id, , def]) => [id, Array.isArray(saved[id]) ? saved[id] : def])); };
function keyName(e) {
  let k = e.key === ' ' ? 'Space' : e.key; if (k.length === 1) k = k.toLowerCase();
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(k)) return '';
  return ((e.ctrlKey || e.metaKey) ? 'ctrl+' : '') + (e.altKey ? 'alt+' : '') + k;
}
const prettyKey = (k) => k.replace('ctrl+', 'Ctrl+').replace('alt+', 'Alt+').replace('ArrowRight', '→').replace('ArrowLeft', '←').replace('ArrowUp', '↑').replace('ArrowDown', '↓').replace(/(^|\+)([a-z])$/, (m, a, c) => a + c.toUpperCase());
let capturing = false;
document.addEventListener('keydown', (e) => {
  if (!S.user || capturing) return;
  const name = keyName(e); if (!name) return;
  const tag = (e.target.tagName || '').toLowerCase();
  const typing = ['input', 'textarea', 'select'].includes(tag) || e.target.isContentEditable;
  const km = keyMap();
  if (name === 'ctrl+z' || name === 'ctrl+y') { if (typing || document.querySelector('dialog[open]')) return; e.preventDefault(); undoEdit(name === 'ctrl+y' || e.shiftKey ? -1 : 1); return; }
  if (km.search.includes(name) && (!typing || name.includes('ctrl+')) && !document.querySelector('dialog[open]')) { e.preventDefault(); openSearch(); return; }
  if (typing || document.querySelector('dialog[open]') || (name.includes('ctrl+') && !Object.values(km).some((l) => l.includes(name)))) return;
  if (/^[1-9]$/.test(name) && S.svc) { const g = S.svc.groups[Number(name) - 1]; if (g && g.slides[0]) { e.preventDefault(); goLive(g.id, g.slides[0].id); if (S.view === 'item') { S.itemId = g.id; renderSide(); renderCenter(); } } return; }
  for (const [id, , , run] of ACTIONS) if (km[id].includes(name)) { e.preventDefault(); run(); return; }
});

function showKeys() {
  const draw = () => {
    const km = keyMap();
    return h('div', { class: 'keys' }, ACTIONS.map(([id, label, def]) => {
      const row = h('div', { class: 'krow' }, h('span', { class: 'kl', text: label }),
        h('span', { class: 'kk' }, km[id].length ? km[id].map((k) => h('kbd', { text: prettyKey(k) })) : h('span', { class: 'sub', text: 'none' })),
        h('button', { class: 'btn small', text: 'Change', onclick: async (e) => {
          const btn = e.target; btn.textContent = 'Press a key…'; capturing = true;
          const k = await new Promise((res) => { const f = (ev) => { const n = keyName(ev); if (!n) return; ev.preventDefault(); ev.stopPropagation(); window.removeEventListener('keydown', f, true); res(ev.key === 'Escape' ? null : n); }; window.addEventListener('keydown', f, true); });
          setTimeout(() => { capturing = false; }, 50);
          if (k) { const saved = keyMap(); for (const a of Object.keys(saved)) saved[a] = saved[a].filter((x) => x !== k); saved[id] = [k]; cache.set('keys', saved); }
          wrap.replaceChildren(draw());
        } }),
        h('button', { class: 'btn small', text: 'Reset', disabled: JSON.stringify(km[id]) === JSON.stringify(def), onclick: () => { const saved = keyMap(); saved[id] = def; cache.set('keys', saved); wrap.replaceChildren(draw()); } }));
      return row;
    }), h('div', { class: 'sub', style: 'margin-top:10px', text: 'Also: 1–9 jump to that item in the service · Ctrl+Z / Ctrl+Shift+Z undo / redo your edits · Esc closes dialogs.' }));
  };
  const wrap = h('div', {}, draw());
  modal('Keyboard shortcuts', wrap, [{ label: 'Done', cls: 'primary', value: null }]);
}


// ---------- websocket ----------
let wsDelay = 1000;
function connectWs() {
  const ws = backend ? backend.socket('operator') : new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  S.ws = ws;
  ws.onopen = () => { S.wsOpen = true; wsDelay = 1000; updateStatus(); scheduleOutline(); };
  ws.onclose = () => { S.wsOpen = false; updateStatus(); if (ws.auto) return; setTimeout(connectWs, wsDelay); wsDelay = Math.min(wsDelay * 2, 15000); }; // a Supabase channel rejoins by itself
  ws.onerror = () => ws.close();
  ws.onmessage = async (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.type === 'rc') return runRemote(m);
    if (m.type !== 'live' || !m.payload || m.payload.by === clientId) return;
    adoptLive(m.payload);
  };
}
async function adoptLive(p) { // another operator (or this one before a reload) moved the live position
  if (S.frozen) return;
  S.music = p.music ? { ...p.music, auto: true } : null; if (p.mix) S.mix = p.mix; if (p.musicFadeOut != null) S.lastFadeOut = p.musicFadeOut;
  if (p.ref && (!S.svc || S.svc.id !== p.ref.serviceId) && S.services.some((s) => s.id === p.ref.serviceId) && !S.dirty) { await openService(p.ref.serviceId); renderMain(); }
  S.live = { groupId: p.ref ? p.ref.groupId : null, slideId: p.ref ? p.ref.slideId : null, mode: p.mode || 'slide' };
  S.cd = p.cd && p.ref ? { groupId: p.ref.groupId, target: Date.now() + p.cd.remaining, style: p.cd.style, label: p.cd.label, zero: (groupById(p.ref.groupId) || {}).countdown ? groupById(p.ref.groupId).countdown.zero : 'welcome' } : null;
  if (p.ref && S.view === 'item' && groupById(p.ref.groupId) && S.itemId !== p.ref.groupId) { S.itemId = p.ref.groupId; renderSide(); renderCenter(); }
  refreshLive();
}

// ---------- outputs / team / account ----------
const KIND_LABEL = { main: 'Projector / main screen', stream: 'Livestream overlay (words over video)', stage: 'Stage monitor (current + next slide, for the band or speaker)' };
const POS_PRESETS = { 'Lower third': { pos: 'bottom', band: 30, inset: 6, width: 88 }, 'Wide lower': { pos: 'bottom', band: 24, inset: 4, width: 96 }, 'Top banner': { pos: 'top', band: 24, inset: 5, width: 92 }, 'Upper third': { pos: 'top', band: 34, inset: 6, width: 88 }, 'Full frame': { pos: 'middle', band: 80, inset: 6, width: 88 } };
// ---------- displays: the simple way to put the slides on a projector, a stage monitor or a stream ----------
const DISPLAY_INFO = {
  main: { icon: '🖥', what: 'The congregation screen — slides, pictures and video.' },
  stage: { icon: '🎸', what: 'For the band and speaker — current text, next slide and a clock.' },
  stream: { icon: '🎥', what: 'Text overlay for OBS, vMix or a live stream.' },
};
async function showDisplays() {
  try { S.outputs = await api('/outputs'); } catch { /* offline: use what we have */ }
  let live = {}, after = null; const wrap = h('div', { class: 'displays' });
  const poll = async () => { try { const st = await api('/outputs/status'); live = Object.fromEntries(st.outputs.map((o) => [o.id, o.connected])); if (wrap.isConnected) draw(); } catch { /* offline */ } };
  const close = (e, next) => { after = next; e.target.closest('dialog').close(); };
  const draw = () => {
    wrap.replaceChildren(
      h('div', { class: 'sub', text: 'Connect the projector or TV to this computer (set it to “extend” the desktop), then press “Show on a screen”.' }),
      ...S.outputs.map((o) => {
        const info = DISPLAY_INFO[o.config.kind] || DISPLAY_INFO.main; const on = Number(live[o.id]) > 0;
        const last = localStorage.getItem('wp_screen_' + o.id);
        return h('div', { class: 'dcard' },
          h('div', { class: 'dico', text: info.icon }),
          h('div', { class: 'dtxt' }, h('div', { class: 'dname' }, h('b', { text: o.name }), h('span', { class: 'dpill ' + (on ? 'on' : ''), text: on ? 'Showing' : 'Not open yet' })),
            h('div', { class: 'sub', text: o.config.mirrorOf ? 'A backup that shows exactly what the main screen shows.' : info.what }), last && !on && h('div', { class: 'sub', text: 'Last shown on: ' + last })),
          h('div', { class: 'dbtn' },
            h('button', { class: 'btn small primary', text: on ? 'Move to another screen' : 'Show on a screen', onclick: () => showOnScreen(o) }),
            h('button', { class: 'btn small', text: 'Copy link', title: 'Use in OBS, vMix, or another computer, tablet or TV browser', onclick: () => { navigator.clipboard && navigator.clipboard.writeText(`${location.origin}/output/${o.token}`); toast('Link copied'); } }),
            h('button', { class: 'btn small', text: 'Settings', onclick: (e) => close(e, o.id) })));
      }),
      h('div', { class: 'dadd' }, h('span', { class: 'sub', text: 'Add another display:' }),
        h('button', { class: 'btn small', text: '🎸 Stage display for the band', onclick: () => addDisplay('Stage', { kind: 'stage' }) }),
        h('button', { class: 'btn small', text: '🖥 Second main screen', onclick: () => addDisplay('Screen ' + (S.outputs.length + 1), { kind: 'main' }) }),
        h('button', { class: 'btn small', text: '🎥 Stream / OBS overlay', onclick: () => addDisplay('Stream', { kind: 'stream', transparent: true }) })),
      h('details', { class: 'dhelp' }, h('summary', { text: 'Something not working?' }),
        h('ul', {}, ['Screen stays black: click once on the projector window — browsers need one click before going full screen or playing sound.',
          'Projector not in the list: in Windows press Win+P, or on Mac open System Settings → Displays, and choose “Extend”. Then press “Show on a screen” again.',
          'It asked for permission to “manage windows on all your screens”: choose Allow — that is how we find the projector.',
          'Lost connection: the display keeps showing the last slide and reconnects by itself. It also keeps working with no internet if it is open on this computer.',
          'Another computer, tablet or smart-TV browser: press “Copy link” and open it there. No install needed.'].map((t) => h('li', { text: t })))));
  };
  async function addDisplay(name, config) { try { const r = await api('/outputs', { method: 'POST', body: { name, config } }); S.outputs.push(r); cache.set('outputs', S.outputs); draw(); toast('Added — press “Show on a screen”'); } catch (e) { toast(e.message); } }
  draw(); poll(); const t = setInterval(poll, 3000);
  await modal('Displays', wrap, [{ label: 'Done', cls: 'primary', value: null }]); clearInterval(t);
  cache.set('outputs', S.outputs);
  if (after) showOutputs(after);
}
/** Open an output full-size on a chosen screen. Uses the browser's screen list when allowed, a plain window otherwise. */
async function showOnScreen(o) {
  const url = `${location.origin}/output/${o.token}`, name = 'wp-output-' + o.id;
  const open = (b) => { const w = window.open(url, name, b ? `popup,left=${b.left},top=${b.top},width=${b.width},height=${b.height}` : 'popup,width=1280,height=720'); if (!w) toast('Your browser blocked the window — allow pop-ups for this site and try again.'); else if (b) { try { w.moveTo(b.left, b.top); w.resizeTo(b.width, b.height); } catch { /* ignore */ } } return w; };
  if (!window.getScreenDetails) { open(null); toast('Drag the window to the projector, then click it once to go full screen.'); return; }
  let details; try { details = await window.getScreenDetails(); } catch { open(null); toast('Allow “window management” to pick a screen — or drag the window to the projector and click it once.'); return; }
  const screens = details.screens;
  if (screens.length < 2) { open(null); toast('Only one screen found. Connect the projector and set it to “extend”, then try again.'); return; }
  const label = (s, i) => (s.label || '').trim() || `Screen ${i + 1}`;
  const minX = Math.min(...screens.map((s) => s.left)), minY = Math.min(...screens.map((s) => s.top)), maxX = Math.max(...screens.map((s) => s.left + s.width)), maxY = Math.max(...screens.map((s) => s.top + s.height));
  const k = Math.min(420 / (maxX - minX), 200 / (maxY - minY)); const last = localStorage.getItem('wp_screen_' + o.id);
  const pick = (s, i) => { localStorage.setItem('wp_screen_' + o.id, label(s, i)); open({ left: s.left, top: s.top, width: s.width, height: s.height }); toast(`Showing on ${label(s, i)} — click it once for full screen`); const d = document.querySelector('.spick'); if (d) d.closest('dialog').close(); };
  const map = h('div', { class: 'smap', style: `width:${(maxX - minX) * k}px;height:${(maxY - minY) * k}px` }, screens.map((s, i) => h('button', {
    class: 'sbox' + (s === details.currentScreen ? ' here' : '') + (label(s, i) === last ? ' last' : ''),
    style: `left:${(s.left - minX) * k}px;top:${(s.top - minY) * k}px;width:${s.width * k - 4}px;height:${s.height * k - 4}px`, onclick: () => pick(s, i) },
  h('b', { text: String(i + 1) }), h('span', { text: label(s, i) }), h('small', { text: `${s.width}×${s.height}${s === details.currentScreen ? ' · this computer' : ''}` }))));
  const identify = () => screens.forEach((s, i) => {
    const w = window.open('', 'wp-id-' + i, `popup,left=${s.left},top=${s.top},width=${s.width},height=${s.height}`); if (!w) return;
    w.document.write(`<body style="margin:0;background:#0a84ff;color:#fff;font:700 40vmin system-ui;display:grid;place-items:center">${i + 1}</body>`); setTimeout(() => w.close(), 2500);
  });
  modal(`Where should “${o.name}” appear?`, h('div', { class: 'spick' }, h('div', { class: 'sub', text: 'Click the screen your audience sees.' + (last ? ' The blue outline is where it was last time.' : '') }), map,
    h('button', { class: 'btn small', text: 'Show a number on each screen', onclick: identify })), [{ label: 'Cancel', value: null }]);
}
const barCss = (hex, op) => { const v = [1, 3, 5].map((i) => parseInt((hex || '#000000').slice(i, i + 2), 16)); return op ? `rgba(${v.join(',')},${op / 100})` : 'none'; };
async function showOutputs(startId) {
  try { S.outputs = await api('/outputs'); } catch { /* offline: use what we have */ }
  let selId = startId || (S.outputs[0] && S.outputs[0].id); let live = {};
  const refreshStatus = async () => { try { const st = await api('/outputs/status'); live = Object.fromEntries(st.outputs.map((o) => [o.id, o.connected])); if (wrap.isConnected) redraw(true); } catch { /* offline */ } };
  const wrap = h('div', { class: 'outs' });
  const redraw = (keepFocus) => {
    if (keepFocus && wrap.contains(document.activeElement) && ['INPUT', 'SELECT'].includes(document.activeElement.tagName)) return;
    const o = S.outputs.find((x) => x.id === selId) || S.outputs[0]; if (!o) return;
    const c = o.config;
    const url = `${location.origin}/output/${o.token}`;
    const save = async (patch, name) => { try { const r = await api('/outputs/' + o.id, { method: 'PUT', body: { ...(name !== undefined ? { name } : {}), config: patch } }); Object.assign(o, r); redraw(); } catch (e) { toast(e.message); } };
    const list = h('div', { class: 'olist' }, S.outputs.map((x) => h('button', { class: 'oitem' + (x.id === o.id ? ' sel' : ''), onclick: () => { selId = x.id; redraw(); } }, h('b', {}, h('span', { class: 'ldot ' + (live[x.id] ? 'on' : '') }), x.name), h('span', { class: 'sub', text: (x.config.mirrorOf ? 'Backup · ' : '') + KIND_LABEL[x.config.kind].split(' (')[0] + ' · ' + x.config.ratio + (live[x.id] ? ' · connected' : ' · not open') }))),
      h('button', { class: 'btn small', onclick: async () => { const r = await api('/outputs', { method: 'POST', body: { name: 'Output ' + (S.outputs.length + 1), config: { kind: 'stream', transparent: true } } }); S.outputs.push(r); selId = r.id; redraw(); } }, icon('plus'), 'Add output'));
    const name = h('input', { type: 'text', value: o.name, onchange: (e) => e.target.value.trim() && save({}, e.target.value.trim()) });
    const kind = h('select', { onchange: (e) => save({ kind: e.target.value, ...(e.target.value === 'stream' ? { transparent: true } : {}) }) }, Object.entries(KIND_LABEL).map(([k, l]) => h('option', { value: k, text: l, selected: c.kind === k })));
    const ratio = h('select', { onchange: (e) => save({ ratio: e.target.value }) }, ['16:9', '16:10', '4:3'].map((r) => h('option', { value: r, text: r, selected: c.ratio === r })));
    const clear = h('input', { type: 'checkbox', checked: c.transparent, onchange: (e) => save({ transparent: e.target.checked }) });
    const audio = h('input', { type: 'checkbox', checked: c.audio, onchange: (e) => save({ audio: e.target.checked }) });
    // live preview of where the text will sit
    const pv = h('div', { class: 'opv' + (c.transparent ? ' clear' : ''), style: `aspect-ratio:${c.ratio.replace(':', '/')}` }, h('div', { class: 'opv-band', style: `background:${barCss(c.bg, c.bgOpacity)};border-radius:6px;height:${c.band}%;width:${c.width}%;${c.pos === 'top' ? `top:${c.inset}%` : c.pos === 'bottom' ? `bottom:${c.inset}%` : 'top:50%;transform:translate(-50%,-50%)'};left:50%;${c.pos === 'middle' ? '' : 'transform:translateX(-50%)'}` }, h('span', { text: 'Amazing grace, how sweet the sound' })));
    const slider = (label, key, lo, hi) => { const out = h('span', { class: 'sub', text: c[key] + '%' }); return h('label', { class: 'f' }, h('span', { class: 'row' }, label, out), h('input', { type: 'range', min: lo, max: hi, value: c[key], oninput: (e) => { out.textContent = e.target.value + '%'; }, onchange: (e) => save({ [key]: Number(e.target.value) }) })); };
    const posSeg = h('div', { class: 'seg2' }, ['top', 'middle', 'bottom'].map((p) => h('button', { class: 'btn small' + (c.pos === p ? ' primary' : ''), text: p[0].toUpperCase() + p.slice(1), onclick: () => save({ pos: p }) })));
    const stream = c.kind === 'stream' && !c.mirrorOf;
    const mirror = h('select', { onchange: (e) => save({ mirrorOf: Number(e.target.value) }) }, h('option', { value: 0, text: 'No — it has its own layout', selected: !c.mirrorOf }), S.outputs.filter((x) => x.id !== o.id && !x.config.mirrorOf).map((x) => h('option', { value: x.id, text: 'Yes — a backup of ' + x.name, selected: c.mirrorOf === x.id })));
    wrap.replaceChildren(list, h('div', { class: 'oedit' },
      h('label', { class: 'f' }, 'Name', name), h('label', { class: 'f' }, 'Backup screen?', mirror), c.mirrorOf ? h('div', { class: 'sub', text: 'Shows exactly what the main screen shows, with the same layout. Keep its link open on a second computer in case the first one fails.' }) : null, !c.mirrorOf && h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Type', kind), h('label', { class: 'f' }, 'Aspect ratio', ratio)),
      stream && h('label', { class: 'chk' }, clear, ' Transparent background (text only — pictures and video stay solid)'),
      c.kind !== 'stage' && h('label', { class: 'chk' }, audio, ' Plays sound (music and video) from this output'),
      c.kind === 'stage' && h('div', { class: 'sub', text: 'Shows the current slide text, the next slide and a clock. Pictures and video appear as a label.' }),
      stream && h('div', { class: 'bgbar' }, h('b', { text: 'Text style for this overlay' }),
        h('label', { class: 'f' }, 'Font', h('select', { onchange: (e) => save({ font: e.target.value }) }, h('option', { value: '', text: 'Same as the slide', selected: !c.font }), ...Object.entries(FONTS).map(([k, v]) => h('option', { value: k, text: v.label, selected: c.font === k })), ...S.fonts.map((f) => h('option', { value: 'gf:' + f.family, text: f.family, selected: c.font === 'gf:' + f.family })))),
        h('div', { class: 'row', style: 'gap:12px;align-items:center' }, h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !c.color, onchange: (e) => save({ color: e.target.checked ? '' : (c.color || '#ffffff') }) }), ' Colour: same as the slide'), c.color ? h('input', { type: 'color', style: 'width:64px', value: c.color, onchange: (e) => save({ color: e.target.value }) }) : null)),
      stream && h('div', { class: 'bgbar' }, h('b', { text: 'Bar behind the words' }),
        h('label', { class: 'f' }, h('span', { class: 'row' }, 'Opacity', h('span', { class: 'sub', id: 'bgOpv', text: c.bgOpacity ? c.bgOpacity + '%' : 'Off' })), h('input', { type: 'range', min: 0, max: 100, value: c.bgOpacity, oninput: (e) => { document.getElementById('bgOpv').textContent = Number(e.target.value) ? e.target.value + '%' : 'Off'; const b = document.querySelector('.opv-band'); if (b) b.style.background = barCss(c.bg, Number(e.target.value)); }, onchange: (e) => save({ bgOpacity: Number(e.target.value) }) })),
        h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Colour', h('input', { type: 'color', value: c.bg, onchange: (e) => save({ bg: e.target.value }) })), slider('Space around words', 'bgPad', 0, 8))),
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
  redraw(); refreshStatus(); const poll = setInterval(refreshStatus, 4000);
  await modal('Display settings', wrap, [{ label: 'Done', cls: 'primary', value: null }]); clearInterval(poll);
  cache.set('outputs', S.outputs);
}
async function showTeam() {
  let users; try { users = await api('/users'); } catch (e) { return toast(e.message); }
  const name = h('input', { type: 'text', placeholder: 'Name' }), email = h('input', { type: 'email', placeholder: 'Email' }), pw = h('input', { type: 'text', placeholder: 'Temporary password (8+)' });
  const admin = h('input', { type: 'checkbox' }); const err = h('div', { class: 'err' });
  const list = h('table', { class: 'list' }, h('tbody', {}, users.map((u) => h('tr', {}, h('td', {}, h('b', { text: u.name })), h('td', { class: 'sub', text: u.email }), h('td', { class: 'sub', text: u.pending ? 'Invited' : u.isAdmin ? 'Admin' : '' }),
    h('td', {}, u.pending
      ? h('button', { class: 'btn small', text: 'Cancel invite', onclick: async (e) => { try { await api('/users/' + encodeURIComponent(u.id), { method: 'DELETE' }); e.target.closest('tr').remove(); } catch (x) { toast(x.message); } } })
      : h('button', { class: 'btn small', text: 'Reset password', onclick: async () => { const p = await promptText('Reset password', 'New temporary password (8+ characters)'); if (p) { try { await api(`/users/${u.id}/password`, { method: 'POST', body: { password: p } }); toast('Password reset'); } catch (e) { toast(e.message); } } } }))))));
  modal('Team', h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(560px,88vw)' }, list, h('b', { text: backend ? 'Invite a team member' : 'Add a team member' }),
    backend && h('div', { class: 'sub', text: 'They open the site, choose “I was invited — create my account”, and pick their own password.' }),
    h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px' }, name, email), !backend && pw, h('label', {}, admin, ' Administrator'), err),
  [{ label: 'Close', value: null }, { label: backend ? 'Invite' : 'Add member', cls: 'primary', action: async () => {
    try { await api('/users', { method: 'POST', body: { name: name.value, email: email.value, password: pw.value, isAdmin: admin.checked } }); toast(backend ? 'Invited — they can now create their account' : 'Member added — share the email and temporary password with them'); return true; } catch (e) { err.textContent = e.message; return false; }
  } }]);
}
function showAccount() {
  const cur = h('input', { type: 'password', placeholder: 'Current password' }), nw = h('input', { type: 'password', placeholder: 'New password (8+)' }); const err = h('div', { class: 'err' });
  modal('Account & settings', h('div', { style: 'display:flex;flex-direction:column;gap:10px;min-width:min(380px,86vw)' }, h('div', { class: 'sub', text: S.user.email }),
    h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, S.user.isAdmin && h('button', { class: 'btn small', onclick: (e) => { e.target.closest('dialog').close(); showTeam(); } }, icon('users'), 'Team & invites'), h('button', { class: 'btn small', onclick: (e) => { e.target.closest('dialog').close(); showKeys(); } }, icon('keyboard'), 'Keyboard shortcuts')),
    h('label', { class: 'f' }, 'Appearance', h('select', { onchange: (e) => { const v = e.target.value; if (v === 'auto') { localStorage.setItem('wp_appearance', 'auto'); delete document.documentElement.dataset.theme; } else { localStorage.setItem('wp_appearance', v); document.documentElement.dataset.theme = v; } } },
      [['dark', 'Dark'], ['light', 'Light'], ['auto', 'Automatic (match this computer)']].map(([v, l]) => h('option', { value: v, text: l, selected: (localStorage.getItem('wp_appearance') || 'dark') === v })))),
    h('label', { class: 'f' }, 'Song credits on screen (copyright and CCLI number)', h('select', { onchange: (e) => { localStorage.setItem('wp_songfooter', e.target.value); toast('Saved — applies to songs you add from now on'); } },
      [['last', 'Show on the last slide'], ['first', 'Show on the first slide'], ['both', 'Show on first and last'], ['off', 'Never show']].map(([v, l]) => h('option', { value: v, text: l, selected: (localStorage.getItem('wp_songfooter') || 'last') === v })))),
    h('b', { text: 'Change password' }), cur, nw, err),
    [{ label: 'Sign out', cls: 'danger', action: async () => { try { await api('/logout', { method: 'POST' }); } catch { /* ignore */ } cache.del('status'); location.reload(); } },
      { label: 'Close', value: null },
      { label: 'Change password', cls: 'primary', action: async () => { try { await api('/me/password', { method: 'POST', body: { current: cur.value, password: nw.value } }); toast('Password changed'); return true; } catch (e) { err.textContent = e.message; return false; } } }]);
}

// ================= Phase 3: scripture, media, music =================
const fmtSize = (n) => (n > 1e8 ? (n / 1e9).toFixed(2) + ' GB' : n > 1e5 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');

function mediaThumb(m, { bare } = {}) {
  const wrap = h('div', { class: 'mthumb' + (bare ? ' bare' : '') });
  wrap.style.objectFit = m.fit === 'cover' ? 'cover' : 'contain';
  if (m.type === 'video') { const v = h('video', { src: mediaUrl(m.file) + '#t=0.1', preload: 'metadata', muted: true }); v.muted = true; v.style.objectFit = m.fit === 'cover' ? 'cover' : 'contain'; wrap.append(...[v, !bare && h('span', { class: 'vbadge' }, icon('play'))].filter(Boolean)); }
  else { const i = h('img', { src: mediaUrl(m.file), alt: '', loading: 'lazy' }); i.style.objectFit = m.fit === 'cover' ? 'cover' : 'contain'; wrap.append(i); }
  return wrap;
}

// ---- upload with progress ----
function uploadFile(file, onProgress) {
  if (backend) return backend.uploadMedia(file, onProgress);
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
// Folders: a file's folder is the part of its name before " › " (no database change needed, so it works everywhere)
const FSEP = ' › ';
const mFolder = (m) => { const n = (m && m.name) || ''; const i = n.indexOf(FSEP); return i > 0 ? n.slice(0, i) : ''; };
const mBase = (m) => { const n = (m && m.name) || ''; const i = n.indexOf(FSEP); return i > 0 ? n.slice(i + FSEP.length) : n; };
const cleanFolder = (v) => String(v || '').replace(/[›\\/<>"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
const mFolders = () => [...new Set([...S.media.map(mFolder).filter(Boolean), ...(S.extraFolders || [])])].sort((x, y) => x.localeCompare(y));
async function moveMedia(m, folder) {
  const name = (folder ? folder + FSEP : '') + mBase(m);
  const r = await api('/media/' + m.id, { method: 'PUT', body: { name } }); m.name = (r && r.name) || name; cache.set('media', S.media);
}
const mediaTile = (m, { onclick, sel, showFolder, drag } = {}) => h('div', { class: 'mtile' + (sel ? ' sel' : ''), onclick, draggable: !!drag, ondragstart: drag ? (e) => libDrag(e, { kind: 'media', id: m.id }) : null },
  h('div', { class: 'mt-img' }, m.type === 'audio' ? h('div', { class: 'aicon' }, icon('music')) : mediaThumb({ file: m.file, type: m.type, fit: 'cover' }, { bare: true })),
  h('div', { class: 'mt-name', text: mBase(m), title: mBase(m) }), h('div', { class: 'mt-sub', text: m.type + ' · ' + fmtSize(m.size) }));

/** Pick from the library (and upload new). Returns array of media rows. */
async function pickMedia({ types = ['image', 'video', 'audio'], multiple = true } = {}) {
  let chosen = []; const grid = h('div', { class: 'mgrid' }); const ups = h('div', { class: 'uplist' });
  const accept = { image: 'image/*', video: 'video/*', audio: 'audio/*' };
  let pf = null; // folder filter inside the picker
  const fbar = h('div', { class: 'folderbar', style: 'margin:0' });
  const drawFolders = () => { const fs = mFolders(); fbar.replaceChildren(...(fs.length ? [h('button', { class: 'chipbtn' + (pf === null ? ' on' : ''), onclick: () => { pf = null; drawFolders(); draw(); } }, 'All'), ...fs.map((f) => h('button', { class: 'chipbtn' + (pf === f ? ' on' : ''), onclick: () => { pf = f; drawFolders(); draw(); } }, '📁 ' + f)), h('button', { class: 'chipbtn' + (pf === '' ? ' on' : ''), onclick: () => { pf = ''; drawFolders(); draw(); } }, 'No folder')] : [])); };
  const draw = () => {
    const items = S.media.filter((m) => types.includes(m.type) && (pf === null || mFolder(m) === pf));
    grid.replaceChildren(...items.map((m) => mediaTile(m, { sel: chosen.includes(m.id), onclick: () => { chosen = multiple ? (chosen.includes(m.id) ? chosen.filter((x) => x !== m.id) : [...chosen, m.id]) : [m.id]; draw(); } })));
    if (!items.length) grid.replaceChildren(h('div', { class: 'empty', text: 'Nothing here yet — upload a file.' }));
  };
  const inp = h('input', { type: 'file', multiple, accept: types.map((t) => accept[t]).join(','), class: 'hidden', onchange: async () => { const added = await uploadFiles([...inp.files], ups); added.forEach((m) => { if (!chosen.includes(m.id) && types.includes(m.type)) chosen = multiple ? [...chosen, m.id] : [m.id]; }); inp.value = ''; draw(); } });
  drawFolders(); draw();
  const body = h('div', { class: 'picker' }, h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => inp.click() }, icon('upload'), 'Upload…'), inp, h('span', { class: 'sub', text: 'Images, ' + (types.includes('video') ? 'videos, ' : '') + 'or audio you have the rights to use.' })), fbar, ups, grid);
  const r = await modal('Choose ' + (types.length === 1 ? types[0] : 'media'), body, [{ label: 'Cancel', value: null }, { label: 'Choose', cls: 'primary', action: () => (chosen.length ? true : (toast('Pick something first'), false)) }]);
  return r ? chosen.map((id) => S.media.find((m) => m.id === id)).filter(Boolean) : [];
}

// the folder shown on the Media page: null = everything, '' = files in no folder, otherwise a folder name
const folderPick = (cur, { withNew = true, none = 'No folder' } = {}) => {
  const sel = h('select', {}, h('option', { value: '', text: none }), ...mFolders().map((f) => h('option', { value: f, text: '📁 ' + f, selected: f === cur })), withNew ? h('option', { value: '__new', text: '＋ New folder…' }) : null);
  return sel;
};
async function uploadIntoFolder(files, ui, folder) {
  const added = await uploadFiles(files, ui);
  if (folder) for (const m of added) { try { await moveMedia(m, folder); } catch { /* keep it in the library */ } }
  return added;
}
function renderMedia() {
  const ups = h('div', { class: 'uplist' });
  const cur = S.mediaFolder === undefined ? null : S.mediaFolder;
  const inp = h('input', { type: 'file', multiple: true, accept: 'image/*,video/*,audio/*', class: 'hidden', onchange: async () => { await uploadIntoFolder([...inp.files], ups, cur); inp.value = ''; renderMedia(); } });
  const q = (S.mediaQ || '').toLowerCase(), ty = S.mediaType || '';
  const inFolder = (m) => cur === null || mFolder(m) === cur;
  const tiles = S.media.filter((m) => inFolder(m) && (!ty || m.type === ty) && (!q || (m.name || '').toLowerCase().includes(q))).map((m) => mediaTile(m, { onclick: () => mediaActions(m), showFolder: cur === null, drag: true }));
  const zone = h('div', { class: 'dropzone', ondragover: (e) => { e.preventDefault(); zone.classList.add('over'); }, ondragleave: () => zone.classList.remove('over'), ondrop: async (e) => { e.preventDefault(); zone.classList.remove('over'); await uploadIntoFolder([...e.dataTransfer.files], ups, cur); renderMedia(); } },
    icon('upload'), h('span', { text: cur ? `Drop files here to put them in “${cur}”, or ` : 'Drop images, videos and music here, or ' }), h('button', { class: 'btn small', onclick: () => inp.click() }, 'Choose files'), inp);
  const folders = mFolders(); const unfiled = S.media.filter((m) => !mFolder(m)).length;
  const chip = (label, val, n) => h('button', { class: 'chipbtn' + (cur === val ? ' on' : ''), onclick: () => { S.mediaFolder = val; renderMedia(); } }, label, n != null ? h('span', { class: 'n', text: n }) : null);
  const bar = (folders.length || cur !== null) ? h('div', { class: 'folderbar' }, chip('All', null, S.media.length), ...folders.map((f) => chip('📁 ' + f, f, S.media.filter((m) => mFolder(m) === f).length)), folders.length ? chip('No folder', '', unfiled) : null,
    h('button', { class: 'chipbtn add', title: 'Make a new folder', onclick: newMediaFolder }, '＋ New folder')) : h('div', { class: 'folderbar' }, h('button', { class: 'chipbtn add', title: 'Group your pictures, videos and music into folders', onclick: newMediaFolder }, '＋ New folder'));
  const folderTools = cur ? h('div', { class: 'row', style: 'gap:8px;margin:0 0 10px' }, h('button', { class: 'btn small', text: 'Rename folder', onclick: async () => { const v = cleanFolder(await promptText('Rename folder', 'Name', cur)); if (!v || v === cur) return; for (const m of S.media.filter((x) => mFolder(x) === cur)) await moveMedia(m, v); S.extraFolders = (S.extraFolders || []).filter((f) => f !== cur); S.mediaFolder = v; renderMedia(); } }),
    h('button', { class: 'btn small', text: 'Remove folder', title: 'The files stay in your library, just without a folder', onclick: async () => { if (!(await confirmBox(`Remove the folder “${cur}”? Its files are kept, with no folder.`, 'Remove'))) return; for (const m of S.media.filter((x) => mFolder(x) === cur)) await moveMedia(m, ''); S.extraFolders = (S.extraFolders || []).filter((f) => f !== cur); S.mediaFolder = null; renderMedia(); } })) : null;
  $main.replaceChildren(...[h('div', { class: 'view-head' }, h('h2', { text: cur ? '📁 ' + cur : cur === '' ? 'No folder' : 'Media' }), h('span', { class: 'sub', text: tiles.length + (tiles.length === 1 ? ' file' : ' files') })), bar, folderTools, zone, ups,
    S.media.length > 6 && h('div', { class: 'row', style: 'gap:8px;margin:10px 0' }, h('input', { type: 'search', placeholder: 'Search media…', value: S.mediaQ || '', oninput: (e) => { S.mediaQ = e.target.value; const pos = e.target.selectionStart; renderMedia(); const el = document.querySelector('.main input[type=search]'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } } }),
      h('select', { onchange: (e) => { S.mediaType = e.target.value; renderMedia(); } }, [['', 'All types'], ['image', 'Pictures'], ['video', 'Videos'], ['audio', 'Music']].map(([v, l]) => h('option', { value: v, text: l, selected: (S.mediaType || '') === v })))),
    tiles.length ? h('div', { class: 'mgrid' }, tiles) : h('div', { class: 'empty', text: S.media.length ? (cur ? 'This folder is empty — drop files above, or open a file and choose “Move to folder”.' : 'Nothing matches.') : 'No media yet — drop pictures, videos or music above.' })].filter(Boolean));
}
async function newMediaFolder() {
  const v = cleanFolder(await promptText('New folder', 'Folder name', '')); if (!v) return;
  S.extraFolders = [...new Set([...(S.extraFolders || []), v])]; S.mediaFolder = v; renderMedia();
}
async function mediaActions(m) {
  const fsel = folderPick(mFolder(m)); fsel.value = mFolder(m);
  const preview = m.type === 'audio' ? h('audio', { src: mediaUrl(m.file), controls: true }) : m.type === 'video' ? h('video', { src: mediaUrl(m.file), controls: true }) : h('img', { src: mediaUrl(m.file) });
  const r = await modal(mBase(m), h('div', { class: 'mpreview' }, preview, h('div', { class: 'sub', text: m.type + ' · ' + fmtSize(m.size) }), h('label', { class: 'f', style: 'width:100%;margin-top:10px' }, 'Folder', fsel)),
    [{ label: 'Delete', cls: 'danger', value: 'del' }, { label: 'Rename', value: 'ren' }, { label: 'Done', cls: 'primary', value: 'done' }]);
  if (r) {
    let target = fsel.value; if (target === '__new') { target = cleanFolder(await promptText('New folder', 'Folder name', '')); if (target) S.extraFolders = [...new Set([...(S.extraFolders || []), target])]; else target = mFolder(m); }
    if (r === 'ren') { const v = await promptText('Rename', 'Name', mBase(m)); if (v) { const nm = (target ? target + FSEP : '') + v.replace(/[›\\/]/g, ' ').trim(); await api('/media/' + m.id, { method: 'PUT', body: { name: nm } }); m.name = nm; cache.set('media', S.media); } else if (target !== mFolder(m)) await moveMedia(m, target); }
    else if (r === 'del') { if (await confirmBox(`Delete “${mBase(m)}”? Slides, themes or music that use it will show nothing.`)) { await api('/media/' + m.id, { method: 'DELETE' }); S.media = S.media.filter((x) => x.id !== m.id); cache.set('media', S.media); } }
    else if (target !== mFolder(m)) await moveMedia(m, target);
  }
  renderMedia();
}
async function addMediaSlides(g) {
  const picked = await pickMedia({ types: ['image', 'video'], multiple: true });
  if (!picked.length) return;
  for (const m of picked) g.slides.push({ id: uid(), kind: 'media', label: '', text: '', ref: '', media: { file: m.file, type: m.type, name: mBase(m), fit: 'contain', loop: false, mute: false } });
  touch(); renderCenter(); renderSide();
}


// ---- bring in a PDF or a folder of pictures: each page / picture becomes a full-screen picture slide ----
const natural = (x, y) => String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
function addPictureSlides(g, rows) {
  if (!rows.length) return;
  for (const m of rows) g.slides.push({ id: uid(), kind: 'media', label: '', text: '', ref: '', media: { file: m.file, type: 'image', name: mBase(m).replace(/\.[^.]+$/, ''), fit: 'contain', loop: false, mute: false } });
  touch(); renderCenter(); renderSide(); toast(`${rows.length} slide${rows.length === 1 ? '' : 's'} added — every picture is also in Media files › ${mFolder(rows[0]) || 'your library'}`);
}
async function importPicturesDialog(g) {
  const status = h('div', { class: 'sub', text: 'Pick a folder from your computer, or select many pictures at once. They are added in name order (1, 2, 10…) and kept in a folder in Media files.' });
  const prog = h('progress', { max: 1, value: 0, style: 'width:100%;display:none' });
  const go = async (files) => {
    files = [...files].filter((f) => /\.(png|jpe?g|gif|webp)$/i.test(f.name) || /^image\/(png|jpeg|gif|webp)$/.test(f.type)).sort((x, y) => natural(x.webkitRelativePath || x.name, y.webkitRelativePath || y.name));
    if (!files.length) { status.textContent = 'No pictures found there (PNG, JPG, GIF or WebP).'; return; }
    if (files.length > 200) { status.textContent = `That folder has ${files.length} pictures — up to 200 at a time, please.`; return; }
    const top = files[0].webkitRelativePath ? files[0].webkitRelativePath.split('/')[0] : ''; const folder = cleanFolder(top) || 'Imported pictures';
    prog.style.display = ''; box.querySelectorAll('button,input').forEach((e) => { e.disabled = true; });
    const rows = []; let n = 0;
    for (const f of files) { status.textContent = `Adding picture ${++n} of ${files.length}…`; prog.value = n / files.length; const [m] = await uploadIntoFolder([f], null, folder); if (m) rows.push(m); }
    box.closest('dialog').close(); addPictureSlides(g, rows);
  };
  const folderIn = h('input', { type: 'file', class: 'hidden', multiple: true, webkitdirectory: true, onchange: () => go(folderIn.files) });
  const filesIn = h('input', { type: 'file', class: 'hidden', multiple: true, accept: 'image/*', onchange: () => go(filesIn.files) });
  const box = h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(520px,86vw)' }, status,
    h('div', { class: 'row', style: 'gap:8px' }, h('button', { class: 'btn primary', onclick: () => folderIn.click() }, icon('upload'), 'Choose a folder…'), h('button', { class: 'btn', onclick: () => filesIn.click() }, 'Choose pictures…'), folderIn, filesIn), prog);
  await modal('Folder of pictures', box, [{ label: 'Cancel', value: null }]);
}
async function importPdfDialog(g) {
  const status = h('div', { class: 'sub', text: 'Each page becomes a full-screen picture slide. The pages are also kept in a folder in Media files.' });
  const prog = h('progress', { max: 1, value: 0, style: 'width:100%;display:none' });
  const go = async (f) => {
    if (!f) return;
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { status.textContent = 'That is not a PDF file.'; return; }
    box.querySelectorAll('button,input').forEach((e) => { e.disabled = true; }); prog.style.display = '';
    try {
      status.textContent = 'Opening the PDF…';
      const pdfjs = await import('/vendor/pdfjs/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
      const total = Math.min(doc.numPages, 150); const base = f.name.replace(/\.pdf$/i, ''); const folder = cleanFolder(base) || 'PDF'; const rows = [];
      for (let i = 1; i <= total; i++) {
        status.textContent = `Preparing page ${i} of ${total}…`; prog.value = (i - 0.5) / total;
        const page = await doc.getPage(i); const vp0 = page.getViewport({ scale: 1 }); const vp = page.getViewport({ scale: Math.min(3, 1920 / vp0.width) });
        const canvas = document.createElement('canvas'); canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
        const file = new File([blob], `${base} – page ${String(i).padStart(2, '0')}.jpg`, { type: 'image/jpeg' });
        const [m] = await uploadIntoFolder([file], null, folder); if (m) rows.push(m); prog.value = i / total; page.cleanup();
      }
      await doc.destroy(); box.closest('dialog').close(); addPictureSlides(g, rows);
      if (doc.numPages > total) toast(`Only the first ${total} pages were added.`);
    } catch (e) { status.textContent = 'Could not read that PDF' + (e && e.message ? ' (' + e.message + ')' : '') + '. If it is password-protected, remove the password first.'; box.querySelectorAll('button,input').forEach((x) => { x.disabled = false; }); prog.style.display = 'none'; }
  };
  const inp = h('input', { type: 'file', class: 'hidden', accept: '.pdf,application/pdf', onchange: () => go(inp.files[0]) });
  const box = h('div', { style: 'display:flex;flex-direction:column;gap:12px;min-width:min(520px,86vw)', ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); go(e.dataTransfer.files[0]); } }, status,
    h('div', { class: 'row', style: 'gap:8px' }, h('button', { class: 'btn primary', onclick: () => inp.click() }, icon('upload'), 'Choose a PDF…'), inp), prog);
  await modal('Import a PDF', box, [{ label: 'Cancel', value: null }]);
}

// ---- scripture ----
const tById = () => S.translations;
const verseHtml = (verses) => verses.map((v) => h('span', { class: 'vs' }, h('sup', { text: v.v }), ' ' + v.text + ' '));
/** Slides for a looked-up passage (one or more, split to a comfortable size). */
function passageSlides(data, { maxChars = 220, numbers = true } = {}) {
  const full = formatRef(data.book.name, data.verses, data.ends) + ' (' + data.translation + ')';
  const parts = splitPassage(data.verses, { maxChars, numbers });
  return parts.map((p) => ({ id: uid(), kind: 'scripture', label: parts.length > 1 ? formatRef(data.book.name, data.verses.filter((v) => p.verses.some((x) => x.c === v.c && x.v === v.v)), data.ends) : '', text: p.text, ref: full }));
}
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
  const build = () => (data ? passageSlides(data, { maxChars: Number(size.value), numbers: nums.checked }) : []);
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
    h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Words per slide', size), h('label', { class: 'chk' }, nums, ' Show verse numbers')), h('hr'), q, results);
  setTimeout(() => ref.focus(), 30);
  const r = await modal('Add scripture', body, [{ label: 'Cancel', value: null }, { label: 'Add slides', cls: 'primary', action: () => (data ? true : (toast('Enter a reference first'), false)) }]);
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
async function musicDialog(g, s) {
  const tgt = s || g; // a single slide, or the whole item
  const m = tgt.music ? { ...tgt.music } : null; let cur = m; const nameEl = h('b', { text: cur ? cur.name || cur.file : 'None' });
  const vol = h('input', { type: 'range', min: 0, max: 100, value: cur ? cur.volume : 70 });
  const fin = h('input', { type: 'number', min: 0, max: 30, step: 0.5, value: cur ? cur.fadeIn : 4, style: 'width:80px' }), fout = h('input', { type: 'number', min: 0, max: 30, step: 0.5, value: cur ? cur.fadeOut : 3, style: 'width:80px' });
  const choose = h('button', { class: 'btn', onclick: async () => { const [a] = await pickMedia({ types: ['audio'], multiple: false }); if (a) { cur = { ...(cur || {}), file: a.file, name: a.name }; nameEl.textContent = a.name; } } }, 'Choose track…');
  const body = h('div', { class: 'scrip' }, h('div', { class: 'sub', text: (s ? 'Starts when you show this slide and keeps playing until you move to a slide or item with different music, or without any.' : 'Plays when you go live on this item and keeps playing under the slides. It fades out when you move to something without music.') }), h('div', { class: 'row' }, nameEl, choose), h('label', { class: 'f' }, 'Volume', vol), h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Fade in (seconds)', fin), h('label', { class: 'f' }, 'Fade out (seconds)', fout)));
  const r = await modal((s ? 'Music for this slide — ' : 'Background music — ') + (g.title || (GROUP_TYPES[g.type] || {}).label || 'this item'), body, [{ label: 'Cancel', value: null }, ...(tgt.music ? [{ label: 'Remove music', cls: 'danger', value: 'rm' }] : []), { label: 'Save', cls: 'primary', action: () => (cur && cur.file ? true : (toast('Choose a track first'), false)) }]);
  if (r === 'rm') { delete tgt.music; } else if (r) { tgt.music = { file: cur.file, name: cur.name || '', volume: Number(vol.value), fadeIn: Number(fin.value), fadeOut: Number(fout.value) }; } else return;
  touch(); renderCenter(); renderSide();
}
/** The music for what is on screen: the slide's own music if it has some, otherwise the item's. */
const musicOf = (cur) => (cur ? cur.slide.music || cur.group.music || null : null);
function syncMusicForGroup() {
  const mu = musicOf(currentRef());
  if (mu) { if (!S.music || S.music.file !== mu.file) S.music = { ...mu, auto: true }; else { S.music = { ...S.music, ...mu, auto: true }; } }
  else if (S.music && S.music.auto) { S.lastFadeOut = S.music.fadeOut; S.music = null; }
  updateAudioUi();
}
function toggleMusic() {
  if (S.music) { S.lastFadeOut = S.music.fadeOut ?? 3; S.music = null; }
  else { const g = groupById(S.live.groupId) || curGroup(); const mu = musicOf(currentRef()) || (g && g.music); if (!mu) return toast('This item has no music. Drag a song from Library › Audio onto it, or use its Music button.'); S.music = { ...mu, auto: false }; }
  publish({ force: true }); updateAudioUi();
}
function setMix(k, v) { S.mix = { ...S.mix, [k]: Number(v) / 100 }; clearTimeout(setMix.t); setMix.t = setTimeout(() => publish({ force: true }), 60); }
function sendCmd(action) { const m = { type: 'cmd', action }; if (bc) bc.postMessage(m); if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(m)); }
function toggleVideo() { S.videoPaused = !S.videoPaused; sendCmd(S.videoPaused ? 'pause' : 'play'); updateAudioUi(); }
function updateAudioUi() {
  scheduleOutline();
  const t = document.getElementById('atrack'), b = document.getElementById('bMusic'); if (!t || !b) return;
  t.textContent = S.music ? S.music.name || 'Playing' : 'Off'; b.replaceChildren(icon(S.music ? 'stop' : 'play'), S.music ? 'Stop' : 'Play');
  const pt = document.getElementById('bPlayT'); if (pt) pt.textContent = S.videoPaused ? 'Play video' : 'Pause video';
  // volume sliders only matter while there is music or a video: hiding them leaves room for the service list
  const cur = currentRef(); const vid = !!(cur && cur.slide && cur.slide.media && cur.slide.media.type === 'video' && S.live.mode === 'slide');
  const mv = document.getElementById('mvolRow'), vv = document.getElementById('vvolRow'); if (mv) mv.style.display = S.music ? '' : 'none'; if (vv) vv.style.display = vid ? '' : 'none';
}

// ---- offline media prep: cache every referenced file so the service runs with no internet ----
async function prepareService() {
  if (!S.svc || !('caches' in window)) return;
  const files = new Set();
  for (const g of S.svc.groups) {
    if (g.music) files.add(g.music.file);
    for (const sl of g.slides || []) { if (sl.media) files.add(sl.media.file); if (sl.music) files.add(sl.music.file); }
    for (const th of [resolveTheme(g), ...g.slides.map((x) => resolveTheme(g, x))]) { if (th && th.type === 'image' && th.image) files.add(th.image); if (th && th.type === 'video' && th.video) files.add(th.video); }
  }
  if (!files.size) { S.prep = null; renderPrep(); return; }
  try {
    const c = await caches.open('wp-media'); let done = 0; S.prep = { total: files.size, done: 0, fail: 0 }; renderPrep();
    for (const f of files) {
      const key = mediaKey(f);
      try { if (!(await c.match(key))) { const r = await fetch(mediaUrl(f), { credentials: 'same-origin' }); if (r.ok && r.status === 200) await c.put(key, r); else S.prep.fail++; } }
      catch { S.prep.fail++; }
      S.prep.done = ++done; renderPrep();
    }
  } catch { /* storage unavailable */ }
}
function renderPrep() {
  const el = document.getElementById('prep'); if (!el) return;
  const p = S.prep; el.textContent = !p ? '' : p.done < p.total ? `Saving media for offline… ${p.done}/${p.total}` : p.fail ? `${p.fail} media file${p.fail > 1 ? 's' : ''} not saved offline` : 'Media saved for offline';
}

// ================= Phase 5: looping, countdown, welcome, search, undo =================
function startAutomation(prevGroupId, groupId) {
  const g = groupById(groupId);
  clearInterval(S.loopTimer); S.loopTimer = null;
  if (g && g.type === 'looping' && g.loop && g.loop.on && g.slides.length > 1) S.loopTimer = setInterval(loopAdvance, g.loop.seconds * 1000);
  if (g && g.countdown && ['looping', 'announcements', 'countdown'].includes(g.type)) {
    if (!S.cd || S.cd.groupId !== groupId || prevGroupId !== groupId) { // a fresh entry (re)starts it; moving between slides of the same item doesn't
      const t = countdownTarget(g.countdown, Date.now(), S.svc);
      S.cd = t ? { groupId, target: t, style: g.type === 'countdown' ? 'center' : 'corner', label: g.countdown.label || '', zero: g.countdown.zero, look: g.countdown.look || null } : null;
      if (!t) toast(g.countdown.mode === 'service' ? (S.svc && S.svc.time ? 'Countdown not shown — this service’s start time has already passed.' : 'Countdown not shown — set a start time for this service (Services list → Edit).') : 'Countdown not shown — its time has already passed.');
    }
  } else S.cd = null;
}
function loopAdvance() {
  if (S.frozen || S.live.mode !== 'slide') return;
  const g = groupById(S.live.groupId); if (!g) return;
  const act = g.slides.filter((s) => slideActive(s)); if (act.length < 2) return;
  const i = act.findIndex((s) => s.id === S.live.slideId);
  S.live.slideId = act[(i + 1) % act.length].id;
  publish(); refreshLive();
}
function goWelcome(quiet) {
  const w = S.svc && S.svc.groups.find((g) => g.type === 'welcome' && g.slides[0]);
  if (S.frozen) return toast('Output is frozen');
  if (w) { goLive(w.id, w.slides[0].id); if (S.view === 'item') { S.itemId = w.id; renderSide(); renderCenter(); } }
  else { S.cd = null; clearInterval(S.loopTimer); S.live.mode = 'logo'; publish(); refreshLive(); if (!quiet) toast('No Welcome item in this service — showing the logo'); }
}
/** Countdown reached zero and there is no Welcome item: move to the next slide in the service, or just turn the countdown off. */
function afterCountdown(groupId) {
  const flat = S.svc && !S.frozen && S.live.mode === 'slide' && S.live.groupId === groupId ? flattenService(S.svc.groups) : null;
  const last = flat ? flat.map((x) => x.group.id).lastIndexOf(groupId) : -1;
  const next = last >= 0 ? flat.slice(last + 1).find((x) => !['looping', 'announcements'].includes(x.group.type) || slideActive(x.slide)) : null;
  if (!next) { publish(); refreshLive(); toast('Countdown finished'); return; } // nothing after it: the countdown simply disappears
  goLive(next.group.id, next.slide.id);
  if (S.view === 'item') { S.itemId = next.group.id; renderSide(); renderCenter(); }
  toast('Countdown finished — next slide');
}
function updateLiveCd() {
  const scr = document.getElementById('livescreen'); if (!scr) return;
  let el = document.getElementById('livecd');
  if (!S.cd || S.live.mode !== 'slide') { if (el) el.remove(); return; }
  if (!el) { el = h('span', { class: 'livecd', id: 'livecd' }); scr.append(el); }
  el.textContent = fmtCountdown(S.cd.target - Date.now());
}
setInterval(() => {
  updateLiveCd();
  if (S.cd && Date.now() >= S.cd.target) {
    const cd = S.cd; S.cd = null;
    if (cd.zero === 'stay') publish();
    else if (S.svc && S.svc.groups.some((g) => g.type === 'welcome' && g.slides[0])) { goWelcome(true); toast('Countdown finished — Welcome screen'); }
    else afterCountdown(cd.groupId);
  }
}, 500);
setInterval(() => { if (S.cd && S.live.mode === 'slide' && !S.frozen) publish({ refresh: true }); }, 10000); // keep reconnecting outputs accurate

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function cdSummary(c) {
  if (c.mode === 'duration') return `${c.minutes}:${String(c.seconds).padStart(2, '0')}`;
  if (c.mode === 'service') return S.svc && S.svc.time ? `service start, ${fmtClock(S.svc.time)}` : 'service start time (not set)';
  return c.weekly ? `${c.days.map((d) => DAYS[d]).join('/')} ${c.time}` : `${c.date || 'date?'} ${c.time}`;
}
async function loopDialog(g) {
  const on = h('input', { type: 'checkbox', checked: !g.loop || g.loop.on }), sec = h('input', { type: 'number', min: 2, max: 120, value: g.loop ? g.loop.seconds : 8, style: 'width:90px' });
  const r = await modal('Loop — ' + (g.title || 'Looping'), h('div', { class: 'scrip' }, h('label', { class: 'chk' }, on, ' Advance automatically when this item goes live'), h('label', { class: 'f' }, 'Seconds per slide', sec), h('div', { class: 'sub', text: 'Starts when you click a slide here and keeps looping until you move to another item. Slides outside their date range are skipped.' })), [{ label: 'Cancel', value: null }, { label: 'Save', cls: 'primary', value: true }]);
  if (!r) return;
  g.loop = { on: on.checked, seconds: Math.min(120, Math.max(2, Number(sec.value) || 8)) };
  touch(); renderCenter();
  if (S.live.groupId === g.id) startAutomation(g.id, g.id);
}
async function countdownDialog(g) {
  const c = { mode: 'service', time: '10:00', weekly: true, days: [0], date: '', minutes: 5, seconds: 0, label: g.type === 'countdown' ? 'Service starts in' : '', zero: 'welcome', ...(g.countdown || {}) };
  const mode = h('select', {}, h('option', { value: 'service', text: 'Count down to this service’s start time', selected: c.mode === 'service' }), h('option', { value: 'time', text: 'Count down to a different time', selected: c.mode === 'time' }), h('option', { value: 'duration', text: 'Count down a set length of time', selected: c.mode === 'duration' }));
  const time = h('input', { type: 'time', value: c.time }), date = h('input', { type: 'date', value: c.date });
  const weekly = h('input', { type: 'checkbox', checked: c.weekly });
  const days = DAYS.map((d, i) => { const b = h('button', { type: 'button', class: 'btn small' + (c.days.includes(i) ? ' primary' : ''), text: d, onclick: () => { c.days = c.days.includes(i) ? c.days.filter((x) => x !== i) : [...c.days, i]; if (!c.days.length) c.days = [i]; days.forEach((x, j) => x.classList.toggle('primary', c.days.includes(j))); } }); return b; });
  const mins = h('input', { type: 'number', min: 0, max: 600, value: c.minutes, style: 'width:90px' }), secs = h('input', { type: 'number', min: 0, max: 59, value: c.seconds, style: 'width:90px' });
  const label = h('input', { type: 'text', value: c.label, placeholder: 'e.g. Service starts in', maxlength: 60 });
  const zero = h('select', {}, h('option', { value: 'welcome', text: 'Go to the Welcome screen, or the next slide if there is none', selected: c.zero !== 'stay' }), h('option', { value: 'stay', text: 'Stay on this slide', selected: c.zero === 'stay' }));
  const rowTime = h('div', { class: 'scrip' }, h('label', { class: 'f' }, 'Time of day', time), h('label', { class: 'chk' }, weekly, ' Repeats every week'), h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, days), h('label', { class: 'f' }, 'Date (when not weekly)', date));
  const rowDur = h('div', { class: 'row' }, h('label', { class: 'f' }, 'Minutes', mins), h('label', { class: 'f' }, 'Seconds', secs));
  const rowSvc = h('div', { class: 'sub', text: S.svc && S.svc.time ? `This service starts at ${fmtClock(S.svc.time)}${S.svc.date ? ' on ' + S.svc.date : ''}. Change it with Edit on the Services list.` : 'No start time is set for this service yet. Set one with Edit on the Services list.' });
  const sync = () => { rowSvc.style.display = mode.value === 'service' ? '' : 'none'; rowTime.style.display = mode.value === 'time' ? '' : 'none'; rowDur.style.display = mode.value === 'duration' ? '' : 'none'; days.forEach((b) => { b.style.display = weekly.checked ? '' : 'none'; }); date.parentElement.style.display = weekly.checked ? 'none' : ''; };
  mode.onchange = weekly.onchange = sync;
  const body = h('div', { class: 'scrip' }, h('div', { class: 'sub', text: g.type === 'countdown' ? 'Shown large in the middle of every output.' : 'Shown in the top-right corner of every output while this item is live.' }), h('label', { class: 'f' }, 'Type', mode), rowSvc, rowTime, rowDur, h('label', { class: 'f' }, 'Label (optional)', label), h('label', { class: 'f' }, 'At zero', zero));
  // how it looks
  const big = g.type === 'countdown';
  const lk = { pos: '', size: 100, color: '', font: '', weight: '', panel: 'on', ...(c.look || {}) };
  const POS = big ? [['top', 'Top'], ['mid', 'Middle'], ['bot', 'Bottom']] : [['tr', 'Top right'], ['tl', 'Top left'], ['tc', 'Top middle'], ['br', 'Bottom right'], ['bl', 'Bottom left'], ['bc', 'Bottom middle']];
  const posSel = h('select', {}, h('option', { value: '', text: big ? 'Middle' : 'Top right', selected: !lk.pos }), ...POS.map(([v, l]) => h('option', { value: v, text: l, selected: lk.pos === v })));
  const sizeIn = h('input', { type: 'range', min: 50, max: 200, step: 5, value: lk.size });
  const sizeVal = h('span', { class: 'sub', text: lk.size + '%' });
  const fontSel = h('select', {}, h('option', { value: '', text: 'Same as the slide', selected: !lk.font }), ...Object.entries(FONTS).map(([k, v]) => h('option', { value: k, text: v.label, selected: lk.font === k })), ...S.fonts.map((f) => h('option', { value: 'gf:' + f.family, text: f.family, selected: lk.font === 'gf:' + f.family })));
  const weightSel = h('select', {}, [['', 'Default'], ['200', 'Thin'], ['300', 'Light'], ['400', 'Regular'], ['600', 'Bold'], ['800', 'Extra bold']].map(([v, l]) => h('option', { value: v, text: l, selected: String(lk.weight) === v })));
  const colorSame = h('input', { type: 'checkbox', checked: !lk.color }), colorIn = h('input', { type: 'color', value: lk.color || '#ffffff', style: 'width:64px' });
  const panelChk = h('input', { type: 'checkbox', checked: lk.panel !== 'off' });
  const prev = h('div', { class: 'cdprev' }, h('div', { class: 'cdp' }));
  const look = () => ({ pos: posSel.value, size: Number(sizeIn.value), color: colorSame.checked ? '' : colorIn.value, font: fontSel.value, weight: weightSel.value, panel: panelChk.checked ? 'on' : 'off' });
  const drawPrev = () => {
    const l = look(), el = prev.firstChild; sizeVal.textContent = l.size + '%'; colorIn.style.display = colorSame.checked ? 'none' : '';
    el.className = 'cdp ' + (big ? 'center' : 'corner') + (l.panel === 'off' ? ' nopanel' : '');
    el.replaceChildren(...(label.value.trim() ? [h('span', { class: 'lab', text: label.value.trim() })] : []), h('span', { class: 'dig', text: '9:41' }));
    const base = big ? 26 : 5.4; el.style.fontSize = (base * l.size / 100) + 'cqh';
    el.style.fontFamily = l.font ? fontCss(l.font) : ''; el.style.color = l.color || '#fff'; el.querySelector('.dig').style.fontWeight = l.weight || '';
    for (const k of ['top', 'bottom', 'left', 'right', 'transform']) el.style[k] = '';
    const p = l.pos || (big ? 'mid' : 'tr');
    if (big) { el.style.left = '0'; el.style.right = '0'; if (p === 'top') { el.style.top = '8%'; } else if (p === 'bot') { el.style.bottom = '8%'; } else { el.style.top = '50%'; el.style.transform = 'translateY(-50%)'; } }
    else { if (p[0] === 't') el.style.top = '3.2%'; else el.style.bottom = '3.2%'; if (p[1] === 'l') el.style.left = '2.6%'; else if (p[1] === 'r') el.style.right = '2.6%'; else { el.style.left = '50%'; el.style.transform = 'translateX(-50%)'; } }
  };
  for (const e of [posSel, sizeIn, fontSel, weightSel, colorSame, colorIn, panelChk, label]) { e.addEventListener('input', drawPrev); e.addEventListener('change', drawPrev); }
  body.append(...[h('hr'), h('b', { text: 'How it looks' }), prev,
    h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Position', posSel), h('label', { class: 'f' }, h('span', { class: 'row' }, 'Size ', sizeVal), sizeIn)),
    h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Font', fontSel), h('label', { class: 'f' }, 'Weight', weightSel)),
    h('div', { class: 'row', style: 'gap:12px;align-items:center' }, h('label', { class: 'chk' }, colorSame, ' Colour: same as the slide'), colorIn),
    big ? null : h('label', { class: 'chk' }, panelChk, ' Dark panel behind the numbers'),
    h('button', { type: 'button', class: 'btn small', text: 'Reset the look', onclick: () => { posSel.value = ''; sizeIn.value = 100; fontSel.value = ''; weightSel.value = ''; colorSame.checked = true; panelChk.checked = true; drawPrev(); } })].filter(Boolean));
  drawPrev();
  sync();
  const r = await modal('Countdown — ' + (g.title || ''), body, [{ label: 'Cancel', value: null }, ...(g.countdown && g.type !== 'countdown' ? [{ label: 'Remove', cls: 'danger', value: 'rm' }] : []), { label: 'Save', cls: 'primary', action: () => { if (mode.value === 'time' && !weekly.checked && !date.value) { toast('Pick a date, or turn on weekly.'); return false; } return true; } }]);
  if (!r) return;
  if (r === 'rm') delete g.countdown; else g.countdown = { mode: mode.value, time: time.value || '10:00', weekly: weekly.checked, days: c.days, date: date.value, minutes: Number(mins.value) || 0, seconds: Number(secs.value) || 0, label: label.value.trim(), zero: zero.value, look: look() };
  touch(); renderCenter();
  if (S.live.groupId === g.id) { startAutomation(null, g.id); publish(); }
}

// ---- undo / redo of edits ----
const snapNow = () => JSON.stringify({ title: S.svc.title, date: S.svc.date, theme: S.svc.theme || '', groups: S.svc.groups });
function recordUndo() {
  if (!S.svc || S.restoring) return;
  const cur = snapNow();
  if (S.snap && S.snap !== cur) {
    if (Date.now() - S.snapAt > 1200) { S.undo.push(S.snap); if (S.undo.length > 60) S.undo.shift(); S.snapAt = Date.now(); }
    S.redo = [];
  }
  S.snap = cur;
}
const undoToast = (msg) => toast(msg, { label: 'Undo', run: () => undoEdit(1) });
function undoEdit(dir) {
  if (!S.svc) return;
  const from = dir > 0 ? S.undo : S.redo, to = dir > 0 ? S.redo : S.undo;
  const prev = from.pop(); if (!prev) return toast(dir > 0 ? 'Nothing to undo' : 'Nothing to redo');
  to.push(snapNow());
  const d = JSON.parse(prev); S.restoring = true;
  Object.assign(S.svc, { title: d.title, date: d.date, theme: d.theme, groups: d.groups });
  touch(); S.restoring = false; S.snap = prev; S.snapAt = 0; S.snap = snapNow();
  if (!groupById(S.itemId)) S.itemId = S.svc.groups[0] ? S.svc.groups[0].id : null;
  renderSide(); renderCenter(); refreshLive(); toast(dir > 0 ? 'Undone' : 'Redone');
}

// ---- search anywhere ----
function openSearch() {
  if (document.getElementById('searchdlg')) return;
  const input = h('input', { type: 'search', placeholder: 'Search slides, items, songs, or type a scripture (John 3:16)…', autocomplete: 'off' });
  const list = h('div', { class: 'sres' });
  const dlg = h('dialog', { id: 'searchdlg', class: 'searchdlg' }, input, list, h('div', { class: 'sub shint', text: '↑↓ choose · Enter open · Esc close' }));
  let results = [], sel = 0, seq = 0, scr = null;
  const close = () => { dlg.close(); dlg.remove(); };
  const draw = () => {
    list.replaceChildren(...results.map((r, i) => h('div', { class: 'sr' + (i === sel ? ' sel' : ''), onclick: () => { close(); r.run(); }, onmousemove: () => { sel = i; list.querySelectorAll('.sr').forEach((el, j) => el.classList.toggle('sel', j === i)); } },
      h('span', { class: 'st', text: r.tag }), h('span', { class: 'sl', text: r.label }), h('span', { class: 'sub', text: r.sub || '' }))));
    if (!results.length) list.replaceChildren(h('div', { class: 'empty', text: input.value.trim() ? 'No matches.' : 'Start typing.' }));
  };
  const addPassage = (d) => {
    let g = curGroup(); if (!g || g.type === 'song') { g = { id: uid(), type: 'sermon', title: 'Scripture', notes: '', slides: [] }; S.svc.groups.push(g); }
    const full = formatRef(d.book.name, d.verses, d.ends) + ' (' + d.translation + ')';
    const parts = splitPassage(d.verses, { maxChars: 220, numbers: localStorage.getItem('wp_pref_vnums') !== '0' });
    const first = []; for (const p of parts) { const sl = { id: uid(), kind: 'scripture', label: '', text: p.text, ref: full }; g.slides.push(sl); first.push(sl); }
    touch(); S.itemId = g.id; S.view = 'item'; renderMain(); toast('Added ' + full);
  };
  const run = async () => {
    const q = input.value.trim().toLowerCase(); const my = ++seq; results = []; sel = 0;
    if (q && S.svc) {
      for (const g of S.svc.groups) for (const s of g.slides) {
        if (results.length >= 8) break;
        const hay = ((s.text || '') + ' ' + (s.label || '') + ' ' + (s.ref || '')).toLowerCase();
        if (hay.includes(q)) results.push({ tag: 'Slide', label: (s.text || s.label || (s.media && s.media.name) || '').replace(/\s+/g, ' ').slice(0, 70), sub: g.title || GROUP_TYPES[g.type].label, run: () => { goLive(g.id, s.id); if (S.view === 'item') { S.itemId = g.id; renderSide(); renderCenter(); } } });
      }
      for (const g of S.svc.groups) if ((g.title || '').toLowerCase().includes(q)) results.push({ tag: 'Item', label: g.title, sub: GROUP_TYPES[g.type].label, run: () => { S.itemId = g.id; S.view = 'item'; renderMain(); } });
    }
    if (q) for (const sg of S.songs.filter((x) => x.title.toLowerCase().includes(q) || x.lyrics.toLowerCase().includes(q)).slice(0, 6)) results.push({ tag: 'Song', label: sg.title, sub: S.svc ? 'Add to service' : 'Open', run: () => (S.svc ? addSongToService(sg) : songDialog(sg)) });
    const media = q ? S.media.filter((m) => m.name.toLowerCase().includes(q)).slice(0, 3) : [];
    for (const m of media) results.push({ tag: 'Media', label: mBase(m), sub: m.type, run: () => { S.view = 'media'; renderMain(); } });
    draw();
    if (/[a-z]/i.test(q) && /\d/.test(q) && q.length > 2 && S.translations.length) { // looks like a reference
      try {
        const d = await api(`/bible/passage?t=${encodeURIComponent(S.bibleAbbr)}&ref=${encodeURIComponent(q)}`);
        if (my !== seq) return;
        const g = curGroup(); const where = g && g.type !== 'song' ? g.title || GROUP_TYPES[g.type].label : 'a new Scripture item';
        results.unshift({ tag: 'Scripture', label: formatRef(d.book.name, d.verses, d.ends) + ' (' + d.translation + ')', sub: 'Add to ' + where, run: () => (S.svc ? addPassage(d) : toast('Open a service first')) });
        draw();
      } catch { /* not a reference */ }
    }
  };
  let t = 0; input.oninput = () => { clearTimeout(t); t = setTimeout(run, 120); };
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(results.length - 1, sel + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); const r = results[sel]; if (r) { close(); r.run(); } }
  });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal(); input.focus(); draw();
}


// ================= Phase 6: reliability =================
const itemName = (g) => g.title || GROUP_TYPES[g.type].label;
const dlFile = (name, data, type = 'application/json') => { const a = h('a', { href: URL.createObjectURL(new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 1)], { type })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
const slug = (t) => (t || 'service').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'service';

// ---- conflict review (changes that clash with a teammate's) ----
function describeGroup(g) { return g ? `${g.slides.length} slide${g.slides.length === 1 ? '' : 's'}${g.slides[0] && g.slides[0].text ? ' · “' + g.slides[0].text.replace(/\s+/g, ' ').slice(0, 40) + '”' : ''}` : 'deleted'; }
async function reviewConflict() {
  const C = S.conflict; if (!C || !C.conflicts) return;
  const choice = Object.fromEntries(C.conflicts.map((c) => [c.id, 'mine']));
  const rows = C.conflicts.map((c) => {
    const name = 'c' + c.id;
    const mk = (v, label, g) => h('label', { class: 'copt' }, h('input', { type: 'radio', name, checked: choice[c.id] === v, onchange: () => { choice[c.id] = v; } }), h('span', {}, h('b', { text: label }), h('div', { class: 'sub', text: describeGroup(g) })));
    return h('div', { class: 'crow' }, h('div', { class: 'ctitle', text: c.title || 'Item' }), h('div', { class: 'cgrid' }, mk('mine', 'Keep mine', c.mine), mk('theirs', 'Keep ' + (C.by || 'their') + (C.by ? '’s' : '') + ' version', c.theirs)));
  });
  const r = await modal('Both of you changed these items', h('div', { class: 'scrip' }, h('div', { class: 'sub', text: 'Everything else was combined automatically. Choose which version to keep for each item below.' }), ...rows), [{ label: 'Decide later', value: null }, { label: 'Apply', cls: 'primary', value: true }]);
  if (!r) return;
  let groups = C.merged.groups.map((g) => g);
  const local = S.svc.groups;
  for (const c of C.conflicts) {
    if (choice[c.id] !== 'mine') continue;
    const i = groups.findIndex((g) => g.id === c.id);
    if (!c.mine) { if (i >= 0) groups.splice(i, 1); }
    else if (i >= 0) groups[i] = c.mine;
    else { const li = local.findIndex((g) => g.id === c.id); let at = 0; for (let j = li - 1; j >= 0; j--) { const k = groups.findIndex((g) => g.id === local[j].id); if (k >= 0) { at = k + 1; break; } } groups.splice(at, 0, c.mine); }
  }
  Object.assign(S.svc, { groups, title: C.merged.title, date: C.merged.date, theme: C.merged.theme, version: C.current.version });
  S.conflict = null; S.saveState = 'unsaved';
  if (!groupById(S.itemId)) S.itemId = groups[0] ? groups[0].id : null;
  touch(); renderMain(); toast('Changes combined');
}

// ---- pre-service checklist ----
const MANUAL = ['Projector / screens are on and showing the output', 'Sound check done (music and video levels)', 'Stream software (OBS / vMix) has the overlay link loaded', 'A second computer has the backup output link open'];
async function runChecks() {
  const out = []; const add = (status, title, detail, fix) => out.push({ status, title, detail, fix });
  const svc = S.svc;
  if (!svc) return [{ status: 'warn', title: 'No service open', detail: 'Open a service from the Services page first.' }];
  // songs that no longer match the library
  const stale = svc.groups.filter((g) => g.type === 'song' && g.songId && S.songs.some((x) => x.id === g.songId && slidesSig(songSlides(x)) !== slidesSig(g.slides)));
  if (stale.length) add('warn', `${stale.length} song${stale.length > 1 ? 's differ' : ' differs'} from the library`, stale.map(itemName).join(', ') + ' — edited here, or the library changed since it was added.', { label: 'Use library', run: async () => {
    if (!(await confirmBox('Replace these songs’ slides with the library versions? Edits made here to their slides will be lost.', 'Replace'))) return;
    for (const g of stale) { const song = S.songs.find((x) => x.id === g.songId); g.slides = songSlides(song); g.title = song.title; g.built = slidesSig(g.slides); }
    touch(); renderSide(); renderCenter(); refreshLive(); toast('Songs updated from the library'); } });
  // saving & connection
  if (S.conflict) add('fail', 'Unresolved conflict', 'Your changes clash with a teammate’s. Review them before the service.', { label: 'Review', run: () => { S.view = 'home'; renderMain(); reviewConflict(); } });
  else if (S.saveState === 'saved') add('ok', 'All changes saved', 'This service is saved on the server and on this device.');
  else add('warn', 'Changes not yet synced', S.online ? 'Saving now…' : 'Saved on this device. They will sync automatically when you are back online.');
  add(S.online ? (S.wsOpen ? 'ok' : 'warn') : 'warn', S.online ? 'Connected to the server' : 'Working offline', S.online ? (S.wsOpen ? 'Live sync is on, so other screens and operators follow you.' : 'Live sync is reconnecting. Outputs on this computer still follow you.') : 'Everything still works on this computer, including the output windows opened here.');
  // outputs
  try {
    const st = await api('/outputs/status'); const outs = await api('/outputs');
    for (const o of outs) { const n = (st.outputs.find((x) => x.id === o.id) || {}).connected || 0; const backup = o.config.mirrorOf;
      if (n) add('ok', `${o.name} is connected`, `${n} screen${n > 1 ? 's' : ''} showing this output.`);
      else add('info', `${o.name} isn’t open yet`, backup ? 'This is a backup output — have it open on the second computer.' : 'Open its link on the screen that should show it. Outputs opened on this computer count only when this page is online.', { label: 'Open here', run: () => window.open(`${location.origin}/output/${o.token}`, 'wp-output-' + o.id, 'popup,width=1280,height=720') }); }
    if (!outs.some((o) => o.config.mirrorOf)) add('info', 'No backup output set up', 'Add a display that is “a backup of” the main screen, and keep it open on another computer in case the first fails.', { label: 'Outputs…', run: showOutputs });
  } catch { add('warn', 'Couldn’t check outputs', 'You appear to be offline.'); }
  // offline readiness
  const sw = 'serviceWorker' in navigator && navigator.serviceWorker.controller;
  let shell = false; try { shell = !!(await caches.match('/app.js')) && !!(await caches.match('/output.js')); } catch { /* */ }
  add(sw && shell ? 'ok' : 'fail', sw && shell ? 'App is saved for offline use' : 'App is not saved for offline use yet', sw && shell ? 'This browser can reopen the app and output pages without internet.' : 'Reload the page once while online so the browser can store the app.');
  let persisted = true; try { persisted = !navigator.storage || !navigator.storage.persisted || await navigator.storage.persisted(); } catch { /* */ }
  if (!persisted) add('warn', 'Browser may clear stored data', 'Ask the browser to keep the offline copy permanently.', { label: 'Keep data', run: async () => { try { const ok = await navigator.storage.persist(); toast(ok ? 'Browser will keep the data' : 'The browser declined — keep this site bookmarked/installed'); } catch { /* */ } } });
  // media
  const used = new Map(); const note = (f, where) => { if (!used.has(f)) used.set(f, where); };
  for (const g of svc.groups) { if (g.music) note(g.music.file, itemName(g) + ' (music)'); for (const s of g.slides) { if (s.media) note(s.media.file, itemName(g)); if (s.music) note(s.music.file, itemName(g) + ' (music on a slide)'); } const th = resolveTheme(g); if (th && th.type === 'image' && th.image) note(th.image, itemName(g) + ' (background)'); if (th && th.type === 'video' && th.video) note(th.video, itemName(g) + ' (background)'); }
  if (used.size) {
    const missingLib = [], notCached = [];
    const c = 'caches' in window ? await caches.open('wp-media') : null;
    for (const [f, where] of used) {
      if (S.online) { try { const r = await fetch(mediaUrl(f), { method: 'HEAD' }); if (!r.ok) { missingLib.push(where); continue; } } catch { /* */ } }
      if (!c || !(await c.match(mediaKey(f)))) notCached.push(where);
    }
    if (missingLib.length) add('fail', `${missingLib.length} media file${missingLib.length > 1 ? 's' : ''} missing`, 'Deleted from the library but still used in: ' + [...new Set(missingLib)].join(', '));
    if (notCached.length) add('warn', `${notCached.length} media file${notCached.length > 1 ? 's' : ''} not saved on this device`, 'They would not play if the internet drops.', { label: 'Save now', run: async () => { await prepareService(); } });
    else if (!missingLib.length) add('ok', `${used.size} media file${used.size > 1 ? 's' : ''} saved for offline`, 'Pictures, videos and music will play without internet.');
  }
  // fonts
  const fam = new Set(); for (const g of svc.groups) { for (const th of [resolveTheme(g), ...g.slides.map((x) => resolveTheme(g, x))]) if (th && th.font && th.font.startsWith('gf:')) fam.add(th.font.slice(3)); }
  const lost = [...fam].filter((f) => !S.fonts.some((x) => x.family === f));
  if (lost.length) add('fail', 'Font not installed', lost.join(', ') + ' — re-import it in Themes, or pick another font.');
  else if (fam.size) add('ok', 'Fonts available', [...fam].join(', '));
  // content
  const empty = svc.groups.filter((g) => !g.slides.length || g.slides.every((s) => !(s.text || '').trim() && !s.media && g.type !== 'countdown'));
  if (empty.length) add('warn', 'Empty items', empty.map(itemName).join(', '), { label: 'Open', run: () => { S.itemId = empty[0].id; S.view = 'item'; renderMain(); } });
  const welcome = svc.groups.some((g) => g.type === 'welcome');
  const cds = svc.groups.filter((g) => g.countdown);
  for (const g of cds) {
    if (g.countdown.mode !== 'duration' && countdownTarget(g.countdown, Date.now(), S.svc) == null) add('warn', `Countdown in “${itemName(g)}” has no future date`, S.svc && !S.svc.time && g.countdown.mode === 'service' ? 'This service has no start time yet. Set one with Edit on the Services list.' : 'The time has passed. Choose a new date or make it weekly.', { label: 'Edit', run: () => { S.itemId = g.id; S.view = 'item'; renderMain(); countdownDialog(g); } });
  }
  if (cds.length && !out.some((x) => x.status === 'warn' && x.title.startsWith('Countdown'))) add('ok', 'Countdown looks good', cds.map((g) => itemName(g) + ': next ' + (countdownTarget(g.countdown) ? new Date(countdownTarget(g.countdown)).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'duration')).join(' · '));
  return out;
}
async function showChecklist() {
  const body = h('div', { class: 'check' }); const key = 'checks_' + (S.svc ? S.svc.id : 0);
  const draw = (results) => {
    const bad = results.filter((r) => r.status === 'fail').length, warn = results.filter((r) => r.status === 'warn').length;
    const manual = cache.get(key) || {};
    body.replaceChildren(
      h('div', { class: 'csum ' + (bad ? 'bad' : warn ? 'warn' : 'ok'), text: bad ? `${bad} problem${bad > 1 ? 's' : ''} to fix` : warn ? `${warn} thing${warn > 1 ? 's' : ''} to look at` : 'Everything checks out' }),
      ...results.map((r) => h('div', { class: 'crow2 ' + r.status }, h('span', { class: 'cdot' }), h('div', { class: 'ctext' }, h('b', { text: r.title }), h('div', { class: 'sub', text: r.detail })), r.fix && h('button', { class: 'btn small', text: r.fix.label, onclick: async () => { await r.fix.run(); if (r.fix.label !== 'Open here' && r.fix.label !== 'Outputs…') start(); } }))),
      h('div', { class: 'ctitle2', text: 'Before you start' }),
      ...MANUAL.map((t, i) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!manual[i], onchange: (e) => { const m = cache.get(key) || {}; m[i] = e.target.checked; cache.set(key, m); } }), ' ' + t)),
      h('div', { class: 'ctitle2', text: 'Backups' }),
      h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px' },
        h('button', { class: 'btn small', text: 'Download this service', onclick: () => S.svc && dlFile(`service-${slug(S.svc.title)}.json`, { app: 'worship-presenter', kind: 'service', title: S.svc.title, date: S.svc.date, theme: S.svc.theme || '', groups: S.svc.groups }) }),
        h('button', { class: 'btn small', text: 'Import a service file…', onclick: importServiceFile }),
        S.user.isAdmin && h('button', { class: 'btn small', text: 'Download everything', onclick: async () => { try { const d = await api('/backup'); dlFile('presenter-backup-' + new Date().toISOString().slice(0, 10) + '.json', d); } catch (e) { toast(e.message); } } })),
      h('div', { class: 'sub', text: 'Backups contain your songs, services and themes. Pictures, video and music files are stored separately in the media library.' }));
  };
  const start = async () => { body.replaceChildren(h('div', { class: 'empty', text: 'Checking…' })); draw(await runChecks()); };
  start();
  await modal('Pre-service checklist', body, [{ label: 'Re-check', action: async () => { await start(); return false; } }, { label: 'Done', cls: 'primary', value: null }]);
}
async function importServiceFile() {
  const inp = h('input', { type: 'file', accept: '.json,application/json' }); inp.onchange = async () => {
    try {
      const d = JSON.parse(await inp.files[0].text()); if (!d || !Array.isArray(d.groups)) throw new Error('bad');
      const r = await api('/services', { method: 'POST', body: { title: (d.title || 'Imported service') + ' (imported)', date: d.date || '', theme: d.theme || '', groups: d.groups } });
      S.services = await api('/services'); cache.set('services', S.services); toast('Imported “' + r.title + '”'); await openService(r.id); S.view = 'home'; renderMain();
    } catch { toast('That file isn’t a service backup.'); }
  }; inp.click();
}

// ================= Phone remote =================
// A phone opens a private link; its taps arrive here (as the most recently used operator screen) and run as if clicked.
let outlineT = 0;
function scheduleOutline() { clearTimeout(outlineT); outlineT = setTimeout(sendOutline, 250); }
function sendOutline() {
  if (!S.ws || S.ws.readyState !== 1) return;
  const cur = currentRef(); const g = cur && cur.group;
  const short = S.svc && S.svc.groups.reduce((n, x) => n + x.slides.length, 0) > 400 ? 40 : 90;
  const o = S.svc ? {
    service: S.svc.title,
    groups: S.svc.groups.map((x) => ({ id: x.id, title: x.title || GROUP_TYPES[x.type].label, type: x.type, color: GROUP_TYPES[x.type].color,
      slides: x.slides.map((sl) => ({ id: sl.id, label: sl.label || '', text: (sl.text || '').replace(/\s+/g, ' ').slice(0, short), media: sl.media ? sl.media.type : null, color: x.type === 'song' ? kindColor(sl.kind) : null })) })),
    live: { groupId: S.live.groupId, slideId: S.live.slideId, mode: S.live.mode }, frozen: S.frozen, alert: S.alert || '',
    music: { on: !!S.music, name: (S.music && S.music.name) || (g && g.music && g.music.name) || '', has: !!(g && g.music) || !!S.music }, mix: S.mix,
    video: !!(cur && cur.slide.media && cur.slide.media.type === 'video' && S.live.mode === 'slide'), videoPaused: S.videoPaused,
    countdown: S.cd ? fmtCountdown(S.cd.target - Date.now()) : '',
  } : { service: '', groups: [], live: {}, frozen: false, music: {}, mix: S.mix };
  S.ws.send(JSON.stringify({ type: 'outline', outline: o }));
}
setInterval(() => { if (S.cd) sendOutline(); }, 5000);
window.addEventListener('focus', scheduleOutline);
function runRemote(m) {
  if (!S.svc && m.action !== 'music') return;
  switch (m.action) {
    case 'next': step(1); break; case 'prev': step(-1); break;
    case 'clear': toggleMode('clear'); break; case 'blank': toggleMode('blank'); break; case 'logo': toggleMode('logo'); break;
    case 'freeze': toggleFreeze(); break; case 'back': undoLive(); break;
    case 'welcome': goWelcome(); break; case 'music': toggleMusic(); break;
    case 'play': S.videoPaused = false; sendCmd('play'); updateAudioUi(); break;
    case 'pause': S.videoPaused = true; sendCmd('pause'); updateAudioUi(); break;
    case 'restart': S.videoPaused = false; sendCmd('restart'); updateAudioUi(); break;
    case 'goto': { const g = groupById(m.groupId); if (g && g.slides.some((x) => x.id === m.slideId)) { S.live.mode = 'slide'; goLive(g.id, m.slideId); if (S.view === 'item') { S.itemId = g.id; renderSide(); renderCenter(); refreshLive(); } } break; }
    case 'alert': { const i = document.getElementById('msgIn'); if (i) i.value = m.text || ''; setAlert(m.text || ''); break; }
    case 'mixMusic': setMix('music', m.value * 100); break;
    case 'mixVideo': setMix('video', m.value * 100); break;
  }
  scheduleOutline();
}
async function showRemote() {
  let info; try { info = await api('/remote'); } catch (e) { return toast(e.offline ? 'The remote needs a connection.' : e.message); }
  const wrap = h('div', { class: 'remote' });
  const count = () => (info.connected ? `${info.connected} phone${info.connected > 1 ? 's' : ''} connected` : 'No phone connected yet');
  const draw = () => {
    const url = `${location.origin}/remote/${info.token}`;
    const qr = h('div', { class: 'qr' }); qr.innerHTML = qrSvg(url, 200);
    wrap.replaceChildren(qr, h('div', { class: 'rtext' },
      h('b', { text: 'Scan with your phone’s camera' }), h('div', { class: 'sub', text: 'Opens a remote control with Next / Previous, Blank, Logo, Freeze, a slide list and music controls.' }),
      h('input', { type: 'text', readOnly: true, value: url, onfocus: (e) => e.target.select() }),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
        h('button', { class: 'btn small primary', text: 'Copy link', onclick: () => { navigator.clipboard && navigator.clipboard.writeText(url); toast('Link copied'); } }),
        h('button', { class: 'btn small', text: 'New link…', onclick: async () => { if (await confirmBox('Make a new private link? Phones using the old link are disconnected.', 'New link')) { info = await api('/remote/regenerate', { method: 'POST' }); draw(); } } })),
      h('div', { class: 'sub', id: 'rconn', text: count() }),
      h('div', { class: 'sub', text: 'Keep this app open on the computer — the phone drives this screen. Anyone with the link can control the slides, so keep it private. The phone needs an internet connection.' })));
  };
  draw();
  const poll = setInterval(async () => { try { info = { ...info, ...(await api('/remote')) }; const e = document.getElementById('rconn'); if (e) e.textContent = count(); } catch { /* offline */ } }, 3000);
  await modal('Phone remote', wrap, [{ label: 'Done', cls: 'primary', value: null }]); clearInterval(poll);
}

// ================= Import from Google Slides / PowerPoint =================
async function importSlidesDialog(target) {
  if (!S.svc) return toast('Open or create a service first.');
  const file = h('input', { type: 'file', accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  const link = h('input', { type: 'text', placeholder: 'https://docs.google.com/presentation/d/…', autocomplete: 'off' });
  const msg = h('div', { class: 'sub' }); const list = h('div', { class: 'implist' }); const opts = h('div', { class: 'scrip' });
  let deck = null, deckName = 'Imported slides'; const urls = [];
  const kind = h('select', {}, [['announcements', 'Announcements'], ['sermon', 'Sermon'], ['looping', 'Slideshow']].map(([v, l]) => h('option', { value: v, text: l })));
  const title = h('input', { type: 'text', value: deckName }); const pics = h('input', { type: 'checkbox', checked: true });
  const read = async (getBuf, name) => {
    msg.className = 'sub'; msg.textContent = 'Reading…'; list.replaceChildren(); opts.replaceChildren(); deck = null;
    try {
      deck = await parsePptx(await getBuf()); deckName = name; title.value = name;
      if (!deck.slides.length) throw new Error('No slides were found in that file.');
      urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
      deck.slides.forEach((s) => { s.use = !!(s.body || s.images.length); });
      list.replaceChildren(...deck.slides.map((s) => {
        const th = h('div', { class: 'ithumb' }); if (s.images[0]) s.images[0].bytes().then((b) => { const u = URL.createObjectURL(new Blob([b])); urls.push(u); th.style.backgroundImage = `url(${u})`; });
        return h('label', { class: 'improw' }, h('input', { type: 'checkbox', checked: s.use, onchange: (e) => { s.use = e.target.checked; } }), th,
          h('div', { class: 'imptxt' }, h('b', { text: `${s.n}. ${s.title || (s.body ? s.body.split('\n')[0].slice(0, 50) : s.images.length ? 'Picture' : 'Empty slide')}` }),
            h('div', { class: 'sub', text: [s.body ? s.body.replace(/\s+/g, ' ').slice(0, 90) : '', s.images.length ? `${s.images.length} picture${s.images.length > 1 ? 's' : ''}` : '', s.skipped ? `${s.skipped} unsupported picture${s.skipped > 1 ? 's' : ''} skipped` : ''].filter(Boolean).join(' · ') || 'Nothing to import' })));
      }));
      opts.replaceChildren(...[!target && h('div', { class: 'row2' }, h('label', { class: 'f' }, 'Add as a new item', kind), h('label', { class: 'f' }, 'Item name', title)), h('label', { class: 'chk' }, pics, ' Import pictures as full-screen picture slides')].filter(Boolean));
      msg.textContent = `${deck.slides.length} slide${deck.slides.length > 1 ? 's' : ''} found. Untick any you don’t want.`;
    } catch (e) { msg.className = 'bad'; msg.textContent = e.message || 'Couldn’t read that file.'; deck = null; }
  };
  file.onchange = () => { const f = file.files[0]; if (f) read(async () => f.arrayBuffer(), f.name.replace(/\.pptx$/i, '')); };
  const fromLink = h('button', { class: 'btn small', text: 'Get from Google', onclick: () => {
    const u = link.value.trim(); if (!u) return;
    read(async () => {
      if (backend) return backend.googleSlides(u);
      const res = await fetch('/api/import/google-slides', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: u }), credentials: 'same-origin' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Couldn’t get that deck.'); return res.arrayBuffer();
    }, 'Google Slides import');
  } });
  const body = h('div', { class: 'scrip' }, h('div', { class: 'sub', text: 'In Google Slides: File → Download → Microsoft PowerPoint (.pptx), then choose the file below. Or share the deck as “Anyone with the link” (Viewer) and paste its link.' }),
    h('label', { class: 'f' }, 'PowerPoint / Google Slides file (.pptx)', file), h('label', { class: 'f' }, 'Or a Google Slides link', h('div', { class: 'row' }, link, fromLink)), msg, list, opts);
  const r = await modal('Import slides', body, [{ label: 'Cancel', value: null }, { label: 'Import', cls: 'primary', action: async () => {
    if (!deck) { toast('Choose a file or paste a link first.'); return false; }
    const chosen = deck.slides.filter((s) => s.use); if (!chosen.length) { toast('Nothing selected.'); return false; }
    const uploaded = new Map(); let failed = 0; const slides = [];
    for (const [i, s] of chosen.entries()) {
      msg.className = 'sub'; msg.textContent = `Importing slide ${i + 1} of ${chosen.length}…`;
      if (s.body) slides.push({ id: uid(), kind: '', label: (s.title || '').slice(0, 60), text: s.body.slice(0, 3900), ref: '' });
      if (pics.checked) for (const im of s.images) {
        let m = uploaded.get(im.path);
        if (!m) { try { const f = new File([await im.bytes()], `${deckName} – slide ${s.n}.${im.ext}`.slice(0, 120)); m = await uploadFile(f, () => {}); if (!S.media.some((x) => x.id === m.id)) S.media.unshift(m); uploaded.set(im.path, m); } catch { failed++; continue; } }
        slides.push({ id: uid(), kind: 'media', label: '', text: '', ref: '', media: { file: m.file, type: 'image', name: mBase(m), fit: 'contain', loop: false, mute: false } });
      }
    }
    cache.set('media', S.media);
    if (!slides.length) { msg.className = 'bad'; msg.textContent = 'Nothing could be imported from the selected slides.'; return false; }
    if (target) { target.slides.push(...slides); S.itemId = target.id; }
    else { const g = { id: uid(), type: kind.value, title: title.value.trim() || 'Imported slides', notes: '', slides }; if (g.type === 'looping') g.loop = { on: true, seconds: 8 }; S.svc.groups.push(g); S.itemId = g.id; }
    S.view = 'item'; touch(); renderMain();
    toast(`Imported ${slides.length} slide${slides.length > 1 ? 's' : ''}${failed ? ` (${failed} picture${failed > 1 ? 's' : ''} couldn’t be uploaded)` : ''}`);
    return true;
  } }]);
  urls.forEach((u) => URL.revokeObjectURL(u));
  return r;
}

async function saveTemplate() {
  if (!S.svc) return;
  const name = await promptText('Save as template', 'Template name (e.g. Sunday morning)', S.svc.title.replace(/\s*\d{4}-\d{2}-\d{2}$/, ''));
  if (!name) return;
  if (S.dirty) await retrySave();
  try { const r = await api('/templates', { method: 'POST', body: { name, fromService: S.svc.id } }); toast(r.replaced ? `Template “${name}” updated` : `Saved template “${name}”. Choose it when you create a new service.`); }
  catch (e) { toast(e.offline ? 'Saving a template needs a connection.' : e.message); }
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
boot();
