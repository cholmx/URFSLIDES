'use strict';
// Import a font family from Google Fonts: download the WOFF2 files once, store them
// with the church's data, and serve them locally (works offline, no live calls to Google).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { CSS_HOST, FILE_HOST, FAMILY_RE, SUBSETS, WEIGHT_TRIES, MAX_FILES, MAX_FILE_BYTES, TIMEOUT_MS, UA, validFamily, parseFaces, buildRules, cssUrl } = require('./fontcss');

class FontError extends Error { constructor(status, message) { super(message); this.status = status; } }

async function getText(fetchImpl, url) {
  const res = await fetchImpl(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  return res;
}

async function importGoogleFont(family, { dir, fetchImpl = fetch }) {
  family = String(family || '').trim().replace(/\s+/g, ' ');
  if (!validFamily(family)) throw new FontError(400, 'Enter a font name exactly as it appears on fonts.google.com, for example “Montserrat”.');
  let css = null;
  try {
    for (const w of WEIGHT_TRIES) {
      const res = await getText(fetchImpl, cssUrl(family, w));
      if (res.ok) { css = await res.text(); break; }
      if (res.status !== 400) { if (res.status === 404) break; throw new FontError(502, 'Google Fonts returned an error. Try again in a moment.'); }
    }
  } catch (e) {
    if (e instanceof FontError) throw e;
    throw new FontError(502, 'Could not reach Google Fonts. Check the internet connection and try again.');
  }
  if (!css) throw new FontError(404, `“${family}” was not found on Google Fonts. Check the spelling and capitalization.`);

  const faces = parseFaces(css).filter((f) => SUBSETS.has(f.subset));
  if (!faces.length) throw new FontError(404, `No usable font files were found for “${family}”.`);
  const urls = [...new Set(faces.map((f) => f.url))];
  if (urls.length > MAX_FILES) throw new FontError(400, 'This font has too many files to import.');

  fs.mkdirSync(dir, { recursive: true });
  const local = new Map();
  try {
    for (const url of urls) {
      const res = await getText(fetchImpl, url);
      if (!res.ok) throw new FontError(502, 'A font file could not be downloaded. Try again.');
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > MAX_FILE_BYTES) throw new FontError(502, 'A font file was an unexpected size.');
      if (buf.subarray(0, 4).toString('latin1') !== 'wOF2') throw new FontError(502, 'A downloaded file was not a valid font.');
      const name = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32) + '.woff2';
      fs.writeFileSync(path.join(dir, name), buf);
      local.set(url, name);
    }
  } catch (e) {
    if (e instanceof FontError) throw e;
    throw new FontError(502, 'Could not download the font files. Check the internet connection and try again.');
  }
  const rules = buildRules(family, faces, (x) => '/fonts/' + local.get(x.url));
  return { family, css: rules, files: [...local.values()] };
}

const FILE_RE = /^[a-f0-9]{32}\.woff2$/;
module.exports = { importGoogleFont, parseFaces, validFamily, FontError, FILE_RE };
