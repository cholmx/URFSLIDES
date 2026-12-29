import { ready, fontCss, fitSlide, applyTheme, backdrop, themeCss, THEME_BASE, fmtCountdown, mediaUrl, applyFontCss } from '/lib.mjs';

const CFG = window.WP_SUPABASE || null;
const backend = CFG && CFG.url ? (await import('/backend.mjs')).createBackend(CFG) : null; // null = the Node server
const token = location.pathname.split('/').filter(Boolean).pop();
const layers = [document.getElementById('a'), document.getElementById('b')];
const bgs = [document.getElementById('ba'), document.getElementById('bb')]; let bgFront = -1, bgKey = '', bgTicket = 0; // the background lives under the text layers, so it only changes when it really is different
const hint = document.getElementById('hint');
let front = 0, last = null, ticket = 0;
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('wp-live') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- imported Google fonts ----------
const known = new Set(); let lastSync = 0;
async function syncFonts() {
  if (Date.now() - lastSync < 10000) return; lastSync = Date.now();
  try {
    if (backend) { // fonts live in Supabase; keep the last stylesheet so a reload with no internet still has them
      const css = await backend.fontsCss(); localStorage.setItem('wp_fontcss', css); applyFontCss(css);
      known.clear(); for (const m of css.matchAll(/font-family:"([^"]+)"/g)) known.add(m[1]);
      return;
    }
    const css = await (await fetch('/fonts.css', { cache: 'no-cache' })).text();
    known.clear(); for (const m of css.matchAll(/font-family:"([^"]+)"/g)) known.add(m[1]);
    const l = document.getElementById('fontcss');
    await new Promise((r) => { l.onload = l.onerror = r; l.href = '/fonts.css?v=' + Date.now(); });
  } catch { /* offline: the cached stylesheet is already linked */ }
}
async function ensureFont(font) {
  if (!font || !font.startsWith('gf:')) return;
  const fam = font.slice(3);
  if (!known.has(fam)) await syncFonts();
  try { await Promise.race([document.fonts.load(`600 40px "${fam}"`), sleep(2000)]); } catch { /* ignore */ }
}
syncFonts();

