'use strict';
// Validation of service content (groups and slides). Shared by the Node server and the Supabase client.
const FILE_RE = /^[a-f0-9]{64}\.(jpg|png|gif|webp|mp4|webm|mov|mp3|m4a|ogg|wav|flac)$/;
const MAX_GROUPS_JSON = 2 * 1024 * 1024;
const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const GROUP_TYPES = ['song', 'sermon', 'looping', 'announcements', 'welcome', 'countdown'];
const LOOK_KEYS = ['type', 'video', 'image', 'dim', 'c1', 'c2', 'angle', 'color', 'font', 'weight', 'uppercase', 'align', 'valign', 'shadow', 'margin'];
/** A slide's own look: only the theme fields it overrides, each validated like a theme's. */
function cleanLook(l) {
  if (!l || typeof l !== 'object') return {};
  const full = require('./theme').cleanTheme({ ...l, name: 'x' }); const out = {};
  for (const k of LOOK_KEYS) if (l[k] !== undefined && l[k] !== null && l[k] !== '') out[k] = full[k];
  if (l.italic === true) out.italic = true;
  return out;
}
const mediaFile = (f) => (typeof f === 'string' && FILE_RE.test(f) ? f : '');
function cleanSlideMedia(m) {
  const file = mediaFile(m && m.file); if (!file) return null;
  const type = /\.(mp4|webm|mov)$/.test(file) ? 'video' : /\.(jpg|png|gif|webp)$/.test(file) ? 'image' : null; if (!type) return null;
  return { file, type, name: str(m.name, 120), fit: m.fit === 'cover' ? 'cover' : 'contain', loop: !!m.loop, mute: !!m.mute, after: m.after === 'next' ? 'next' : '' };
}
function cleanMusic(m) {
  const file = mediaFile(m && m.file); if (!file || !/\.(mp3|m4a|ogg|wav|flac)$/.test(file)) return null;
  const n = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  return { file, name: str(m.name, 120), volume: n(m.volume, 0, 100, 70), fadeIn: n(m.fadeIn, 0, 30, 4), fadeOut: n(m.fadeOut, 0, 30, 3) };
}
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dateStr = (v) => (typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(v)) ? v : '');
function cleanLoop(l) {
  if (!l || typeof l !== 'object') return null;
  const sec = Number(l.seconds);
  return { on: l.on !== false, seconds: Number.isFinite(sec) ? Math.min(120, Math.max(2, Math.round(sec))) : 8 };
}
/** A text box position: { x, y, w, h } in percent of the screen, or null. */
function cleanBox(b) {
  if (!b || typeof b !== 'object') return null;
  const n = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) * 10) / 10));
  const x = [b.x, b.y, b.w, b.h].map(Number); if (x.some((v) => !Number.isFinite(v))) return null;
  const w = n(b.w, 8, 100), h = n(b.h, 8, 100); return { x: Math.min(n(b.x, 0, 100), 100 - w), y: Math.min(n(b.y, 0, 100), 100 - h), w, h };
}
/** How a countdown looks on the screens: where, how big, its colour, font, weight and whether it sits on a panel. */
function cleanCdLook(l) {
  if (!l || typeof l !== 'object') return null;
  const pos = ['tr', 'tl', 'br', 'bl', 'tc', 'bc', 'top', 'mid', 'bot'].includes(l.pos) ? l.pos : '';
  const size = Math.min(200, Math.max(50, Math.round(Number(l.size)) || 100));
  const color = typeof l.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(l.color) ? l.color.toLowerCase() : '';
  const font = ['system', 'serif', 'bold', 'light'].includes(l.font) || /^gf:[A-Za-z0-9][A-Za-z0-9 ]{1,58}[A-Za-z0-9]$/.test(l.font || '') ? l.font : '';
  const weight = ['200', '300', '400', '600', '800'].includes(String(l.weight)) ? String(l.weight) : '';
  return { pos, size, color, font, weight, panel: l.panel === 'off' ? 'off' : 'on' };
}
function cleanCountdown(c) {
  if (!c || typeof c !== 'object') return null;
  const n = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d; };
  const days = Array.isArray(c.days) ? [...new Set(c.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
  return {
    mode: c.mode === 'duration' ? 'duration' : c.mode === 'service' ? 'service' : 'time',
    time: typeof c.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(c.time) ? c.time : '10:00',
    weekly: c.weekly !== false, days: days.length ? days : [0], date: dateStr(c.date),
    minutes: n(c.minutes, 0, 600, 5), seconds: n(c.seconds, 0, 59, 0),
    label: str(c.label, 60), zero: c.zero === 'stay' ? 'stay' : 'welcome',
    look: cleanCdLook(c.look),
  };
}
function cleanGroups(groups) {
  if (!Array.isArray(groups) || groups.length > 200) return null;
  if (JSON.stringify(groups).length > MAX_GROUPS_JSON) return null;
  return groups.map((g) => ({
    id: str(g && g.id, 40),
    type: GROUP_TYPES.includes(g && g.type) ? g.type : 'sermon',
    title: str(g && g.title, 200),
    songId: g && g.songId ? Number(g.songId) || null : null,
    built: str(g && g.built, 20),
    theme: str(g && g.theme, 40),
    size: Math.min(30, Math.max(0, Math.round(Number(g && g.size)) || 0)), // text size for the whole item; 0 = the theme's
    music: cleanMusic(g && g.music),
    loop: cleanLoop(g && g.loop),
    countdown: cleanCountdown(g && g.countdown),
    look: cleanLook(g && g.look), // a background (or other look) for every slide of the item
    notes: str(g && g.notes, 2000),
    slides: Array.isArray(g && g.slides) ? g.slides.slice(0, 500).map((s) => ({
      id: str(s && s.id, 40), text: str(s && s.text, 4000),
      kind: str(s && s.kind, 20), label: str(s && s.label, 60), ref: str(s && s.ref, 240), cue: str(s && s.cue, 120),
      media: cleanSlideMedia(s && s.media),
      box: cleanBox(s && s.box), // where the words sit on this slide (percent of the screen); null = the theme's
      theme: str(s && s.theme, 40), // a theme for this slide only; '' = the item's
      music: cleanMusic(s && s.music), // music that starts on this slide
      look: cleanLook(s && s.look), // this slide's own look (font, colour, background…) laid over its theme
      size: Math.min(30, Math.max(0, Math.round(Number(s && s.size)) || 0)), // text size for this slide only (percent of screen height); 0 = the theme's
      from: dateStr(s && s.from), to: dateStr(s && s.to),
    })) : [],
  }));
}

const cleanArrangement = (a, n) => (Array.isArray(a) && a.length <= 200 ? a.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < n) : []);
const cleanPerSlide = (v) => { const n = Math.round(Number(v)); return n >= 1 && n <= 12 ? n : 4; };
function cleanSections(sections) {
  if (!Array.isArray(sections) || sections.length > 200) return null;
  return sections.map((s) => ({ kind: str(s && s.kind, 20) || 'verse', label: str(s && s.label, 60), text: str(s && s.text, 4000) }));
}

module.exports = { cleanArrangement, cleanPerSlide, cleanSections, cleanGroups, FILE_RE, GROUP_TYPES, str };
