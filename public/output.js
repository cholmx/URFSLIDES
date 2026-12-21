import { fitText, DEFAULT_THEME } from '/lib.mjs';

const token = location.pathname.split('/').filter(Boolean).pop();
const layers = [document.getElementById('a'), document.getElementById('b')];
let front = 0, last = null;
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('wp-live') : null;

function render(p) {
  // ignore stale messages from the same operator
  if (last && last.by === p.by && p.n <= last.n) return;
  last = p;
  try { localStorage.setItem('wp_out_last', JSON.stringify(p)); } catch { /* ignore */ }
  const t = { ...DEFAULT_THEME, ...(p.theme || {}) };
  const showText = p.mode === 'slide' ? (p.slide ? p.slide.text : '') : p.mode === 'logo' ? (p.church || '') : '';
  const next = layers[1 - front], cur = layers[front];
  next.style.background = p.mode === 'slide' && p.slide ? t.bg : '#000';
  next.style.color = t.color; next.style.fontFamily = t.font;
  const txt = next.querySelector('.txt'); txt.textContent = showText;
  txt.style.textTransform = t.uppercase ? 'uppercase' : 'none';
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