// ---------- this output's settings (kind, ratio, transparency, text position) ----------
const FADE = 350; // one quick fade between slides, on every screen
const DEF = { fade: 350, kind: 'main', ratio: '16:9', transparent: false, pos: 'bottom', band: 34, inset: 6, width: 88, audio: true, bg: '#000000', bgOpacity: 0, bgPad: 2 };
let cfg = { ...DEF };
try { cfg = { ...DEF, ...JSON.parse(localStorage.getItem('wp_out_cfg_' + token) || '{}') }; } catch { /* ignore */ }
const frame = document.getElementById('frame'), mon = document.getElementById('mon');
function sizeFrame() {
  const [a, b] = cfg.ratio.split(':').map(Number), r = a / b, W = innerWidth, H = innerHeight;
  const w = Math.min(W, H * r), h = w / r;
  Object.assign(frame.style, { width: w + 'px', height: h + 'px', left: (W - w) / 2 + 'px', top: (H - h) / 2 + 'px' });
  Object.assign(mon.style, { left: frame.style.left, top: frame.style.top, width: frame.style.width, height: frame.style.height, right: 'auto', bottom: 'auto' });
}
function applyCfg() {
  document.body.classList.toggle('clear', !!cfg.transparent);
  document.documentElement.style.setProperty('--fade', FADE + 'ms');
  document.title = 'Output';
  sizeFrame();
  frame.style.display = cfg.kind === 'stage' ? 'none' : ''; mon.style.display = cfg.kind === 'stage' ? 'flex' : 'none';
  if (cfg.kind === 'stage' || !cfg.audio) applyMusic(null, 0.5);
}
async function loadCfg() {
  try { const d = backend ? await backend.outputConfig(token) : await (async () => { const r = await fetch('/api/output-config/' + encodeURIComponent(token), { cache: 'no-cache' }); if (!r.ok) throw 0; return r.json(); })(); cfg = { ...DEF, ...d.config }; localStorage.setItem('wp_out_cfg_' + token, JSON.stringify(cfg)); }
  catch { /* offline: keep the saved settings */ }
  applyCfg(); if (last) { const p = last; last = null; render(p); }
}
// Where the text sits on a stream/overflow output (top / middle / bottom band) so video shows through.
function placeBox(layer, box) {
  if (cfg.kind !== 'stream' || box.dataset.rect) { layer.style.alignItems = ''; return; }
  const H = frame.clientHeight;
  layer.style.alignItems = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[cfg.pos];
  Object.assign(box.style, { width: cfg.width + '%', height: cfg.band + '%', justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[cfg.pos],
    marginTop: cfg.pos === 'top' ? H * cfg.inset / 100 + 'px' : '0', marginBottom: cfg.pos === 'bottom' ? H * cfg.inset / 100 + 'px' : '0' });
}
/** On a stream output with a text bar: shrink the box to the words and paint the bar (colour + opacity) behind them. */
function hug(box) {
  const txt = box.querySelector('.txt'), ref = box.querySelector('.ref');
  if (cfg.kind !== 'stream' || !cfg.bgOpacity || box.dataset.rect) { box.style.background = ''; box.style.boxShadow = ''; box.style.borderRadius = ''; return; }
  const has = txt && txt.textContent.trim();
  if (!has) { box.style.background = 'none'; box.style.boxShadow = 'none'; return; }
  const H = frame.clientHeight, pad = H * cfg.bgPad / 100;
  const rgb = [1, 3, 5].map((i) => parseInt(cfg.bg.slice(i, i + 2), 16)).join(',');
  const col = `rgba(${rgb},${cfg.bgOpacity / 100})`;
  const refH = ref && ref.style.display !== 'none' && ref.textContent ? ref.offsetHeight + parseFloat(getComputedStyle(ref).marginTop || 0) : 0;
  box.style.height = Math.min(box.clientHeight, Math.ceil(txt.offsetHeight + refH)) + 'px';
  Object.assign(box.style, { background: col, boxShadow: `0 0 0 ${pad}px ${col}`, borderRadius: pad + 'px' });
}
const fitHug = (box, txt, shown) => { fitSlide(box, txt, shown, { min: 12, max: 400 }); hug(box); };
let cdTarget = null, cdInfo = null, cdTheme = null, cdHide = 0;
const cdEl = document.getElementById('cd');
function tickCd() {
  const left = cdTarget == null ? null : cdTarget - performance.now();
  const show = left != null && cdInfo;
  const text = show ? fmtCountdown(left) : '';
  if (cfg.kind === 'stage') { const l = document.getElementById('mcd'); if (l) l.textContent = show ? (cdInfo.label ? cdInfo.label + ' ' : '') + text : ''; cdEl.style.display = 'none'; return; }
  if (!show) { cdEl.classList.remove('vis'); if (!cdHide) cdHide = setTimeout(() => { cdHide = 0; if (!cdEl.classList.contains('vis')) cdEl.style.display = 'none'; }, 950); return; }
  clearTimeout(cdHide); cdHide = 0;
  const secs = Math.max(0, Math.ceil(left / 1000));
  cdEl.className = (cdInfo.style === 'center' ? 'center' : 'corner') + (secs <= 10 && secs > 0 ? ' hurry' : '') + (cdEl.classList.contains('vis') ? ' vis' : '');
  const c = themeCss(cdTheme || THEME_BASE); // follow the slide's theme: its font and text color
  cdEl.style.fontFamily = c.fontFamily; cdEl.style.color = c.color;
  const lk = cdInfo.look || {}; // the operator's own choices for how it looks
  if (lk.font) cdEl.style.fontFamily = fontCss(lk.font); if (lk.color) cdEl.style.color = lk.color;
  const center = cdInfo.style === 'center', pos = lk.pos || (center ? 'mid' : 'tr');
  cdEl.style.fontSize = ((center ? 26 : 5.4) * (lk.size || 100) / 100) + 'cqh';
  for (const k of ['top', 'bottom', 'left', 'right', 'transform']) cdEl.style[k] = '';
  if (center) { if (pos === 'top') cdEl.style.top = '8%'; else if (pos === 'bot') { cdEl.style.top = 'auto'; cdEl.style.bottom = '8%'; cdEl.style.transform = 'none'; } if (pos === 'top') cdEl.style.transform = 'none'; }
  else { if (pos[0] === 't') { cdEl.style.top = '3.2%'; } else { cdEl.style.top = 'auto'; cdEl.style.bottom = '3.2%'; } if (pos[1] === 'l') { cdEl.style.left = '2.6%'; cdEl.style.right = 'auto'; } else if (pos[1] === 'c') { cdEl.style.left = '50%'; cdEl.style.right = 'auto'; cdEl.style.transform = 'translateX(-50%)'; } }
  if (!center) { const off = lk.panel === 'off'; cdEl.style.background = off ? 'none' : ''; cdEl.style.border = off ? '0' : ''; cdEl.style.boxShadow = off ? 'none' : ''; cdEl.style.backdropFilter = off ? 'none' : ''; }
  const key = (cdInfo.label || '') + '|' + text.length;
  if (cdEl.dataset.k !== key) { // rebuild only when the shape changes; otherwise just update the digits
    cdEl.dataset.k = key; cdEl.replaceChildren();
    if (cdInfo.label) { const l = document.createElement('span'); l.className = 'lab'; l.textContent = cdInfo.label; cdEl.append(l); }
    const d = document.createElement('span'); d.className = 'dig'; cdEl.append(d);
  }
  const dig = cdEl.querySelector('.dig'); dig.replaceChildren(); dig.style.fontWeight = lk.weight || '';
  for (const ch of text) { const n = document.createElement(ch === ':' ? 'i' : 'b'); n.textContent = ch; dig.append(n); }
  if (cdEl.style.display !== 'block') { cdEl.style.display = 'block'; void cdEl.offsetWidth; } // flush the hidden state first, or the browser skips the fade
  if (!cdEl.classList.contains('vis')) requestAnimationFrame(() => requestAnimationFrame(() => cdEl.classList.add('vis')));
}
setInterval(tickCd, 250);
function renderStage(p) {
  document.getElementById('mlabel').textContent = (p.slide && p.slide.label) || '';
  const mc = document.getElementById('mcue'); if (mc) mc.textContent = (p.slide && p.slide.cue) ? '  ▸ ' + p.slide.cue : '';
  const nowT = p.mode !== 'slide' ? (p.mode === 'logo' ? 'LOGO' : p.mode === 'clear' ? 'CLEAR' : 'BLANK') : p.slide ? (p.slide.text || (p.slide.media ? '[' + (p.slide.media.type === 'video' ? 'Video' : 'Image') + ': ' + (p.slide.media.name || '') + ']' : '')) : '';
  const set = (id, text, vh) => { const el = document.getElementById(id); el.textContent = text; const box = el.parentElement; let f = vh; el.style.fontSize = f + 'vmin'; while (f > 2.4 && el.scrollHeight > box.clientHeight - 20) { f -= 0.4; el.style.fontSize = f + 'vmin'; } };
  set('mnow', nowT, 9); set('mnext', (p.next && p.next.text) || '— end —', 5);
}
setInterval(() => { const c = document.getElementById('mclock'); if (c) c.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }, 1000);

