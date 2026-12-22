'use strict';
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

function addColumn(db, table, col, def) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}

function openDb(file, { seedBible = true } = {}) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS church (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL DEFAULT 'My Church',
      timezone TEXT NOT NULL DEFAULT 'UTC'
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      salt TEXT NOT NULL,
      pass_hash TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS songs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      ccli TEXT NOT NULL DEFAULT '',
      copyright TEXT NOT NULL DEFAULT '',
      lyrics TEXT NOT NULL DEFAULT '',
      sections TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      date TEXT NOT NULL DEFAULT '',
      groups TEXT NOT NULL DEFAULT '[]',
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_by INTEGER
    );
    CREATE TABLE IF NOT EXISTS service_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      title TEXT NOT NULL,
      groups TEXT NOT NULL,
      saved_by INTEGER,
      saved_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS outputs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      ratio TEXT NOT NULL DEFAULT '16:9',
      background TEXT NOT NULL DEFAULT 'opaque'
    );
    CREATE TABLE IF NOT EXISTS service_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      groups TEXT NOT NULL DEFAULT '[]',
      theme TEXT NOT NULL DEFAULT '',
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      item TEXT NOT NULL DEFAULT '',
      at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS themes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS fonts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      family TEXT NOT NULL UNIQUE,
      css TEXT NOT NULL,
      files TEXT NOT NULL DEFAULT '[]',
      added_by INTEGER,
      added_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS bible_translations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      abbr TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      license TEXT NOT NULL DEFAULT '',
      builtin INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS bible_verses (
      tid INTEGER NOT NULL REFERENCES bible_translations(id) ON DELETE CASCADE,
      book INTEGER NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL, text TEXT NOT NULL,
      PRIMARY KEY (tid, book, chapter, verse)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS media (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      file TEXT NOT NULL UNIQUE,
      size INTEGER NOT NULL,
      added_by INTEGER,
      added_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT OR IGNORE INTO church (id) VALUES (1);
  `);
  // Migrations (phase 2): themes, song arrangements
  addColumn(db, 'church', 'default_theme', "TEXT NOT NULL DEFAULT 'preset:midnight'");
  addColumn(db, 'church', 'remote_token', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'services', 'theme', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'services', 'time', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'songs', 'arrangement', "TEXT NOT NULL DEFAULT '[]'");
  addColumn(db, 'songs', 'per_slide', 'INTEGER NOT NULL DEFAULT 4');
  addColumn(db, 'outputs', 'config', "TEXT NOT NULL DEFAULT '{}'");
  if (!db.prepare('SELECT 1 FROM outputs LIMIT 1').get()) {
    db.prepare('INSERT INTO outputs (name, token) VALUES (?, ?)')
      .run('Main projector', crypto.randomBytes(18).toString('hex'));
  }
  if (seedBible) require('./bible').seedWeb(db);
  return db;
}

module.exports = { openDb };
