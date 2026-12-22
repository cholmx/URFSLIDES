'use strict';
// Parsers that turn a Bible file into rows of [book 1..66, chapter, verse, text].
const { findBook, BOOKS } = require('./bible-core');

const OSIS = 'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'.split(' ');
OSIS.splice(34, 1); // the duplicate "Nah" above keeps the literal short; remove it
const osisBook = (code) => { const i = OSIS.findIndex((x) => x.toLowerCase() === code.toLowerCase()); return i >= 0 ? i + 1 : findBook(code); };

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
const clean = (s) => decode(String(s).replace(/<(?:note|rf|RF|FI|Fi|fi)\b[\s\S]*?<\/(?:note|rf|RF|FI|Fi|fi)>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

function fromJson(text) {
  const data = JSON.parse(text);
  const rows = [];
  const books = Array.isArray(data) ? null : (data.books || data.Books || data);
  if (Array.isArray(data) && data.length && data[0] && typeof data[0] === 'object' && ('verse' in data[0] || 'Verse' in data[0])) {
    for (const r of data) rows.push([bookRef(r.book ?? r.Book ?? r.book_name ?? r.bookName), +(r.chapter ?? r.Chapter), +(r.verse ?? r.Verse), clean(r.text ?? r.Text ?? '')]);
    return rows;
  }
  (Array.isArray(books) ? books : Object.values(books || {})).forEach((b, bi) => {
    const n = (b && typeof b === 'object' && !Array.isArray(b) && (b.name || b.book || b.abbrev)) ? bookRef(b.name || b.book || b.abbrev) : bi + 1;
    const chapters = Array.isArray(b) ? b : (b.chapters || []);
    chapters.forEach((ch, ci) => {
      const cn = (ch && !Array.isArray(ch) && ch.chapter) ? +ch.chapter : ci + 1;
      const verses = Array.isArray(ch) ? ch : (ch.verses || []);
      verses.forEach((v, vi) => {
        if (v && typeof v === 'object') rows.push([n, cn, +(v.verse ?? v.number ?? vi + 1), clean(v.text ?? '')]);
        else if (v) rows.push([n, cn, vi + 1, clean(v)]);
      });
    });
  });
  return rows;
}
const bookRef = (b) => (typeof b === 'number' || /^\d+$/.test(String(b))) ? Number(b) : findBook(String(b));

function fromCsv(text) {
  const rows = []; const lines = text.replace(/\r\n?/g, '\n').split('\n');
  for (const line of lines) {
    if (!line.trim()) continue;
    const cells = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',' || ch === '\t') { cells.push(cur); cur = ''; } else cur += ch;
    }
    cells.push(cur);
    if (cells.length < 4) continue;
    const [b, c, v, ...t] = cells; if (!/^\d+$/.test(c.trim()) || !/^\d+$/.test(v.trim())) continue; // header row
    rows.push([bookRef(b.trim()), +c, +v, clean(t.join(','))]);
  }
  return rows;
}

function fromText(text) {
  const rows = []; let curBook = 0;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim(); if (!line) continue;
    let m = /^(.+?)\s+(\d+):(\d+)\s*[|\t:.-]?\s+(.+)$/.exec(line);          // "Genesis 1:1 In the beginning…"
    if (m) { const b = findBook(m[1]); if (b) { curBook = b; rows.push([b, +m[2], +m[3], clean(m[4])]); continue; } }
    m = /^(\d+):(\d+)\s+(.+)$/.exec(line);                                   // "1:1 In the beginning…" under a book heading
    if (m && curBook) { rows.push([curBook, +m[1], +m[2], clean(m[3])]); continue; }
    const b = findBook(line.replace(/^[#\s]+/, '')); if (b && line.length < 40) curBook = b;
  }
  return rows;
}

function fromZefania(text) {
  const rows = []; const re = /<BIBLEBOOK\b([^>]*)>([\s\S]*?)<\/BIBLEBOOK>/gi; let m;
  while ((m = re.exec(text))) {
    const attrs = m[1]; const num = /bnumber="(\d+)"/i.exec(attrs); const nm = /bname="([^"]*)"/i.exec(attrs);
    const b = (num && +num[1] >= 1 && +num[1] <= 66) ? +num[1] : (nm ? findBook(decode(nm[1])) : 0); if (!b) continue;
    const cre = /<CHAPTER\b[^>]*cnumber="(\d+)"[^>]*>([\s\S]*?)<\/CHAPTER>/gi; let c;
    while ((c = cre.exec(m[2]))) {
      const vre = /<VERS\b[^>]*vnumber="(\d+)"[^>]*>([\s\S]*?)<\/VERS>/gi; let v;
      while ((v = vre.exec(c[2]))) rows.push([b, +c[1], +v[1], clean(v[2])]);
    }
  }
  return rows;
}

function fromOsis(text) {
  const rows = [];
  let m; const re1 = /<verse\b[^>]*osisID="([^"]+)"[^>]*>([\s\S]*?)<\/verse>/gi;   // container form
  while ((m = re1.exec(text))) pushOsis(rows, m[1], m[2]);
  if (rows.length) return rows;
  const re2 = /<verse\b[^>]*sID="([^"]+)"[^>]*\/>([\s\S]*?)<verse\b[^>]*eID="[^"]*"[^>]*\/>/gi; // milestone form
  while ((m = re2.exec(text))) pushOsis(rows, m[1], m[2]);
  return rows;
}
function pushOsis(rows, id, body) {
  const m = /^([1-3]?[A-Za-z]+)\.(\d+)\.(\d+)/.exec(id.split(/\s/)[0]); if (!m) return;
  const b = osisBook(m[1]); if (b) rows.push([b, +m[2], +m[3], clean(body)]);
}

function detect(text, filename = '') {
  const head = text.slice(0, 2000);
  if (/<XMLBIBLE/i.test(head) || /<BIBLEBOOK/i.test(text.slice(0, 20000))) return 'zefania';
  if (/<osis\b/i.test(head) || /<verse\b[^>]*osisID/i.test(text.slice(0, 50000))) return 'osis';
  if (/^\s*[[{]/.test(head) || /\.json$/i.test(filename)) return 'json';
  if (/\.csv$/i.test(filename) || /^\s*"?[A-Za-z0-9 ]+"?,\d+,\d+,/m.test(head)) return 'csv';
  return 'text';
}

/** Returns { format, rows } with invalid rows removed. */
function parseBible(text, filename) {
  const format = detect(text, filename);
  const rows = ({ zefania: fromZefania, osis: fromOsis, json: fromJson, csv: fromCsv, text: fromText })[format](text);
  const seen = new Set(); const good = [];
  for (const r of rows) {
    const [b, c, v, t] = r;
    if (!(b >= 1 && b <= 66) || !(c >= 1 && c <= 200) || !(v >= 1 && v <= 400) || !t) continue;
    const k = b * 1e8 + c * 1e4 + v; if (seen.has(k)) continue; seen.add(k); good.push(r);
  }
  return { format, rows: good };
}

module.exports = { parseBible, detect, BOOKS };
