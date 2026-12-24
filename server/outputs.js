'use strict';
// Validation of output (screen) settings. Everything here ends up in the output page, so keep it strict.
const KINDS = ['main', 'stream', 'stage'];
const RATIOS = ['16:9', '16:10', '4:3'];
const POS = ['top', 'middle', 'bottom'];
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
const pick = (v, list, d) => (list.includes(v) ? v : d);

const DEFAULTS = { kind: 'main', ratio: '16:9', transparent: false, pos: 'bottom', band: 34, inset: 6, width: 88, bg: '#000000', bgOpacity: 0, bgPad: 2, font: '', color: '' };

function cleanConfig(c, prev = {}) {
  c = { ...DEFAULTS, ...prev, ...(c && typeof c === 'object' ? c : {}) };
  const kind = pick(c.kind, KINDS, 'main');
  return {
    kind,
    ratio: pick(c.ratio, RATIOS, '16:9'),
    transparent: kind === 'stream' ? !!c.transparent : false, // only the stream/overflow output can be see-through
    pos: pick(c.pos, POS, 'bottom'),
    band: num(c.band, 15, 100, 34),   // height of the text area, % of the screen
    inset: num(c.inset, 0, 30, 6),    // gap from the top/bottom edge, %
    width: num(c.width, 40, 100, 88), // width of the text area, %
    bg: typeof c.bg === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.bg) ? c.bg.toLowerCase() : '#000000', // colour of the bar behind the words (stream output)
    bgOpacity: kind === 'stream' ? num(c.bgOpacity, 0, 100, 0) : 0, // 0 = no bar
    bgPad: num(c.bgPad, 0, 8, 2), // space between the words and the edge of the bar, % of the screen height
    font: kind === 'stream' && (['system', 'serif', 'bold', 'light'].includes(c.font) || /^gf:[A-Za-z0-9][A-Za-z0-9 ]{1,58}[A-Za-z0-9]$/.test(c.font || '')) ? c.font : '', // the overlay's own font ('' = whatever the slide uses)
    color: kind === 'stream' && typeof c.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color.toLowerCase() : '', // the overlay's own text colour ('' = the slide's)
    fade: 350, // one quick cross-fade between slides, everywhere (not a setting)
    mirrorOf: Number.isInteger(Number(c.mirrorOf)) && Number(c.mirrorOf) > 0 ? Number(c.mirrorOf) : 0, // follows another output's layout (a backup screen)
    audio: c.audio === undefined ? kind === 'main' : !!c.audio, // stream/stage stay silent unless asked
  };
}
const cleanName = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, 60) : '');

// Presets for the stream overlay: where the text sits so the video shows through.
const PRESETS = {
  'lower-third': { pos: 'bottom', band: 30, inset: 6, width: 88 },
  'lower-wide': { pos: 'bottom', band: 24, inset: 4, width: 96 },
  'top-banner': { pos: 'top', band: 24, inset: 5, width: 92 },
  'upper-third': { pos: 'top', band: 34, inset: 6, width: 88 },
  'full': { pos: 'middle', band: 80, inset: 6, width: 88 },
};
module.exports = { cleanConfig, cleanName, DEFAULTS, PRESETS, KINDS, RATIOS };
