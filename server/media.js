'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const { sniff, MB, LIMITS, MIME, FILE_RE, cleanName } = require('./sniff');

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

module.exports = { sniff, saveUpload, UploadError, FILE_RE, MIME, LIMITS, cleanName };