// ---------- sound: browsers only allow it after one click on this page ----------
let unlocked = false; const blocked = new Set();
function needSound(on) { if (on) { hint.textContent = 'Click here to enable sound'; hint.style.display = 'block'; } else if (!document.fullscreenElement) hint.style.display = 'none'; }
function unlock() {
  unlocked = true;
  for (const el of [...blocked]) { el.muted = el.dataset.wantMuted === '1'; el.play().then(() => blocked.delete(el)).catch(() => {}); }
  if (!blocked.size) needSound(false);
}

// ---------- music: fades in/out, keeps playing under the slides ----------
let mix = { music: 1, video: 1 }; let duckTarget = 1, duck = 1;
const tracks = new Set(); let current = null; window.__tracks = () => [...tracks].map((t) => ({ file: t.file, level: +t.level.toFixed(2), vol: +t.el.volume.toFixed(2), playing: !t.el.paused, fading: t.fading }));
function startTrack(m) {
  const el = new Audio(mediaUrl(m.file)); el.loop = false; // looping is done by crossfading the end into a fresh copy (see the timer below) el.volume = 0; el.preload = 'auto';
  const t = { el, file: m.file, vol: (m.volume ?? 70) / 100, fadeIn: m.fadeIn ?? 4, fadeOut: m.fadeOut ?? 3, level: 0, fading: false, ready: false, last: performance.now() };
  el.addEventListener('playing', () => { t.ready = true; t.last = performance.now(); }, { once: true }); // the fade-in starts when sound actually starts, not while the file is still loading
  el.play().catch(() => { blocked.add(el); el.dataset.wantMuted = '0'; needSound(true); });
  el.addEventListener('ended', () => { if (!t.fading) { el.currentTime = 0; el.play().catch(() => {}); } }); // very short clips just restart
  tracks.add(t); return t;
}
function applyMusic(m, fadeOutHint) {
  if (m && m.file) {
    if (current && current.file === m.file && !current.fading) { current.vol = (m.volume ?? 70) / 100; return; }
    const next = startTrack(m);
    if (current) { // a different song: crossfade. The old one fades out while the new one fades in over the same time.
      const x = Math.max(0.5, next.fadeIn); next.fadeIn = x; next.xf = true;
      Object.assign(current, { xf: true, fadeOut: x, waitFor: next, waitSince: performance.now() });
    }
    current = next;
  } else if (current) { current.fading = true; if (fadeOutHint != null) current.fadeOut = fadeOutHint; current = null; }
}
setInterval(() => {
  const now = performance.now();
  duck += Math.sign(duckTarget - duck) * Math.min(Math.abs(duckTarget - duck), 0.05 * 2.5); // ~0.4s ramp
  for (const t of [...tracks]) {
    const dt = (now - t.last) / 1000; t.last = now;
    // the end of a song fades into its own beginning instead of cutting back to the start
    if (t.ready && !t.fading && !t.looped && isFinite(t.el.duration) && t.el.duration > 2) {
      const x = Math.min(Math.max(t.fadeIn, 1), t.el.duration / 3, 6);
      if (t.el.duration - t.el.currentTime <= x) {
        t.looped = true; const nx = startTrack({ file: t.file, volume: t.vol * 100, fadeIn: x, fadeOut: t.fadeOut });
        nx.xf = true; Object.assign(t, { xf: true, fading: true, fadeOut: x });
        if (current === t) current = nx;
      }
    }
    if (t.waitFor && !t.fading && (t.waitFor.ready || now - t.waitSince > 4000 || !tracks.has(t.waitFor))) { t.fading = true; t.waitFor = null; } // start fading the old song once the new one is really playing
    if (!t.ready && !t.fading) continue; // still loading: stay silent, don't use up the fade-in
    t.level = t.fading ? Math.max(0, t.level - dt / Math.max(t.fadeOut, 0.05)) : Math.min(1, t.level + dt / Math.max(t.fadeIn, 0.05));
    const g = t.xf ? Math.sqrt(t.level) : t.level; // equal-power curve while crossfading, so the middle doesn't sound quieter
    t.el.volume = Math.min(1, Math.max(0, g * t.vol * mix.music * duck));
    if (t.fading && t.level === 0) { t.el.pause(); t.el.removeAttribute('src'); blocked.delete(t.el); tracks.delete(t); }
  }
}, 50);

