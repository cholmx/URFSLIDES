'use strict';
// Parsing of Google Fonts stylesheets. Pure functions, shared by the Node server and the browser.
const CSS_HOST = 'https://fonts.googleapis.com/css2';
const FILE_HOST = 'https://fonts.gstatic.com/';
const FAMILY_RE = /^[A-Za-z0-9][A-Za-z0-9 ]{1,58}[A-Za-z0-9]$/;
const SUBSETS = new Set(['latin', 'latin-ext', 'cyrillic', 'greek', 'vietnamese']);
const WEIGHT_TRIES = ['300;400;600;700;800', '400;700', '400'];
const MAX_FILES = 40, MAX_FILE_BYTES = 1.5 * 1024 * 1024, TIMEOUT_MS = 20000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

const validFamily = (f) => typeof f === 'string' && FAMILY_RE.test(f.trim());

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

/** @font-face rules for the downloaded files. `urlFor(face)` gives the address each file is served from. */
function buildRules(family, faces, urlFor) {
  return faces.map((f) => `@font-face{font-family:"${family}";font-style:${f.style};font-weight:${f.weight};font-display:swap;src:url(${urlFor(f)}) format("woff2");${f.range ? 'unicode-range:' + f.range + ';' : ''}}`).join('\n');
}
const cssUrl = (family, w) => `${CSS_HOST}?family=${encodeURIComponent(family).replace(/%20/g, '+')}:wght@${w}&display=swap`;
module.exports = { CSS_HOST, FILE_HOST, FAMILY_RE, SUBSETS, WEIGHT_TRIES, MAX_FILES, MAX_FILE_BYTES, TIMEOUT_MS, UA, validFamily, parseFaces, buildRules, cssUrl };
