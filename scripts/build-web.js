#!/usr/bin/env node
'use strict';
// Builds server/data/web.json.gz from the official eBible.org USFX download of the
// World English Bible (public domain):  https://ebible.org/Scriptures/engwebp_usfx.zip
// Usage: node scripts/build-web.js path/to/engwebp_usfx.xml
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const BOOKS = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');

function parseBook(xml) {
  const chapters = []; // chapters[c-1][v-1] = text
  let c = 0, v = 0, open = false, buf = '';
  const flush = () => { if (open && c && v) { const t = buf.replace(/\s+/g, ' ').trim(); (chapters[c - 1] = chapters[c - 1] || [])[v - 1] = ((chapters[c - 1] || [])[v - 1] ? chapters[c - 1][v - 1] + ' ' : '') + t; } buf = ''; };
  const re = /<c id="(\d+)"\s*\/>|<v id="(\d+)[^"]*"[^>]*\/>|<ve\s*\/>|<f[ >][\s\S]*?<\/f>|<x[ >][\s\S]*?<\/x>|<(?:s|d|ms|mr|r|sp|cl|cd|h|toc|id|ide)\b[^>]*>[\s\S]*?<\/(?:s|d|ms|mr|r|sp|cl|cd|h|toc|id|ide)>|<q\b[^>]*\/>|<b\s*\/>|<[^>]+>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[1]) { flush(); open = false; c = Number(m[1]); v = 0; }
    else if (m[2]) { flush(); v = Number(m[2]); open = true; }
    else if (m[0].startsWith('<ve')) { flush(); open = false; }
    else if (m[0].startsWith('<q ') && m[0].endsWith('/>')) { if (open) buf += ' '; }
    else if (m[3] !== undefined) { if (open) buf += m[3]; }
  }
  flush();
  for (let i = 0; i < chapters.length; i++) chapters[i] = Array.from(chapters[i] || [], (t) => t || '');
  return chapters;
}

function decode(s) { return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))); }

if (require.main === module) {
  const src = process.argv[2];
  if (!src) { console.error('usage: node scripts/build-web.js engwebp_usfx.xml'); process.exit(1); }
  const xml = fs.readFileSync(src, 'utf8');
  const out = { abbr: 'WEB', name: 'World English Bible', license: 'Public Domain (eBible.org). "World English Bible" is a trademark of eBible.org.', books: [] };
  for (const id of BOOKS) {
    const m = new RegExp(`<book id="${id}">([\\s\\S]*?)</book>`).exec(xml);
    if (!m) throw new Error('missing book ' + id);
    out.books.push(parseBook(m[1]).map((ch) => ch.map(decode)));
  }
  const dest = path.join(__dirname, '..', 'server', 'data', 'web.json.gz');
  fs.writeFileSync(dest, zlib.gzipSync(JSON.stringify(out), { level: 9 }));
  const verses = out.books.reduce((a, b) => a + b.reduce((x, ch) => x + ch.filter(Boolean).length, 0), 0);
  console.log(`wrote ${dest}: ${out.books.length} books, ${verses} verses, ${fs.statSync(dest).size} bytes`);
}
module.exports = { parseBook, BOOKS };
