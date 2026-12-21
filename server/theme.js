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
    type: t.type === 'solid' ? 'solid' : 'gradient',
    c1: color(t.c1, '#0a1e3d'), c2: color(t.c2, '#0e4a63'),
    angle: Math.round(num(t.angle, 0, 360, 135)),
    color: color(t.color, '#ffffff'),
    font: FONTS.includes(t.font) || /^gf:[A-Za-z0-9][A-Za-z0-9 ]{1,58}[A-Za-z0-9]$/.test(t.font || '') ? t.font : 'system',
    weight: [300, 400, 600, 700, 800].includes(Number(t.weight)) ? Number(t.weight) : 600,
    uppercase: !!t.uppercase,
    align: ['left', 'center', 'right'].includes(t.align) ? t.align : 'center',
    valign: ['top', 'middle', 'bottom'].includes(t.valign) ? t.valign : 'middle',
    shadow: t.shadow !== false,
    margin: Math.round(num(t.margin, 2, 20, 6)),
  };
}

module.exports = { cleanTheme, FONTS };
