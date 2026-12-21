'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

// [display name, aliases...] — canonical order 1..66. Aliases are matched after removing spaces and periods.
const BOOKS = [
  ['Genesis', 'gen ge gn'], ['Exodus', 'exo ex exod'], ['Leviticus', 'lev le lv'], ['Numbers', 'num nu nm nb'], ['Deuteronomy', 'deut dt deu de'],
  ['Joshua', 'josh jos jsh'], ['Judges', 'judg jdg jg jdgs'], ['Ruth', 'ruth ru rth'], ['1 Samuel', '1sam 1sa 1sm'], ['2 Samuel', '2sam 2sa 2sm'],
  ['1 Kings', '1kgs 1ki 1k'], ['2 Kings', '2kgs 2ki 2k'], ['1 Chronicles', '1chron 1chr 1ch'], ['2 Chronicles', '2chron 2chr 2ch'], ['Ezra', 'ezr'],
  ['Nehemiah', 'neh ne'], ['Esther', 'esth est es'], ['Job', 'jb'], ['Psalms', 'psalm ps psa pss pslm psm'], ['Proverbs', 'prov pro prv pr'],
  ['Ecclesiastes', 'eccles eccl ecc ec qoh'], ['Song of Solomon', 'song sos songofsongs canticles'], ['Isaiah', 'isa is'], ['Jeremiah', 'jer je jr'], ['Lamentations', 'lam la'],
  ['Ezekiel', 'ezek eze ezk'], ['Daniel', 'dan da dn'], ['Hosea', 'hos ho'], ['Joel', 'jl'], ['Amos', 'am'],
  ['Obadiah', 'obad ob'], ['Jonah', 'jon jnh'], ['Micah', 'mic mc'], ['Nahum', 'nah na'], ['Habakkuk', 'hab hb'],
  ['Zephaniah', 'zeph zep zp'], ['Haggai', 'hag hg'], ['Zechariah', 'zech zec zc'], ['Malachi', 'mal ml'], ['Matthew', 'matt mat mt'],
  ['Mark', 'mrk mar mk mr'], ['Luke', 'luk lk'], ['John', 'joh jhn jn'], ['Acts', 'act ac'], ['Romans', 'rom ro rm'],
  ['1 Corinthians', '1cor 1co'], ['2 Corinthians', '2cor 2co'], ['Galatians', 'gal ga'], ['Ephesians', 'eph ephes'], ['Philippians', 'phil php'],
  ['Colossians', 'col'], ['1 Thessalonians', '1thess 1thes 1th'], ['2 Thessalonians', '2thess 2thes 2th'], ['1 Timothy', '1tim 1ti'], ['2 Timothy', '2tim 2ti'],
  ['Titus', 'tit'], ['Philemon', 'philem phm pm'], ['Hebrews', 'heb'], ['James', 'jas jm'], ['1 Peter', '1pet 1pe 1pt'],
  ['2 Peter', '2pet 2pe 2pt'], ['1 John', '1jn 1jo'], ['2 John', '2jn 2jo'], ['3 John', '3jn 3jo'], ['Jude', 'jud'], ['Revelation', 'rev re revelations'],
];
const SINGLE_CHAPTER = new Set([31, 57, 63, 64, 65]); // Obadiah, Philemon, 2 John, 3 John, Jude
const norm = (s) => s.toLowerCase().replace(/[\s.]/g, '');
const ALIAS = new Map();
BOOKS.forEach(([name, al], i) => { ALIAS.set(norm(name), i + 1); for (const a of al.split(' ')) ALIAS.set(a, i + 1); });
const bookName = (n) => (BOOKS[n - 1] || [])[0];

/** Book name or abbreviation -> 1..66 (or 0). Accepts "1 John", "I John", "First John", "1jn", unique prefixes ("revel"). */
function findBook(text) {
  let t = String(text || '').toLowerCase().replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(first|1st|i)\s*(?=[a-z])/, '1').replace(/^(second|2nd|ii)\s*(?=[a-z])/, '2').replace(/^(third|3rd|iii)\s*(?=[a-z])/, '3').replace(/^([1-3])\s+/, '$1');
  const key = t.replace(/\s/g, '');
  if (ALIAS.has(key)) return ALIAS.get(key);
  if (key.length >= 3) {
    const hits = new Set(); for (const [k, n] of ALIAS) if (k.startsWith(key)) hits.add(n);
    if (hits.size === 1) return [...hits][0];
  }
  return 0;
}

/**
 * "John 3:16-18", "Ps 23", "Gen 1:1-2:3", "Rom 8:1,5-7; 9:1", "Jude 5" ->
 * { book, ranges: [{c1,v1,c2,v2}] } (v2 = 9999 means "to the end of the chapter") or null.
 */
