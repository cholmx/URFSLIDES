'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { BOOKS, bookName, findBook, parseReference, ALIAS } = require('./bible-core');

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
