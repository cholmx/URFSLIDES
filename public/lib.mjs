// Shared helpers (used by the operator app, the output page and tests).

export const SECTION_KINDS = {
  verse:     { label: 'Verse',      color: '#0a84ff' },
  prechorus: { label: 'Pre-chorus', color: '#bf5af2' },
  chorus:    { label: 'Chorus',     color: '#30b350' },
  bridge:    { label: 'Bridge',     color: '#ff9f0a' },
  intro:     { label: 'Intro',      color: '#8e8e93' },
  ending:    { label: 'Ending',     color: '#8e8e93' },
  tag:       { label: 'Tag',        color: '#ff453a' },
};

export const GROUP_TYPES = {
  song:          { label: 'Song',          color: '#0a84ff' },
  sermon:        { label: 'Sermon',        color: '#bf5af2' },
  looping:       { label: 'Slideshow',     color: '#5ac8fa' },
  announcements: { label: 'Announcements', color: '#ff9f0a' },
  welcome:       { label: 'Welcome',       color: '#ff375f' },
  countdown:     { label: 'Countdown',     color: '#30d158' },
};

export const kindColor = (kind) => (SECTION_KINDS[kind] || {}).color || 'transparent';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const LABEL_RE = /^\s*[\[(]?\s*(verse|chorus|refrain|pre[\s-]?chorus|bridge|intro|outro|ending|tag|interlude|instrumental)\b\s*(\d+)?\s*[:\])]?\s*$/i;

function kindFromWord(word) {
  const w = word.toLowerCase().replace(/[\s-]/g, '');
  if (w === 'verse') return 'verse';
  if (w === 'chorus' || w === 'refrain') return 'chorus';
  if (w === 'prechorus') return 'prechorus';
  if (w === 'bridge') return 'bridge';
  if (w === 'intro' || w === 'interlude' || w === 'instrumental') return 'intro';
  if (w === 'outro' || w === 'ending') return 'ending';
  if (w === 'tag') return 'tag';
  return 'verse';
}

/**
 * Turn pasted lyrics into sections. Blocks are separated by blank lines.
 * A first line like "Verse 1" or "[Chorus]" labels the block. A label with no
 * lines under it repeats the most recent section of that kind.
 */
/** Where uploaded media is served from: the app's own /media/ folder, or a public Supabase Storage bucket. */
const SB = typeof window !== 'undefined' && window.WP_SUPABASE && window.WP_SUPABASE.url ? window.WP_SUPABASE.url : '';
export const mediaUrl = (file) => (SB ? `${SB}/storage/v1/object/public/media/${file}` : '/media/' + file);
export const mediaKey = (file) => '/media/' + file; // the same name for the offline cache, wherever the file lives

/** Imported-font stylesheet: kept in one <style> tag when the fonts come from Supabase. */
export function applyFontCss(text) {
  let st = document.getElementById('fontstyle');
  if (!st) { st = document.createElement('style'); st.id = 'fontstyle'; document.head.append(st); }
  if (st.textContent !== text) st.textContent = text;
}