// ---------- slides ----------
function clearMedia(layer) { const h = layer.querySelector('.media'); h.querySelectorAll('video').forEach((v) => { v.pause(); blocked.delete(v); v.removeAttribute('src'); v.load(); }); h.replaceChildren(); h.style.display = 'none'; }
function showMedia(layer, m) {
  const holder = layer.querySelector('.media'); holder.replaceChildren();
  let el;
  if (m.type === 'video') {
    el = document.createElement('video'); el.src = mediaUrl(m.file); el.playsInline = true; el.loop = !!m.loop; el.autoplay = true;
    el.dataset.wantMuted = m.mute ? '1' : '0'; el.muted = !!m.mute || !unlocked || !cfg.audio; el.volume = Math.min(1, mix.video);
    el.play().catch(() => { blocked.add(el); needSound(true); });
    if (!m.mute && !unlocked) { blocked.add(el); needSound(true); }
  } else { el = document.createElement('img'); el.src = mediaUrl(m.file); }
  el.style.objectFit = m.fit === 'cover' ? 'cover' : 'contain';
  holder.append(el); holder.style.display = 'block'; layer.querySelector('.box').style.display = 'none';
  return el;
}

function applyAlert(a) {
  const el = document.getElementById('alert'); if (!el) return;
  document.body.classList.toggle('stage', cfg.kind === 'stage');
  if (a && a.text) { el.firstChild.textContent = a.text; el.classList.add('on'); } else el.classList.remove('on');
}
async function render(p) {
  applyAlert(p.alert);
  if (p.refresh && last) { // timer top-up only: don't redraw the slide
    if (p.cd && p.mode === 'slide') { cdTarget = performance.now() + p.cd.remaining; cdInfo = p.cd; tickCd(); }
    return;
  }
  if (last && last.by === p.by && p.n <= last.n) return; // ignore stale messages from the same operator
  last = p;
  const mine = ++ticket;
  await ensureFont(p.theme && p.theme.font); if (p.cd && p.cd.look && p.cd.look.font) await ensureFont(p.cd.look.font);
  if (mine !== ticket) return; // a newer slide arrived while the font loaded
  // countdown overlay (top-right over looping slides, or large in the middle for a Countdown slide)
  if (p.cd && p.mode === 'slide') { cdTarget = performance.now() + p.cd.remaining; cdInfo = p.cd; } else { cdTarget = null; cdInfo = null; }
  tickCd();
  if (cfg.kind === 'stage') { renderStage(p); return; }
  if (p.mix) { mix = { music: p.mix.music ?? 1, video: p.mix.video ?? 1 }; front >= 0 && layers[front].querySelectorAll('video').forEach((v) => { v.volume = Math.min(1, mix.video); }); }
  if (cfg.audio) applyMusic(p.music, p.musicFadeOut); else mix = { music: 0, video: 0 };
  const t = { ...THEME_BASE, ...(p.theme || {}) }; cdTheme = t;
  if (cfg.kind === 'stream') { if (cfg.font) t.font = cfg.font; if (cfg.color) t.color = cfg.color; } // the stream overlay can have its own font and colour
  const next = layers[1 - front], cur = layers[front];
  next.classList.remove('on', 'top'); clearMedia(next);
  const box = next.querySelector('.box'), txt = next.querySelector('.txt');
  box.style.display = '';
  const slide = p.mode === 'slide' ? p.slide : null; const cleared = p.mode === 'clear' && !!p.slide && !p.slide.media; // Clear: no text, same background
  let video = null;
  if (slide && slide.media) {
    backdrop(next, null); next.style.background = '#000'; next.style.alignItems = ''; txt.textContent = ''; next.querySelector('.ref').textContent = '';
    const el = showMedia(next, slide.media); if (el.tagName === 'VIDEO') video = el;
  } else {
    applyTheme(next, box, txt, t, { background: false });
    next.style.background = 'none';
    placeBox(next, box);
    const shown = slide ? slide : p.mode === 'logo' ? { text: p.church || '' } : { text: '' };
    requestAnimationFrame(() => fitHug(box, txt, shown));
    fitHug(box, txt, shown);
  }
  // the background: only touched when it is a different one, so a video carries on straight through a run of slides
  const wantBg = cfg.transparent ? null : slide || cleared || p.mode === 'logo' ? t : 'black';
  const key = wantBg === null ? 'none' : wantBg === 'black' ? 'black' : JSON.stringify([themeCss(wantBg).background, wantBg.type === 'video' ? wantBg.video : '', wantBg.type === 'video' ? wantBg.dim : '']);
  let bgNew = null;
  if (key !== bgKey) {
    bgNew = bgs[1 - Math.max(bgFront, 0)] ; if (bgFront < 0) bgNew = bgs[0];
    bgNew.classList.remove('on'); backdrop(bgNew, null);
    bgNew.style.background = wantBg === null ? 'none' : wantBg === 'black' ? '#000' : themeCss(wantBg).background;
    if (wantBg && wantBg !== 'black') backdrop(bgNew, wantBg);
  }
  await Promise.all([ready(next), bgNew ? ready(bgNew) : null]);
  if (mine !== ticket) return;
  if (bgNew) {
    const oldBg = bgFront >= 0 ? bgs[bgFront] : null; bgFront = bgs.indexOf(bgNew); bgKey = key; bgNew.classList.add('on');
    if (oldBg) setTimeout(() => { if (bgs[bgFront] !== oldBg) { oldBg.classList.remove('on'); backdrop(oldBg, null); } }, FADE + 60);
  }
  // (next) backgrounds and pictures are loaded before the fade starts, so it never dips through black
  if (mine !== ticket) return;
  cur.classList.remove('top'); next.classList.add('on', 'top'); front = 1 - front; // the new slide fades in over the old one, which stays until it is covered
  duckTarget = video && !video.muted && !slide.media.mute ? 0.2 : 1; // music dips while a video with sound plays
  setTimeout(() => { if (layers[1 - front] === cur) { cur.classList.remove('on'); clearMedia(cur); } }, FADE + 60);
  try { localStorage.setItem('wp_out_last', JSON.stringify(p)); } catch { /* ignore */ }
}

