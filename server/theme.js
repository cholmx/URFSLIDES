'use strict';
// Validation for user-editable themes (stored as JSON, rendered on every output).
const FONTS = ['system', 'serif', 'bold', 'light'];
const COLOR = /^#[0-9a-fA-F]{6}$/;
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

function cleanTheme(t) {
  if (!t || typeof t !== 'object') return null;
  const name = typeof t.name === 'string' ? t.name.trim().slice(0, 60) : '';
  if (!name) return null;
  const color = (v, d) => (typeof v === 'string' && COLOR.test(v) ? v : d);
  return {
    name,
    type: ['solid', 'image', 'video'].includes(t.type) ? t.type : 'gradient',
    video: typeof t.video === 'string' && /^[a-f0-9]{64}\.(mp4|webm)$/.test(t.video) ? t.video : '',
    image: typeof t.image === 'string' && /^[a-f0-9]{64}\.(jpg|png|gif|webp)$/.test(t.image) ? t.image : '',
    dim: Math.round(num(t.dim, 0, 85, 35)),
    c1: color(t.c1, '#0a1e3d'), c2: color(t.c2, '#0e4a63'),
    angle: Math.round(num(t.angle, 0, 360, 135)),
    color: color(t.color, '#ffffff'),
    font: FONTS.includes(t.font) || /^gf:[A-Za-z0-9][A-Za-z0-9 ]{1,58}[A-Za-z0-9]$/.test(t.font || '') ? t.font : 'system',
    weight: [300, 400, 600, 700, 800].includes(Number(t.weight)) ? Number(t.weight) : 600,
    uppercase: !!t.uppercase,
    align: ['left', 'center', 'right'].includes(t.align) ? t.align : 'center',
    valign: ['top', 'middle', 'bottom'].includes(t.valign) ? t.valign : 'middle',
    shadow: t.shadow !== false,
    base: typeof t.base === 'string' && /^preset:[a-z]{2,20}$/.test(t.base) ? t.base : '', // set when this stands in for a built-in preset (an edited or deleted preset)
    hidden: t.hidden === true,
    margin: (() => { const m = Math.round(num(t.margin, 2, 30, 20)); return m >= 10 ? m : 20; })(),
    size: Math.round(num(t.size, 0, 30, 0)), // biggest text, as a percent of the screen height; 0 = as large as fits
  };
}

module.exports = { cleanTheme, FONTS };