export function parseLyrics(raw) {
  const blocks = String(raw || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const sections = [];
  const counts = {};
  const lastByKind = {};
  const hasLabels = blocks.some((b) => LABEL_RE.test(b.split('\n')[0]));
  for (const block of blocks) {
    const lines = block.split('\n');
    const m = LABEL_RE.exec(lines[0]);
    // Once lyrics use labels, a blank line with no label is just a new slide inside the section above it.
    if (!m && hasLabels && sections.length) { const prev = sections[sections.length - 1]; prev.text += '\n\n' + block; continue; }
    let kind = 'verse', label = '', body = block;
    if (m) {
      kind = kindFromWord(m[1]);
      const num = m[2];
      body = lines.slice(1).join('\n').trim();
      label = SECTION_KINDS[kind].label + (num ? ` ${num}` : '');
      if (!body && lastByKind[kind]) body = lastByKind[kind].text;
      if (!body) continue;
      if (!num && (kind === 'verse')) label = '';
    }
    if (!label) {
      counts[kind] = (counts[kind] || 0) + 1;
      label = kind === 'verse' ? `Verse ${counts[kind]}` : SECTION_KINDS[kind].label;
    } else if (kind === 'verse') {
      counts[kind] = Math.max(counts[kind] || 0, Number((/\d+/.exec(label) || [0])[0]));
    }
    const section = { kind, label, text: body };
    lastByKind[kind] = section;
    sections.push(section);
  }
  return sections;
}

/**
 * Sections -> slides. `order` is an optional arrangement (list of section indexes,
 * repeats allowed); without it sections play in written order. Sections longer than
 * maxLines are split across slides.
 */
/** footer = { text, where: 'first'|'last'|'both' }: a copyright / CCLI line shown under the lyrics of the first and/or last slide. */
export function sectionsToSlides(sections, maxLines = 4, order = null, footer = null) {
  const seq = order && order.length ? order.filter((i) => sections[i]).map((i) => sections[i]) : sections;
  const slides = [];
  for (const s of seq) {
    const parts = [];
    for (const chunk of s.text.split(/\n\s*\n/).filter((c) => c.trim())) { // a blank line inside a section always starts a new slide
      const lines = chunk.split('\n');
      for (let i = 0; i < lines.length; i += maxLines) parts.push(lines.slice(i, i + maxLines).join('\n'));
    }
    parts.forEach((text, i) => slides.push({
      id: uid(), kind: s.kind, text,
      label: parts.length > 1 ? `${s.label} (${i + 1}/${parts.length})` : s.label,
    }));
  }
  if (footer && footer.text && slides.length) {
    if (footer.where === 'first' || footer.where === 'both') slides[0].ref = footer.text;
    if (footer.where === 'last' || footer.where === 'both') slides[slides.length - 1].ref = footer.text;
  }
  return slides;
}

/** Paste-and-go for non-song items: split free text into slides. mode: 'blank' | 'line' | number of lines. */
export function textToSlides(raw, mode = 'blank') {
  const text = String(raw || '').replace(/\r\n?/g, '\n').trim();
  if (!text) return [];
  let chunks;
  if (mode === 'line') chunks = text.split('\n').map((l) => l.trim()).filter(Boolean);
  else if (typeof mode === 'number') {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean); chunks = [];
    for (let i = 0; i < lines.length; i += mode) chunks.push(lines.slice(i, i + mode).join('\n'));
  } else chunks = text.split(/\n\s*\n/).map((c) => c.trim()).filter(Boolean);
  return chunks.map((t) => ({ id: uid(), kind: '', label: '', text: t }));
}

/** Flat list of every slide in a service, with its group. */
export function flattenService(groups) {
  const out = [];
  for (const g of groups) for (const s of g.slides) out.push({ group: g, slide: s });
  return out;
}

/** Shrink font until the text fits its box (binary search). */
/**
 * Fit the text of a slide to its box. The fit is worked out on a virtual 1000px-tall copy of the box and then scaled down, so a
 * thumbnail, the live preview, the editor and the projector all wrap and size the text identically, whatever their pixel size.
 */
export function fitText(box, textEl, { min = 10, max = 400, reserve = 0, others = null } = {}) {
  const h = box.clientHeight - reserve, w = box.clientWidth;
  if (!h || !w) return 0;
  const k = 1000 / box.clientHeight; // virtual pixels per real pixel
  const wv = w * k, hv = h * k;
  const pct = Number(textEl.dataset.size) || 0; // theme text size: a cap, as a percent of the screen height
  const screen = (box.parentElement && box.parentElement.clientHeight) || box.clientHeight / 0.84;
  const minV = 8, maxV = pct ? Math.max(minV, screen * pct / 100 * k) : 460; // the px arguments are ignored: sizes are relative now
  void min; void max;
  const cs = getComputedStyle(textEl), fsz = parseFloat(cs.fontSize) || 16;
  const m = document.createElement('div');
  Object.assign(m.style, { position: 'fixed', left: '-99999px', top: '0', visibility: 'hidden', pointerEvents: 'none', width: wv * 0.97 + 'px', whiteSpace: cs.whiteSpace, fontFamily: cs.fontFamily, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, textTransform: cs.textTransform, textAlign: cs.textAlign, overflowWrap: 'normal', wordBreak: cs.wordBreak, boxSizing: 'border-box',
    lineHeight: cs.lineHeight === 'normal' ? 'normal' : String(parseFloat(cs.lineHeight) / fsz), letterSpacing: cs.letterSpacing === 'normal' ? 'normal' : (parseFloat(cs.letterSpacing) * k) + 'px' }); // letter-spacing is an absolute length here, so it scales with the box, not the font
  m.textContent = textEl.textContent;
  document.body.appendChild(m);
  const fits = (f) => {
    m.style.fontSize = f + 'px';
    return m.scrollHeight <= hv + 1 && m.scrollWidth <= wv * 0.97 + 1; // scroll sizes are whole pixels; a too-long word overflows sideways
  };
  const solve = () => { let lo = minV, hi = Math.min(maxV, hv); if (!fits(hi)) { while (hi - lo > 0.5) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; } hi = lo; } return hi; };
  // First choice: no line may break, so a long line makes everything smaller. A paragraph with no line breaks of its own would end up
  // tiny that way, so if that is below 5% of the screen height the lines are allowed to wrap instead.
  const wrap = m.style.whiteSpace; m.style.whiteSpace = 'pre';
  const sizeOf = () => { m.style.whiteSpace = 'pre'; let s = solve(); if (s < 50) { m.style.whiteSpace = wrap; s = solve(); } return s; };
  let hi = sizeOf();
  // Words that belong together (a song's verses) share one size, so the picture doesn't grow and shrink as you move between slides.
  if (others && others.length) for (const o of others) { m.textContent = o; hi = Math.min(hi, sizeOf()); }
  m.remove();
  const real = hi / k;
  textEl.style.fontSize = real + 'px';
  return real;
}