// operator -> output commands for the video on screen
function command(action) {
  const v = layers[front].querySelector('video'); if (!v) return;
  if (action === 'pause') v.pause(); else if (action === 'play') v.play().catch(() => {}); else if (action === 'restart') { v.currentTime = 0; v.play().catch(() => {}); }
}

// 1) server relay
let delay = 1000;
function connect() {
  const ws = backend ? backend.socket('output', token) : new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + `/ws?role=output&token=${encodeURIComponent(token)}`);
  ws.onopen = () => { delay = 1000; };
  ws.onmessage = (ev) => { try { const m = JSON.parse(ev.data); if (m.type === 'config') loadCfg(); else if (m.type === 'live') render(m.payload); else if (m.type === 'cmd') command(m.action); } catch { /* ignore */ } };
  ws.onclose = (e) => { if (ws.auto || (e && e.code === 4001)) return; setTimeout(connect, delay); delay = Math.min(delay * 2, 15000); };
  ws.onerror = () => ws.close();
}
applyCfg(); loadCfg(); setInterval(loadCfg, 60000);
connect();
// 2) same-computer channel: keeps working with no internet at all
if (bc) bc.onmessage = (ev) => { const m = ev.data; if (m && m.type === 'cmd') command(m.action); else render(m); };
// 3) restore the last screen after a refresh
try { const saved = JSON.parse(localStorage.getItem('wp_out_last') || 'null'); if (saved) { last = null; render(saved); } } catch { /* ignore */ }
if (!last) render({ by: 'init', n: 0, mode: 'blank', church: '', slide: null });

window.addEventListener('resize', () => { sizeFrame(); placeBox(layers[front], layers[front].querySelector('.box')); const l = layers[front]; const b = l.querySelector('.box'); if (last && last.slide && !last.slide.media) fitHug(b, l.querySelector('.txt'), last.mode === 'slide' ? last.slide : { text: '' }); });
if (!document.fullscreenElement) { hint.style.display = 'block'; setTimeout(() => { if (!blocked.size) hint.style.display = 'none'; }, 6000); }
document.addEventListener('click', () => { unlock(); if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); if (!blocked.size) hint.style.display = 'none'; });
