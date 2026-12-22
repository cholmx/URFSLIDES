'use strict';
// Identify uploads by their first bytes. Pure functions, shared by the Node server and the browser.
const MB = 1024 * 1024;
const LIMITS = { image: 30 * MB, audio: 150 * MB, video: (Number(typeof process !== 'undefined' && process.env && process.env.MAX_VIDEO_MB) || 1024) * MB };
const MIME = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac' };
const FILE_RE = /^[a-f0-9]{64}\.(jpg|png|gif|webp|mp4|webm|mov|mp3|m4a|ogg|wav|flac)$/;

/** Identify a file by its first bytes. Only formats that browsers can play; no SVG (it can carry scripts). */
function sniff(b) {
  if (!b || b.length < 12) return null;
  const ascii = (s, e) => String.fromCharCode(...b.subarray(s, e));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: 'image', ext: 'jpg' };
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return { type: 'image', ext: 'png' };
  if (ascii(0, 4) === 'GIF8') return { type: 'image', ext: 'gif' };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { type: 'image', ext: 'webp' };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return { type: 'audio', ext: 'wav' };
  if (ascii(4, 8) === 'ftyp') { const brand = ascii(8, 12); if (brand === 'M4A ') return { type: 'audio', ext: 'm4a' }; return { type: 'video', ext: brand === 'qt  ' ? 'mov' : 'mp4' }; }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { type: 'video', ext: 'webm' };
  if (ascii(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return { type: 'audio', ext: 'mp3' };
  if (ascii(0, 4) === 'OggS') return { type: 'audio', ext: 'ogg' };
  if (ascii(0, 4) === 'fLaC') return { type: 'audio', ext: 'flac' };
  return null;
}
const cleanName = (n) => String(n || 'Untitled').split(/[\\/]/).pop().replace(/[\u0000-\u001f<>"]/g, '').trim().slice(0, 120) || 'Untitled';
module.exports = { sniff, MB, LIMITS, MIME, FILE_RE, cleanName };