// ---------- themes ----------
export const FONTS = {
  system: { label: 'Modern',  css: '-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI Variable","Segoe UI",system-ui,Roboto,sans-serif' },
  serif:  { label: 'Classic', css: '"New York",Georgia,"Times New Roman",serif' },
  bold:   { label: 'Impact',  css: '"Arial Black","Helvetica Neue",Arial,sans-serif' },
  light:  { label: 'Light',   css: '"Helvetica Neue","SF Pro Display",Helvetica,Arial,sans-serif' },
};
/** CSS font stack for a theme font key: built-ins, or `gf:Family` for an imported Google font. */
export function fontCss(key) {
  if (typeof key === 'string' && key.startsWith('gf:') && /^[A-Za-z0-9 ]{2,60}$/.test(key.slice(3))) return `"${key.slice(3)}",${FONTS.system.css}`;
  return (FONTS[key] || FONTS.system).css;
}
/** Side margin in percent. Anything under 10 is an old narrow default (6%), which let words run to the edges, so it counts as the 20% standard. */
export const themeMargin = (m) => { m = Number(m); return Number.isFinite(m) && m >= 10 ? Math.min(30, m) : 20; };
/** How much a picture/video is darkened. Nothing is dimmed unless asked; the old automatic 35 counts as 'off'. */
export const dimOf = (t) => { const d = Number(t && t.dim); return !d || d === 35 ? 0 : d; };
export const THEME_BASE = { type: 'gradient', image: '', video: '', dim: 0, c1: '#0a1e3d', c2: '#0e4a63', angle: 135, color: '#ffffff', font: 'system', weight: 600, uppercase: false, align: 'center', valign: 'middle', shadow: true, size: 0, margin: 20 };
const mk = (id, name, o) => ({ ...THEME_BASE, id: 'preset:' + id, name, preset: true, ...o });
export const PRESET_THEMES = [
  mk('midnight', 'Standard', {}),
  mk('sunrise', 'Bold Caps', { uppercase: true, weight: 800 }),
  mk('forest', 'Classic', { font: 'serif', weight: 500 }),
  mk('royal', 'Gold', { color: '#ffd60a', weight: 700 }),
  mk('slate', 'Large & Bold', { weight: 800, margin: 14 }),
  mk('black', 'Light', { font: 'light', weight: 300, color: '#dcdcd6', shadow: false }),
  mk('paper', 'Dark text', { color: '#1c1b19', shadow: false, weight: 600 }),
  mk('lyrics', 'Lower Left', { align: 'left', valign: 'bottom', font: 'light', weight: 600, margin: 20 }),
];
/** Themes only describe the words. The picture behind them is chosen per slide, and is plain black until then. */
export const NO_BACKGROUND = { type: 'solid', c1: '#000000', c2: '#000000', image: '', video: '', dim: 0 };
/** Plain background that contrasts with the words: black behind light text, off-white behind dark text. */
const plainFor = (color) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(color || '#ffffff')); const lum = m ? (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255 : 1; return lum > 0.5 ? '#000000' : '#f4f4f1'; };
export const textOnly = (t) => { const c = plainFor(t && t.color); return { ...t, ...NO_BACKGROUND, c1: c, c2: c }; };
export const DEFAULT_THEME_ID = 'preset:midnight';
export const DEFAULT_THEME = PRESET_THEMES[0];

