import { fitText, applyTheme, themeCss, THEME_BASE } from '/lib.mjs';

const token = location.pathname.split('/').filter(Boolean).pop();
const layers = [document.getElementById('a'), document.getElementById('b')];
let front = 0, last = null;
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('wp-live') : null;

// Imported Google fonts: make sure the page has the font before showing text in it.
const known = new Set(); let lastSync = 0, ticket = 0;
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
  try { await Promise.race([document.fonts.load(`600 40px "${fam}"`), new Promise((r) => setTimeout(r, 2000))]); } catch { /* ignore */ }
}
syncFonts();

async function render(p) {
  // ignore stale messages from the same operator
  if (last && last.by === p.by && p.n <= last.n) return;
  last = p;
  const mine = ++ticket;
  await ensureFont(p.theme && p.theme.font);
  if (mine !== ticket) return; // a newer slide arrived while the font loaded
  try { localStorage.setItem('wp_out_last', JSON.stringify(p)); } catch { /* ignore */ }
  const t = { ...THEME_BASE, ...(p.theme || {}) };
  const showText = p.mode === 'slide' ? (p.slide ? p.slide.text : '') : p.mode === 'logo' ? (p.church || '') : '';
  const next = layers[1 - front], cur = layers[front];
  const txt = next.querySelector('.txt');
  applyTheme(next, next.querySelector('.box'), txt, t, { background: false });
  next.style.background = p.mode === 'slide' && p.slide ? themeCss(t).background : '#000';
  txt.textContent = showText;
  next.classList.add('on'); cur.classList.remove('on'); front = 1 - front;
  requestAnimationFrame(() => fitText(next.querySelector('.box'), txt, { min: 12, max: 400 }));
}

// 1) server relay
let delay = 1000;
function connect() {
  const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + `/ws?role=output&token=${encodeURIComponent(token)}`);
  ws.onopen = () => { delay = 1000; };
  ws.onmessage = (ev) => { try { const m = JSON.parse(ev.data); if (m.type === 'live') render(m.payload); } catch { /* ignore */ } };
  ws.onclose = () => { setTimeout(connect, delay); delay = Math.min(delay * 2, 15000); };
  ws.onerror = () => ws.close();
}
connect();
// 2) same-computer channel: keeps working with no internet at all
if (bc) bc.onmessage = (ev) => render(ev.data);
// 3) restore last screen after a refresh
try { const saved = JSON.parse(localStorage.getItem('wp_out_last') || 'null'); if (saved) { last = null; render(saved); } } catch { /* ignore */ }
if (!last) render({ by: 'init', n: 0, mode: 'blank', church: '', slide: null });

window.addEventListener('resize', () => { const p = last; if (p) { const l = layers[front]; fitText(l.querySelector('.box'), l.querySelector('.txt'), { min: 12, max: 400 }); } });
const hint = document.getElementById('hint');
if (!document.fullscreenElement) { hint.style.display = 'block'; setTimeout(() => { hint.style.display = 'none'; }, 6000); }
document.addEventListener('click', () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); hint.style.display = 'none'; });
