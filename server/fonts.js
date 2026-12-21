'use strict';
// Import a font family from Google Fonts: download the WOFF2 files once, store them
// with the church's data, and serve them locally (works offline, no live calls to Google).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const CSS_HOST = 'https://fonts.googleapis.com/css2';
const FILE_HOST = 'https://fonts.gstatic.com/';
const FAMILY_RE = /^[A-Za-z0-9][A-Za-z0-9 ]{1,58}[A-Za-z0-9]$/;
const SUBSETS = new Set(['latin', 'latin-ext', 'cyrillic', 'greek', 'vietnamese']);
const WEIGHT_TRIES = ['300;400;600;700;800', '400;700', '400'];
const MAX_FILES = 40, MAX_FILE_BYTES = 1.5 * 1024 * 1024, TIMEOUT_MS = 20000;
// A modern browser UA makes Google return WOFF2 files.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

class FontError extends Error { constructor(status, message) { super(message); this.status = status; } }

const validFamily = (f) => typeof f === 'string' && FAMILY_RE.test(f.trim());

async function getText(fetchImpl, url) {
  const res = await fetchImpl(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  return res;
}

function parseFaces(css) {
  const faces = [];
  const re = /\/\*\s*([a-z-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const body = m[2];
    const get = (k) => { const x = new RegExp(k + '\\s*:\\s*([^;]+);').exec(body); return x ? x[1].trim() : ''; };
    const url = /url\((https:\/\/[^)]+?\.woff2)\)/.exec(body);
    if (!url || !url[1].startsWith(FILE_HOST)) continue; // never fetch from anywhere else
    faces.push({ subset: m[1], style: get('font-style') || 'normal', weight: get('font-weight') || '400', range: get('unicode-range'), url: url[1] });
  }
  return faces;
}

async function importGoogleFont(family, { dir, fetchImpl = fetch }) {
  family = String(family || '').trim().replace(/\s+/g, ' ');
  if (!validFamily(family)) throw new FontError(400, 'Enter a font name exactly as it appears on fonts.google.com, for example “Montserrat”.');
  let css = null;
  try {
    for (const w of WEIGHT_TRIES) {
      const res = await getText(fetchImpl, `${CSS_HOST}?family=${encodeURIComponent(family).replace(/%20/g, '+')}:wght@${w}&display=swap`);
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
  const rules = faces.map((f) => `@font-face{font-family:"${family}";font-style:${f.style};font-weight:${f.weight};font-display:swap;src:url(/fonts/${local.get(f.url)}) format("woff2");${f.range ? 'unicode-range:' + f.range + ';' : ''}}`).join('\n');
  return { family, css: rules, files: [...local.values()] };
}

const FILE_RE = /^[a-f0-9]{32}\.woff2$/;
module.exports = { importGoogleFont, parseFaces, validFamily, FontError, FILE_RE };