export function resolveThemeById(id, custom = []) {
  return PRESET_THEMES.find((t) => t.id === id) || custom.find((t) => t.id === id) || null;
}

/** Style values for a theme (used by operator thumbnails, preview and every output). */
export function themeCss(t) {
  t = { ...THEME_BASE, ...(t || {}) };
  const font = fontCss(t.font);
  return {
    background: t.type === 'solid' || t.type === 'video' ? t.c1
      : t.type === 'image' && /^[a-f0-9]{64}\.(jpg|png|gif|webp)$/.test(t.image || '') ? `linear-gradient(rgba(0,0,0,${dimOf(t) / 100}),rgba(0,0,0,${dimOf(t) / 100})),url(${mediaUrl(t.image)}) center/cover no-repeat ${t.c1}`
      : `linear-gradient(${t.angle}deg,${t.c1} 0%,${t.c2} 100%)`,
    color: t.color, fontFamily: font, fontWeight: String(t.weight), fontStyle: t.italic ? 'italic' : 'normal',
    textTransform: t.uppercase ? 'uppercase' : 'none', textAlign: t.align,
    textShadow: t.shadow ? '0 2px 10px rgba(0,0,0,.55)' : 'none',
    alignItems: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[t.valign] || 'center',
    boxWidth: (100 - 2 * themeMargin(t.margin)) + '%', boxHeight: '84%',
  };
}

/** Apply a theme to a layer (background/colour), its text box, its text and its reference line (.ref, shown below the text). */
/** Looping muted video behind the text (theme type 'video'). Pass a non-video theme (or null) to remove it. */
export function backdrop(layer, t, { still = false, syncTo = null } = {}) {
  const old = layer.querySelector(':scope > .bgwrap');
  const file = t && t.type === 'video' && /^[a-f0-9]{64}\.(mp4|webm)$/.test(t.video || '') ? t.video : '';
  const dim = file ? dimOf(t) : 0;
  if (!file) { if (old) { old.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); old.remove(); } return; }
  if (old && old.dataset.file === file) { old.lastChild.style.background = `rgba(0,0,0,${dim / 100})`; return; }
  if (old) old.remove();
  const w = document.createElement('div'); w.className = 'bgwrap'; w.dataset.file = file;
  w.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
  const v = document.createElement('video');
  if (still) Object.assign(v, { src: mediaUrl(file) + '#t=0.5', muted: true, preload: 'metadata', playsInline: true }); // a picture of the video, for small slide cards
  else Object.assign(v, { src: mediaUrl(file), muted: true, loop: true, autoplay: true, playsInline: true });
  v.muted = true; v.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block';
  // the same video as the one already on screen: carry on from where it is instead of starting over
  if (syncTo && !still && syncTo.currentTime > 0) v.addEventListener('loadedmetadata', () => { try { v.currentTime = syncTo.currentTime + 0.12; } catch { /* not seekable yet */ } }, { once: true });
  const d = document.createElement('div'); d.style.cssText = `position:absolute;inset:0;background:rgba(0,0,0,${dim / 100})`;
  w.append(v, d); layer.prepend(w); if (!still) v.play().catch(() => {});
}

/** Resolves once a layer's pictures, video first frames and background image are ready to show (or after a short wait). */
export function ready(layer) {
  const jobs = [];
  layer.querySelectorAll('video').forEach((v) => { if (v.readyState < 2 || v.seeking) jobs.push(new Promise((r) => { v.addEventListener('seeked', r, { once: true }); v.addEventListener('loadeddata', r, { once: true }); v.addEventListener('error', r, { once: true }); })); });
  layer.querySelectorAll('img').forEach((i) => { if (!i.complete) jobs.push(new Promise((r) => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); })); });
  const m = /url\(["']?([^"')]+)["']?\)/.exec(layer.style.background || '');
  if (m) jobs.push(new Promise((r) => { const i = new Image(); i.onload = i.onerror = r; i.src = m[1]; }));
  return jobs.length ? Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 1200))]) : Promise.resolve();
}

