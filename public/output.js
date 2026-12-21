import { fitSlide, applyTheme, themeCss, THEME_BASE } from '/lib.mjs';

const token = location.pathname.split('/').filter(Boolean).pop();
const layers = [document.getElementById('a'), document.getElementById('b')];
const hint = document.getElementById('hint');
let front = 0, last = null, ticket = 0;
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('wp-live') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- imported Google fonts ----------
const known = new Set(); let lastSync = 0;
async function syncFonts() {
  if (Date.now() - lastSync < 10000) return; lastSync = Date.now();
  try {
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
  const el = new Audio('/media/' + m.file); el.loop = true; el.volume = 0; el.preload = 'auto';
  const t = { el, file: m.file, vol: (m.volume ?? 70) / 100, fadeIn: m.fadeIn ?? 4, fadeOut: m.fadeOut ?? 3, level: 0, fading: false, last: performance.now() };
  el.play().catch(() => { blocked.add(el); el.dataset.wantMuted = '0'; needSound(true); });
  tracks.add(t); return t;
}
function applyMusic(m, fadeOutHint) {
  if (m && m.file) {
    if (current && current.file === m.file && !current.fading) { current.vol = (m.volume ?? 70) / 100; return; }
    if (current) { current.fading = true; if (fadeOutHint != null) current.fadeOut = fadeOutHint; }
    current = startTrack(m);
  } else if (current) { current.fading = true; if (fadeOutHint != null) current.fadeOut = fadeOutHint; current = null; }
}
setInterval(() => {
  const now = performance.now();
  duck += Math.sign(duckTarget - duck) * Math.min(Math.abs(duckTarget - duck), 0.05 * 2.5); // ~0.4s ramp
  for (const t of [...tracks]) {
    const dt = (now - t.last) / 1000; t.last = now;
    t.level = t.fading ? Math.max(0, t.level - dt / Math.max(t.fadeOut, 0.05)) : Math.min(1, t.level + dt / Math.max(t.fadeIn, 0.05));
    t.el.volume = Math.min(1, Math.max(0, t.level * t.vol * mix.music * duck));
    if (t.fading && t.level === 0) { t.el.pause(); t.el.removeAttribute('src'); blocked.delete(t.el); tracks.delete(t); }
  }
}, 50);

// ---------- slides ----------
function clearMedia(layer) { const h = layer.querySelector('.media'); h.querySelectorAll('video').forEach((v) => { v.pause(); blocked.delete(v); v.removeAttribute('src'); v.load(); }); h.replaceChildren(); h.style.display = 'none'; }
function showMedia(layer, m) {
  const holder = layer.querySelector('.media'); holder.replaceChildren();
  let el;
  if (m.type === 'video') {
    el = document.createElement('video'); el.src = '/media/' + m.file; el.playsInline = true; el.loop = !!m.loop; el.autoplay = true;
    el.dataset.wantMuted = m.mute ? '1' : '0'; el.muted = !!m.mute || !unlocked; el.volume = Math.min(1, mix.video);
    el.play().catch(() => { blocked.add(el); needSound(true); });
    if (!m.mute && !unlocked) { blocked.add(el); needSound(true); }
  } else { el = document.createElement('img'); el.src = '/media/' + m.file; }
  el.style.objectFit = m.fit === 'cover' ? 'cover' : 'contain';
  holder.append(el); holder.style.display = 'block'; layer.querySelector('.box').style.display = 'none';
  return el;
}

async function render(p) {
  if (last && last.by === p.by && p.n <= last.n) return; // ignore stale messages from the same operator
  last = p;
  const mine = ++ticket;
  await ensureFont(p.theme && p.theme.font);
  if (mine !== ticket) return; // a newer slide arrived while the font loaded
  if (p.mix) { mix = { music: p.mix.music ?? 1, video: p.mix.video ?? 1 }; front >= 0 && layers[front].querySelectorAll('video').forEach((v) => { v.volume = Math.min(1, mix.video); }); }
  applyMusic(p.music, p.musicFadeOut);
  const t = { ...THEME_BASE, ...(p.theme || {}) };
  const next = layers[1 - front], cur = layers[front];
  clearMedia(next);
  const box = next.querySelector('.box'), txt = next.querySelector('.txt');
  box.style.display = '';
  const slide = p.mode === 'slide' ? p.slide : null;
  let video = null;
  if (slide && slide.media) {
    next.style.background = '#000'; txt.textContent = ''; next.querySelector('.ref').textContent = '';
    const el = showMedia(next, slide.media); if (el.tagName === 'VIDEO') video = el;
  } else {
    applyTheme(next, box, txt, t, { background: false });
    next.style.background = slide ? themeCss(t).background : '#000';
    const shown = slide ? slide : p.mode === 'logo' ? { text: p.church || '' } : { text: '' };
    next.classList.add('on'); // visible before measuring
    requestAnimationFrame(() => fitSlide(box, txt, shown, { min: 12, max: 400 }));
    fitSlide(box, txt, shown, { min: 12, max: 400 });
  }
  next.classList.add('on'); cur.classList.remove('on'); front = 1 - front;
  duckTarget = video && !video.muted && !slide.media.mute ? 0.2 : 1; // music dips while a video with sound plays
  setTimeout(() => { if (layers[1 - front] === cur) clearMedia(cur); }, 400);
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
  const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + `/ws?role=output&token=${encodeURIComponent(token)}`);
  ws.onopen = () => { delay = 1000; };
  ws.onmessage = (ev) => { try { const m = JSON.parse(ev.data); if (m.type === 'live') render(m.payload); else if (m.type === 'cmd') command(m.action); } catch { /* ignore */ } };
  ws.onclose = () => { setTimeout(connect, delay); delay = Math.min(delay * 2, 15000); };
  ws.onerror = () => ws.close();
}
connect();
// 2) same-computer channel: keeps working with no internet at all
if (bc) bc.onmessage = (ev) => { const m = ev.data; if (m && m.type === 'cmd') command(m.action); else render(m); };
// 3) restore the last screen after a refresh
try { const saved = JSON.parse(localStorage.getItem('wp_out_last') || 'null'); if (saved) { last = null; render(saved); } } catch { /* ignore */ }
if (!last) render({ by: 'init', n: 0, mode: 'blank', church: '', slide: null });

window.addEventListener('resize', () => { const l = layers[front]; const b = l.querySelector('.box'); if (last && last.slide && !last.slide.media) fitSlide(b, l.querySelector('.txt'), last.mode === 'slide' ? last.slide : { text: '' }, { min: 12, max: 400 }); });
if (!document.fullscreenElement) { hint.style.display = 'block'; setTimeout(() => { if (!blocked.size) hint.style.display = 'none'; }, 6000); }
document.addEventListener('click', () => { unlock(); if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); if (!blocked.size) hint.style.display = 'none'; });