function parseReference(input) {
  const s = String(input || '').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  const m = /^((?:[1-3]|i{1,3}|first|second|third|1st|2nd|3rd)\s*\.?\s*)?([a-z][a-z .]*?)\s*(\d[\d:,;\s-]*)?$/i.exec(s);
  if (!m) return null;
  const book = findBook((m[1] || '') + m[2]);
  if (!book) return null;
  const rest = (m[3] || '').trim();
  if (!rest) return { book, ranges: [{ c1: 1, v1: 1, c2: 9999, v2: 9999 }] };
  const ranges = [];
  for (const part of rest.split(';')) {
    let cur = null; let first = true;
    for (let piece of part.split(',')) {
      piece = piece.replace(/\s/g, ''); if (!piece) continue;
      let x;
      if ((x = /^(\d+):(\d+)(?:-(?:(\d+):)?(\d+))?$/.exec(piece))) {
        const c1 = +x[1], v1 = +x[2], c2 = x[3] ? +x[3] : c1, v2 = x[4] ? +x[4] : v1;
        ranges.push({ c1, v1, c2, v2 }); cur = c2;
      } else if ((x = /^(\d+)(?:-(\d+))?$/.exec(piece))) {
        const a = +x[1], b = x[2] ? +x[2] : a;
        if (cur !== null) ranges.push({ c1: cur, v1: a, c2: cur, v2: b });
        else if (SINGLE_CHAPTER.has(book)) { ranges.push({ c1: 1, v1: a, c2: 1, v2: b }); cur = 1; }
        else { ranges.push({ c1: a, v1: 1, c2: b, v2: 9999 }); cur = null; }
      } else return null;
      first = false;
    }
    void first;
  }
  for (const r of ranges) if (r.c1 < 1 || r.c2 < r.c1 || (r.c1 === r.c2 && r.v2 < r.v1)) return null;
  return ranges.length ? { book, ranges } : null;
}

function getPassage(db, tid, ref, limit = 200) {
  const out = [];
  for (const r of ref.ranges) {
    const rows = db.prepare(`SELECT chapter AS c, verse AS v, text FROM bible_verses WHERE tid = ? AND book = ?
      AND (chapter > ? OR (chapter = ? AND verse >= ?)) AND (chapter < ? OR (chapter = ? AND verse <= ?)) ORDER BY chapter, verse LIMIT ?`)
      .all(tid, ref.book, r.c1, r.c1, r.v1, r.c2, r.c2, r.v2, limit);
    out.push(...rows.map((x) => ({ ...x })));
    if (out.length >= limit) break;
  }
  return out;
}

function search(db, tid, q, limit = 60) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter((w) => w.length >= 2).slice(0, 6);
  if (!words.length) return [];
  const like = words.map(() => "lower(text) LIKE ? ESCAPE '\\'").join(' AND ');
  const args = words.map((w) => '%' + w.replace(/[\\%_]/g, '\\$&') + '%');
  return db.prepare(`SELECT book, chapter AS c, verse AS v, text FROM bible_verses WHERE tid = ? AND ${like} ORDER BY book, chapter, verse LIMIT ?`)
    .all(tid, ...args, limit).map((r) => ({ ...r, bookName: bookName(r.book) }));
}

function insertVerses(db, tid, rows) {
  const ins = db.prepare('INSERT OR REPLACE INTO bible_verses (tid, book, chapter, verse, text) VALUES (?, ?, ?, ?, ?)');
  db.exec('BEGIN');
  try { for (const [b, c, v, t] of rows) ins.run(tid, b, c, v, t); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
}

/** Seed the bundled World English Bible on first run. */
function seedWeb(db) {
  if (db.prepare("SELECT 1 FROM bible_translations WHERE abbr = 'WEB'").get()) return;
  const file = path.join(__dirname, 'data', 'web.json.gz');
  if (!fs.existsSync(file)) return;
  const web = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
  const r = db.prepare('INSERT INTO bible_translations (abbr, name, license, builtin) VALUES (?, ?, ?, 1)').run(web.abbr, web.name, web.license);
  const rows = [];
  web.books.forEach((ch, bi) => ch.forEach((vs, ci) => vs.forEach((t, vi) => { if (t) rows.push([bi + 1, ci + 1, vi + 1, t]); })));
  insertVerses(db, Number(r.lastInsertRowid), rows);
}

module.exports = { BOOKS, bookName, findBook, parseReference, getPassage, search, insertVerses, seedWeb, ALIAS };