/** A text box position { x, y, w, h } in percent of the screen, or null when it is not a usable one. */
export const validRect = (r) => !!r && [r.x, r.y, r.w, r.h].every((v) => Number.isFinite(Number(v))) && r.w >= 8 && r.h >= 8;
export function applyTheme(layer, box, txt, t, { background = true, video = false, still = false } = {}) {
  const c = themeCss(t);
  if (background) layer.style.background = c.background;
  if (video) backdrop(layer, t, { still });
  box.style.position = 'relative'; box.style.zIndex = '1';
  layer.style.color = c.color;
  Object.assign(box.style, { width: c.boxWidth, height: c.boxHeight, display: 'flex', flexDirection: 'column', justifyContent: c.alignItems, alignItems: 'stretch' });
  if (t && validRect(t.rect)) { Object.assign(box.style, { position: 'absolute', left: t.rect.x + '%', top: t.rect.y + '%', width: t.rect.w + '%', height: t.rect.h + '%', margin: '0' }); box.dataset.rect = '1'; }
  else { Object.assign(box.style, { left: '', top: '', marginTop: '', marginBottom: '' }); delete box.dataset.rect; }
  Object.assign(txt.style, { fontFamily: c.fontFamily, fontWeight: c.fontWeight, fontStyle: c.fontStyle, textTransform: c.textTransform, textAlign: c.textAlign, textShadow: c.textShadow, width: '100%' });
  txt.dataset.size = txt.dataset.base = t && t.size ? String(t.size) : '0';
  const ref = box.querySelector('.ref');
  if (ref) Object.assign(ref.style, { fontFamily: c.fontFamily, fontWeight: '500', textAlign: c.textAlign, textShadow: c.textShadow, opacity: '.82', width: '100%', marginTop: '.5em', textTransform: 'none' });
}

/** Put a slide's text (and its reference line) in a box and fit it. Returns the font size used. */
export function fitSlide(box, txt, slide, opts = {}) {
  const ref = box.querySelector('.ref');
  txt.textContent = (slide && slide.text) || '';
  txt.dataset.size = String((slide && slide.size) || txt.dataset.base || 0); // a slide's own size wins over its theme's
  if (ref) {
    ref.textContent = slide && slide.ref ? (slide.kind === 'quote' ? '— ' + slide.ref : slide.ref) : ''; ref.style.display = ref.textContent ? '' : 'none';
    if (ref.textContent) ref.style.fontSize = Math.max(4, box.clientHeight * 0.075) + 'px';
  }
  const reserve = ref && ref.textContent ? Math.ceil(ref.offsetHeight + parseFloat(getComputedStyle(ref).marginTop || 0)) : 0;
  const real = fitText(box, txt, { ...opts, reserve, others: slide && slide.fitWith });
  if (ref && ref.textContent && real) ref.style.fontSize = Math.max(4, Math.min(parseFloat(ref.style.fontSize) || real, real * 0.6)) + 'px'; // credits and references never out-size the words
  return real;
}

// ---------- scripture ----------
const SUP = '\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079';
export const superscript = (n) => String(n).replace(/\d/g, (d) => SUP[d]);

/** "John 3:16–18", "Genesis 1:31–2:3", "Psalm 23:1–6, 8" from [{c,v}] verses. `ends` maps chapter -> its last verse, so runs can continue across a chapter break. */
export function formatRef(bookName, verses, ends = {}) {
  const runs = [];
  for (const x of verses) {
    const last = runs[runs.length - 1]; const prev = last && last[last.length - 1];
    if (prev && ((x.c === prev.c && x.v === prev.v + 1) || (x.c === prev.c + 1 && x.v === 1 && ends[prev.c] === prev.v) || (x.c === prev.c && x.v === prev.v))) last.push(x);
    else runs.push([x]);
  }
  let lastC = null;
  const parts = runs.map((r) => {
    const a = r[0], b = r[r.length - 1];
    let t;
    if (a.c === b.c) t = a.v === b.v ? `${a.v}` : `${a.v}\u2013${b.v}`; else t = `${a.v}\u2013${b.c}:${b.v}`;
    const out = a.c === lastC ? t : `${a.c}:${t}`;
    lastC = b.c; return out;
  });
  return `${bookName} ${parts.join(', ')}`;
}

