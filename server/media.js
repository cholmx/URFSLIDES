'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const MB = 1024 * 1024;
const LIMITS = { image: 30 * MB, audio: 150 * MB, video: (Number(process.env.MAX_VIDEO_MB) || 1024) * MB };
const MIME = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac' };
const FILE_RE = /^[a-f0-9]{64}\.(jpg|png|gif|webp|mp4|webm|mov|mp3|m4a|ogg|wav|flac)$/;

/** Identify a file by its first bytes. Only formats that browsers can play; no SVG (it can carry scripts). */
function sniff(b) {
  if (b.length < 12) return null;
  const ascii = (s, e) => b.toString('latin1', s, e);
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

class UploadError extends Error { constructor(status, message) { super(message); this.status = status; } }

/** Stream a request body to disk (never buffered in memory), identify it, and store it under its content hash. */
async function saveUpload(req, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, '.upload-' + crypto.randomBytes(8).toString('hex'));
  const hash = crypto.createHash('sha256'); let size = 0; const cap = Math.max(...Object.values(LIMITS));
  const meter = new Transform({ transform(chunk, _enc, cb) { size += chunk.length; if (size > cap) return cb(new UploadError(413, 'That file is too large.')); hash.update(chunk); cb(null, chunk); } });
  try {
    await pipeline(req, meter, fs.createWriteStream(tmp));
    const fd = fs.openSync(tmp, 'r'); const head = Buffer.alloc(32); fs.readSync(fd, head, 0, 32, 0); fs.closeSync(fd);
    const kind = sniff(head.subarray(0, Math.min(32, size)));
    if (!kind) throw new UploadError(415, 'Unsupported file. Use JPG, PNG, GIF, WebP, MP4, WebM, MP3, M4A, OGG, WAV or FLAC.');
    if (size > LIMITS[kind.type]) throw new UploadError(413, `${kind.type[0].toUpperCase() + kind.type.slice(1)} files can be up to ${Math.round(LIMITS[kind.type] / MB)} MB.`);
    const file = `${hash.digest('hex')}.${kind.ext}`;
    const dest = path.join(dir, file);
    if (fs.existsSync(dest)) fs.rmSync(tmp); else fs.renameSync(tmp, dest);
    return { file, type: kind.type, size };
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    if (e instanceof UploadError) throw e;
    if (e && (e.code === 'ERR_STREAM_PREMATURE_CLOSE' || e.code === 'ECONNRESET')) throw new UploadError(400, 'The upload was interrupted.');
    throw e;
  }
}

const cleanName = (n) => String(n || 'Untitled').split(/[\\/]/).pop().replace(/[\u0000-\u001f<>"]/g, '').trim().slice(0, 120) || 'Untitled';
module.exports = { sniff, saveUpload, UploadError, FILE_RE, MIME, LIMITS, cleanName };