/**
 * Split a passage into slides that fit: whole verses where possible, long verses split at
 * sentence/phrase breaks. maxChars is roughly how much text one slide should carry.
 */
export function splitPassage(verses, { maxChars = 220, numbers = true } = {}) {
  const units = [];
  for (const v of verses) {
    const pieces = splitLong(v.text, maxChars);
    pieces.forEach((t, i) => units.push({ c: v.c, v: v.v, text: (i === 0 && numbers ? superscript(v.v) + '\u2009' : '') + t }));
  }
  const slides = []; let cur = null;
  for (const u of units) {
    if (cur && (cur.text.length + 1 + u.text.length) <= maxChars) { cur.text += ' ' + u.text; if (!cur.verses.some((x) => x.c === u.c && x.v === u.v)) cur.verses.push({ c: u.c, v: u.v }); }
    else { cur = { text: u.text, verses: [{ c: u.c, v: u.v }] }; slides.push(cur); }
  }
  return slides;
}
function splitLong(text, max) {
  if (text.length <= max) return [text];
  const parts = text.split(/(?<=[.!?;:\u2014])\s+|(?<=,)\s+/); const out = []; let cur = '';
  for (const p of parts) {
    if (p.length > max) { // no break points: fall back to words
      if (cur) { out.push(cur); cur = ''; }
      let line = ''; for (const w of p.split(/\s+/)) { if (line && (line + ' ' + w).length > max) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; }
      cur = line; continue;
    }
    if (cur && (cur + ' ' + p).length > max) { out.push(cur); cur = p; } else cur = cur ? cur + ' ' + p : p;
  }
  if (cur) out.push(cur);
  return out;
}

export const KIND_BADGE = { verse: null, prechorus: 'P', chorus: 'C', bridge: 'B', intro: 'I', ending: 'E', tag: 'T' };

// ---------- countdown & scheduling ----------
const pad = (n) => String(n).padStart(2, '0');
export const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** A slide with a start and/or end date only plays inside that window (inclusive, local dates). */
export const slideActive = (s, today = dateKey()) => !((s.from && today < s.from) || (s.to && today > s.to));
export function slideWindowLabel(s, today = dateKey()) {
  if (s.from && today < s.from) return 'Starts ' + s.from;
  if (s.to && today > s.to) return 'Ended ' + s.to;
  return s.from || s.to ? (s.from || '…') + ' → ' + (s.to || '…') : '';
}
/**
 * Milliseconds since epoch of the moment a countdown reaches zero, or null when there isn't one
 * (a one-off date that has already passed). "duration" counts from `now`; "time" targets the next
 * occurrence of HH:MM — on the chosen weekdays when weekly, otherwise on a given date.
 */
export function countdownTarget(cd, now = Date.now(), svc = null) {
  if (!cd) return null;
  if (cd.mode === 'service') { // the start time set for the service on the Services list
    if (!svc || !/^\d\d:\d\d$/.test(svc.time || '')) return null;
    const [hh, mm] = svc.time.split(':').map(Number);
    if (svc.date) { const [y, m, d] = svc.date.split('-').map(Number); const t = new Date(y, m - 1, d, hh, mm, 0, 0).getTime(); return t > now ? t : null; }
    const b = new Date(now), t = new Date(b.getFullYear(), b.getMonth(), b.getDate(), hh, mm, 0, 0).getTime(); return t > now ? t : null;
  }
  if (cd.mode === 'duration') return now + ((cd.minutes || 0) * 60 + (cd.seconds || 0)) * 1000;
  const [hh, mm] = String(cd.time || '10:00').split(':').map(Number);
  const base = new Date(now);
  if (!cd.weekly) {
    if (!cd.date) return null;
    const [y, m, d] = cd.date.split('-').map(Number);
    const t = new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
    return t > now ? t : null;
  }
  const days = cd.days && cd.days.length ? cd.days : [0];
  for (let i = 0; i < 8; i++) {
    const c = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i, hh, mm, 0, 0);
    if (days.includes(c.getDay()) && c.getTime() > now) return c.getTime();
  }
  return null;
}
export function fmtCountdown(ms) {
  const t = Math.max(0, Math.ceil(ms / 1000)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
