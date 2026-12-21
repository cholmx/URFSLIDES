'use strict';
const express = require('express');
const cookieParser = require('cookie-parser');
const http = require('node:http');
const path = require('node:path');
const { WebSocketServer } = require('ws');
const { openDb } = require('./db');
const auth = require('./auth');
const { cleanTheme } = require('./theme');
const fonts = require('./fonts');
const bible = require('./bible');
const { parseBible } = require('./bible-import');
const mediaLib = require('./media');
const fs = require('node:fs');
const os = require('node:os');

const COOKIE = 'wp_session';
const MAX_GROUPS_JSON = 2 * 1024 * 1024;

function createApp(db, opts = {}) {
  const mediaDir = opts.mediaDir || path.join(os.tmpdir(), 'wp-media-' + process.pid);
  const fontDir = opts.fontDir || path.join(os.tmpdir(), 'wp-fonts-' + process.pid);
  const fetchImpl = opts.fetchImpl || fetch;
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  const smallJson = express.json({ limit: '3mb' }), bigJson = express.json({ limit: '25mb' });
  app.use((req, res, next) => (req.path === '/api/bible/import' ? bigJson : smallJson)(req, res, next));
  app.use(cookieParser());
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  const loginLimiter = auth.makeLimiter(8, 10 * 60 * 1000);
  const log = (userId, action, item = '') =>
    db.prepare('INSERT INTO activity (user_id, action, item) VALUES (?, ?, ?)').run(userId ?? null, action, item);

  const needsSetup = () => !db.prepare('SELECT 1 FROM users LIMIT 1').get();

  function setSessionCookie(req, res, userId) {
    const token = auth.createSession(db, userId);
    res.cookie(COOKIE, token, {
      httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 1000 * 60 * 60 * 24 * 30, path: '/',
    });
  }

  const requireUser = (req, res, next) => {
    const user = auth.userFromToken(db, req.cookies[COOKIE]);
    if (!user) return res.status(401).json({ error: 'Not signed in' });
    req.user = user;
    next();
  };
  const requireAdmin = (req, res, next) =>
    req.user.isAdmin ? next() : res.status(403).json({ error: 'Admin only' });

  const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

  // ---- status / auth ----
  app.get('/api/status', (req, res) => {
    const user = auth.userFromToken(db, req.cookies[COOKIE]);
    const c = db.prepare('SELECT name, timezone, default_theme FROM church WHERE id = 1').get();
    res.json({ needsSetup: needsSetup(), user, church: { name: c.name, timezone: c.timezone, defaultTheme: c.default_theme } });
  });

  app.post('/api/setup', (req, res) => {
    if (!needsSetup()) return res.status(403).json({ error: 'Already set up' });
    const name = str(req.body.name), email = str(req.body.email).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const churchName = str(req.body.churchName) || 'My Church';
    if (!name || !validEmail(email)) return res.status(400).json({ error: 'Name and a valid email are required' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    const { salt, hash } = auth.hashPassword(password);
    const r = db.prepare('INSERT INTO users (name, email, salt, pass_hash, is_admin) VALUES (?, ?, ?, ?, 1)')
      .run(name, email, salt, hash);
    db.prepare('UPDATE church SET name = ? WHERE id = 1').run(churchName);
    setSessionCookie(req, res, Number(r.lastInsertRowid));
    log(Number(r.lastInsertRowid), 'setup', churchName);
    res.json({ ok: true });
  });

  app.post('/api/login', (req, res) => {
    const email = str(req.body.email).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const key = `${req.ip}|${email}`;
    if (!loginLimiter.check(key)) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
    const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    // Compute a hash even for unknown users to keep timing similar.
    const ok = u ? auth.verifyPassword(password, u.salt, u.pass_hash) : (auth.hashPassword(password), false);
    if (!ok) return res.status(401).json({ error: 'Incorrect email or password' });
    loginLimiter.reset(key);
    setSessionCookie(req, res, u.id);
    log(u.id, 'login');
    res.json({ ok: true });
  });

  app.post('/api/logout', (req, res) => {
    auth.destroySession(db, req.cookies[COOKIE]);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  // Imported fonts are public (the projector and stream pages have no login) and contain no private data.
  app.get('/fonts.css', (req, res) => {
    const css = db.prepare('SELECT css FROM fonts ORDER BY id').all().map((r) => r.css).join('\n');
    res.type('text/css').set('Cache-Control', 'no-cache').send(css);
  });
  app.get('/fonts/:file', (req, res) => {
    if (!fonts.FILE_RE.test(req.params.file)) return res.status(404).end();
    const f = path.join(fontDir, req.params.file);
    if (!fs.existsSync(f)) return res.status(404).end();
    res.type('font/woff2').set('Cache-Control', 'public, max-age=31536000, immutable').sendFile(f);
  });

  // Uploaded media is served publicly by its content hash (the projector page has no login). Supports Range for video.
  app.get('/media/:file', (req, res) => {
    if (!mediaLib.FILE_RE.test(req.params.file)) return res.status(404).end();
    const f = path.join(mediaDir, req.params.file);
    if (!fs.existsSync(f)) return res.status(404).end();
    res.type(mediaLib.MIME[req.params.file.split('.').pop()]).set('Cache-Control', 'public, max-age=31536000, immutable').sendFile(f);
  });

  app.use('/api', (req, res, next) => (req.path === '/status' || req.path.startsWith('/output-config/') ? next() : requireUser(req, res, next)));

  // ---- users (admin) ----
  app.get('/api/users', requireAdmin, (req, res) => {
    res.json(db.prepare('SELECT id, name, email, is_admin AS isAdmin, created_at AS createdAt FROM users ORDER BY id').all()
      .map((u) => ({ ...u, isAdmin: !!u.isAdmin })));
  });
  app.post('/api/users', requireAdmin, (req, res) => {
    const name = str(req.body.name), email = str(req.body.email).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!name || !validEmail(email)) return res.status(400).json({ error: 'Name and a valid email are required' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return res.status(409).json({ error: 'That email already has an account' });
    const { salt, hash } = auth.hashPassword(password);
    const r = db.prepare('INSERT INTO users (name, email, salt, pass_hash, is_admin) VALUES (?, ?, ?, ?, ?)')
      .run(name, email, salt, hash, req.body.isAdmin ? 1 : 0);
    log(req.user.id, 'user.create', email);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });
  app.post('/api/users/:id/password', requireAdmin, (req, res) => {
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    const { salt, hash } = auth.hashPassword(password);
    const r = db.prepare('UPDATE users SET salt = ?, pass_hash = ? WHERE id = ?').run(salt, hash, Number(req.params.id));
    if (!r.changes) return res.status(404).json({ error: 'No such user' });
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(Number(req.params.id));
    log(req.user.id, 'user.password', String(req.params.id));
    res.json({ ok: true });
  });
  app.post('/api/me/password', (req, res) => {
    const { current, password } = req.body || {};
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (!auth.verifyPassword(String(current || ''), u.salt, u.pass_hash)) return res.status(403).json({ error: 'Current password is incorrect' });
    const { salt, hash } = auth.hashPassword(password);
    db.prepare('UPDATE users SET salt = ?, pass_hash = ? WHERE id = ?').run(salt, hash, u.id);
    res.json({ ok: true });
  });

  // ---- church / outputs ----
  app.put('/api/church', requireUser, (req, res) => {
    if (req.body.name !== undefined) {
      if (!req.user.isAdmin) return res.status(403).json({ error: 'Admin only' });
      const name = str(req.body.name);
      if (!name) return res.status(400).json({ error: 'Name required' });
      db.prepare('UPDATE church SET name = ? WHERE id = 1').run(name);
    }
    if (req.body.defaultTheme !== undefined) {
      const t = str(req.body.defaultTheme, 40);
      if (!/^(preset:[a-z0-9-]+|custom:\d+)$/.test(t)) return res.status(400).json({ error: 'Bad theme' });
      db.prepare('UPDATE church SET default_theme = ? WHERE id = 1').run(t);
    }
    res.json({ ok: true });
  });

  // ---- themes (custom; presets ship with the app) ----
  const themeRow = (r) => ({ id: 'custom:' + r.id, ...JSON.parse(r.data), name: JSON.parse(r.data).name });
  app.get('/api/themes', (req, res) => res.json(db.prepare('SELECT * FROM themes ORDER BY id').all().map(themeRow)));
  app.post('/api/themes', (req, res) => {
    const t = cleanTheme(req.body);
    if (!t) return res.status(400).json({ error: 'A theme needs a name' });
    const r = db.prepare('INSERT INTO themes (name, data) VALUES (?, ?)').run(t.name, JSON.stringify(t));
    log(req.user.id, 'theme.create', t.name);
    res.status(201).json(themeRow(db.prepare('SELECT * FROM themes WHERE id = ?').get(r.lastInsertRowid)));
  });
  app.put('/api/themes/:id', (req, res) => {
    const t = cleanTheme(req.body);
    if (!t) return res.status(400).json({ error: 'A theme needs a name' });
    const r = db.prepare("UPDATE themes SET name = ?, data = ?, updated_at = datetime('now') WHERE id = ?").run(t.name, JSON.stringify(t), Number(req.params.id));
    if (!r.changes) return res.status(404).json({ error: 'No such theme' });
    log(req.user.id, 'theme.update', t.name);
    res.json(themeRow(db.prepare('SELECT * FROM themes WHERE id = ?').get(Number(req.params.id))));
  });
  app.delete('/api/themes/:id', (req, res) => {
    const key = 'custom:' + Number(req.params.id);
    db.prepare('DELETE FROM themes WHERE id = ?').run(Number(req.params.id));
    db.prepare("UPDATE church SET default_theme = 'preset:midnight' WHERE default_theme = ?").run(key);
    db.prepare("UPDATE services SET theme = '' WHERE theme = ?").run(key);
    log(req.user.id, 'theme.delete', key);
    res.json({ ok: true });
  });
  const outputs = require('./outputs');
  const bus = app.locals.bus = new (require('node:events'))();
  const outRow = (r) => ({ id: r.id, name: r.name, token: r.token, config: outputs.cleanConfig(JSON.parse(r.config || '{}'), { ratio: r.ratio, transparent: r.background === 'transparent' }) });
  const saveOut = (id, name, cfg) => db.prepare('UPDATE outputs SET name = ?, config = ?, ratio = ?, background = ? WHERE id = ?').run(name, JSON.stringify(cfg), cfg.ratio, cfg.transparent ? 'transparent' : 'opaque', id);
  app.get('/api/outputs', requireUser, (req, res) => res.json(db.prepare('SELECT * FROM outputs ORDER BY id').all().map(outRow)));
  app.get('/api/outputs/status', requireUser, (req, res) => { // which outputs have a page open right now
    const live = (bus.liveStats && bus.liveStats()) || { outputs: {}, operators: 0 };
    res.json({ operators: live.operators, outputs: db.prepare('SELECT id, token FROM outputs').all().map((o) => ({ id: o.id, connected: live.outputs[o.token] || 0 })) });
  });
  app.get('/api/backup', requireUser, requireAdmin, (req, res) => {
    const rows = (sql) => db.prepare(sql).all();
    const out = {
      app: 'worship-presenter', exportedAt: new Date().toISOString(), church: rows('SELECT name, default_theme FROM church')[0],
      songs: rows('SELECT * FROM songs'), themes: rows('SELECT * FROM themes'),
      services: rows('SELECT * FROM services').map((r) => ({ ...r, groups: JSON.parse(r.groups) })),
      outputs: rows('SELECT id, name, ratio, background, config FROM outputs'), fonts: rows('SELECT family FROM fonts'),
      media: rows('SELECT name, type, file, size FROM media'),
    };
    res.setHeader('Content-Disposition', 'attachment; filename="presenter-backup-' + new Date().toISOString().slice(0, 10) + '.json"');
    log(req.user.id, 'backup.download', '');
    res.json(out);
  });
  // ---- phone remote: a private link that lets a phone drive the operator's screen ----
  const remoteToken = () => {
    let t = db.prepare('SELECT remote_token FROM church WHERE id = 1').get().remote_token;
    if (!t) { t = require('node:crypto').randomBytes(18).toString('hex'); db.prepare('UPDATE church SET remote_token = ? WHERE id = 1').run(t); }
    return t;
  };
  app.get('/api/remote', requireUser, (req, res) => {
    const live = (bus.liveStats && bus.liveStats()) || { remotes: 0, operators: 0 };
    res.json({ token: remoteToken(), connected: live.remotes || 0 });
  });
  app.post('/api/remote/regenerate', requireUser, (req, res) => {
    const old = remoteToken(); const t = require('node:crypto').randomBytes(18).toString('hex');
    db.prepare('UPDATE church SET remote_token = ? WHERE id = 1').run(t);
    bus.emit('revoke', old); log(req.user.id, 'remote.regenerate', '');
    res.json({ token: t, connected: 0 });
  });
  app.get('/api/output-presets', requireUser, (req, res) => res.json(outputs.PRESETS));
  // Public: the secret link (token) is the credential, same as the output page itself.
  app.get('/api/output-config/:token', (req, res) => {
    const r = db.prepare('SELECT * FROM outputs WHERE token = ?').get(String(req.params.token));
    if (!r) return res.status(404).json({ error: 'Unknown output' });
    const o = outRow(r); let config = o.config;
    if (config.mirrorOf) { // a backup output copies another output's layout
      const src = db.prepare('SELECT * FROM outputs WHERE id = ?').get(config.mirrorOf);
      if (src) { const sc = outRow(src).config; config = { ...sc, mirrorOf: config.mirrorOf, audio: config.audio }; }
    }
    res.json({ name: o.name, config });
  });
  app.post('/api/outputs', requireUser, (req, res) => {
    if (db.prepare('SELECT COUNT(*) AS n FROM outputs').get().n >= 12) return res.status(400).json({ error: 'Output limit reached.' });
    const name = outputs.cleanName(req.body.name) || 'New output';
    const cfg = outputs.cleanConfig(req.body.config);
    const r = db.prepare('INSERT INTO outputs (name, token) VALUES (?, ?)').run(name, require('node:crypto').randomBytes(18).toString('hex'));
    saveOut(Number(r.lastInsertRowid), name, cfg);
    log(req.user.id, 'output.create', name);
    res.status(201).json(outRow(db.prepare('SELECT * FROM outputs WHERE id = ?').get(r.lastInsertRowid)));
  });
  app.put('/api/outputs/:id', requireUser, (req, res) => {
    const r = db.prepare('SELECT * FROM outputs WHERE id = ?').get(Number(req.params.id));
    if (!r) return res.status(404).json({ error: 'No such output' });
    const prev = outRow(r);
    const name = req.body.name === undefined ? prev.name : outputs.cleanName(req.body.name);
    if (!name) return res.status(400).json({ error: 'Give the output a name.' });
    const cfg = outputs.cleanConfig(req.body.config, prev.config);
    saveOut(r.id, name, cfg);
    bus.emit('config', r.token);
    for (const m of db.prepare('SELECT token, config FROM outputs').all()) { try { if (JSON.parse(m.config).mirrorOf === r.id) bus.emit('config', m.token); } catch { /* ignore */ } }
    res.json(outRow(db.prepare('SELECT * FROM outputs WHERE id = ?').get(r.id)));
  });
  app.post('/api/outputs/:id/regenerate', requireUser, (req, res) => { // new secret link, old one stops working
    const r = db.prepare('SELECT * FROM outputs WHERE id = ?').get(Number(req.params.id));
    if (!r) return res.status(404).json({ error: 'No such output' });
    db.prepare('UPDATE outputs SET token = ? WHERE id = ?').run(require('node:crypto').randomBytes(18).toString('hex'), r.id);
    bus.emit('revoke', r.token);
    log(req.user.id, 'output.regenerate', r.name);
    res.json(outRow(db.prepare('SELECT * FROM outputs WHERE id = ?').get(r.id)));
  });
  app.delete('/api/outputs/:id', requireUser, (req, res) => {
    const r = db.prepare('SELECT * FROM outputs WHERE id = ?').get(Number(req.params.id));
    if (!r) return res.status(404).json({ error: 'No such output' });
    if (db.prepare('SELECT COUNT(*) AS n FROM outputs').get().n <= 1) return res.status(400).json({ error: 'Keep at least one output.' });
    db.prepare('DELETE FROM outputs WHERE id = ?').run(r.id);
    bus.emit('revoke', r.token);
    log(req.user.id, 'output.delete', r.name);
    res.json({ ok: true });
  });

  // ---- fonts (imported from Google Fonts) ----
  app.get('/api/fonts', (req, res) => res.json(db.prepare('SELECT id, family FROM fonts ORDER BY family COLLATE NOCASE').all()));
  app.post('/api/fonts', async (req, res) => {
    try {
      const requested = String(req.body.family || '').trim().replace(/\s+/g, ' ');
      if (db.prepare('SELECT 1 FROM fonts WHERE family = ? COLLATE NOCASE').get(requested)) return res.status(409).json({ error: `“${requested}” is already imported.` });
      if (db.prepare('SELECT COUNT(*) AS n FROM fonts').get().n >= 40) return res.status(400).json({ error: 'Font limit reached. Remove one first.' });
      const f = await fonts.importGoogleFont(requested, { dir: fontDir, fetchImpl });
      if (db.prepare('SELECT 1 FROM fonts WHERE family = ?').get(f.family)) return res.status(409).json({ error: `“${f.family}” is already imported.` });
      const r = db.prepare('INSERT INTO fonts (family, css, files, added_by) VALUES (?, ?, ?, ?)').run(f.family, f.css, JSON.stringify(f.files), req.user.id);
      log(req.user.id, 'font.import', f.family);
      res.status(201).json({ id: Number(r.lastInsertRowid), family: f.family });
    } catch (e) {
      if (e instanceof fonts.FontError) return res.status(e.status).json({ error: e.message });
      console.error(e); res.status(500).json({ error: 'Could not import that font.' });
    }
  });
  app.delete('/api/fonts/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM fonts WHERE id = ?').get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'No such font' });
    db.prepare('DELETE FROM fonts WHERE id = ?').run(row.id);
    const still = new Set(db.prepare('SELECT files FROM fonts').all().flatMap((r) => JSON.parse(r.files)));
    for (const f of JSON.parse(row.files)) if (!still.has(f)) fs.rm(path.join(fontDir, f), { force: true }, () => {});
    log(req.user.id, 'font.delete', row.family);
    res.json({ ok: true });
  });

  // ---- scripture ----
  const trans = (r) => ({ id: r.id, abbr: r.abbr, name: r.name, license: r.license, builtin: !!r.builtin, verses: r.verses });
  const findTrans = (abbr) => db.prepare('SELECT * FROM bible_translations WHERE abbr = ? COLLATE NOCASE').get(String(abbr || 'WEB'));
  app.get('/api/bible/translations', (req, res) => res.json(db.prepare('SELECT t.*, (SELECT COUNT(*) FROM bible_verses v WHERE v.tid = t.id) AS verses FROM bible_translations t ORDER BY builtin DESC, abbr').all().map(trans)));
  app.get('/api/bible/books', (req, res) => res.json(bible.BOOKS.map((b, i) => ({ n: i + 1, name: b[0] }))));
  app.get('/api/bible/passage', (req, res) => {
    const t = findTrans(req.query.t); if (!t) return res.status(404).json({ error: 'Unknown translation' });
    const ref = bible.parseReference(req.query.ref);
    if (!ref) return res.status(400).json({ error: 'I couldn’t read that reference. Try something like “John 3:16-18” or “Psalm 23”.' });
    const verses = bible.getPassage(db, t.id, ref);
    if (!verses.length) return res.status(404).json({ error: `Nothing found for that reference in ${t.abbr}.` });
    const ends = {};
    for (const c of new Set(verses.map((x) => x.c))) ends[c] = db.prepare('SELECT MAX(verse) AS m FROM bible_verses WHERE tid = ? AND book = ? AND chapter = ?').get(t.id, ref.book, c).m;
    res.json({ translation: t.abbr, book: { n: ref.book, name: bible.bookName(ref.book) }, verses, ends });
  });
  app.get('/api/bible/search', (req, res) => {
    const t = findTrans(req.query.t); if (!t) return res.status(404).json({ error: 'Unknown translation' });
    res.json(bible.search(db, t.id, req.query.q));
  });
  app.post('/api/bible/import', (req, res) => {
    const abbr = str(req.body.abbr, 12), name = str(req.body.name, 80), license = str(req.body.license, 300);
    if (!/^[A-Za-z0-9]{2,12}$/.test(abbr)) return res.status(400).json({ error: 'Use a short abbreviation of letters and numbers, like “NKJV” or “MyBible”.' });
    if (!name) return res.status(400).json({ error: 'Give the translation a name.' });
    if (license.length < 3) return res.status(400).json({ error: 'Add a license note (for example “Public Domain” or “Licensed through our church”). You are responsible for having the right to use what you import.' });
    if (findTrans(abbr) && String(abbr).toLowerCase() === findTrans(abbr).abbr.toLowerCase()) return res.status(409).json({ error: `A translation called “${abbr}” already exists.` });
    if (typeof req.body.content !== 'string' || !req.body.content.trim()) return res.status(400).json({ error: 'No file content received.' });
    let parsed;
    try { parsed = parseBible(req.body.content, str(req.body.filename, 200)); } catch { return res.status(400).json({ error: 'That file could not be read. Check that it is a Bible in text, CSV, JSON, Zefania or OSIS format.' }); }
    if (parsed.rows.length < 100) return res.status(400).json({ error: `Only ${parsed.rows.length} verses could be read (format detected: ${parsed.format}). See the supported formats and try again.` });
    const r = db.prepare('INSERT INTO bible_translations (abbr, name, license, builtin) VALUES (?, ?, ?, 0)').run(abbr, name, license);
    try { bible.insertVerses(db, Number(r.lastInsertRowid), parsed.rows); } catch (e) { db.prepare('DELETE FROM bible_translations WHERE id = ?').run(r.lastInsertRowid); throw e; }
    log(req.user.id, 'bible.import', `${abbr} (${parsed.rows.length} verses)`);
    res.status(201).json({ id: Number(r.lastInsertRowid), abbr, verses: parsed.rows.length, format: parsed.format });
  });
  app.delete('/api/bible/translations/:id', (req, res) => {
    const t = db.prepare('SELECT * FROM bible_translations WHERE id = ?').get(Number(req.params.id));
    if (!t) return res.status(404).json({ error: 'No such translation' });
    if (t.builtin) return res.status(400).json({ error: 'The built-in translation cannot be removed.' });
    db.prepare('DELETE FROM bible_translations WHERE id = ?').run(t.id);
    log(req.user.id, 'bible.delete', t.abbr);
    res.json({ ok: true });
  });

  // ---- Google Slides import: fetch a link-shared deck as .pptx (the browser can't, CORS); the app reads the file itself ----
  const GOOGLE_HOST = /(^|\.)(google\.com|googleusercontent\.com)$/;
  app.post('/api/import/google-slides', async (req, res) => {
    const m = /^https:\/\/docs\.google\.com\/presentation\/d\/([A-Za-z0-9_-]{20,100})/.exec(String(req.body.url || '').trim());
    if (!m) return res.status(400).json({ error: 'Paste a Google Slides link, like https://docs.google.com/presentation/d/…' });
    let url = `https://docs.google.com/presentation/d/${m[1]}/export/pptx`;
    try {
      let r;
      for (let hop = 0; hop < 6; hop++) {
        r = await fetchImpl(url, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; slide-import)' } });
        if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
          const next = new URL(r.headers.get('location'), url);
          if (next.protocol !== 'https:' || !GOOGLE_HOST.test(next.hostname)) return res.status(502).json({ error: 'Google sent us somewhere unexpected.' });
          if (next.hostname === 'accounts.google.com') return res.status(403).json({ error: 'That deck is private. In Google Slides choose Share → General access → “Anyone with the link” (Viewer), then try again — or download it as .pptx and upload the file.' });
          url = next.toString(); continue;
        }
        break;
      }
      if (!r.ok) return res.status(r.status === 404 ? 404 : 403).json({ error: r.status === 404 ? 'Google couldn’t find that presentation.' : 'Google wouldn’t share that deck. Set sharing to “Anyone with the link” (Viewer), or upload the .pptx file instead.' });
      const len = Number(r.headers.get('content-length') || 0);
      if (len > 80 * 1024 * 1024) return res.status(413).json({ error: 'That deck is too large to import (80 MB limit).' });
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 80 * 1024 * 1024) return res.status(413).json({ error: 'That deck is too large to import (80 MB limit).' });
      if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) return res.status(403).json({ error: 'Google didn’t return a presentation. Set sharing to “Anyone with the link” (Viewer), or upload the .pptx file instead.' });
      log(req.user.id, 'import.google-slides', m[1].slice(0, 6) + '…');
      res.type('application/octet-stream').send(buf);
    } catch { res.status(502).json({ error: 'Couldn’t reach Google. Check the connection, or upload the .pptx file instead.' }); }
  });

  // ---- media library ----
  const mediaRow = (r) => ({ id: r.id, name: r.name, type: r.type, file: r.file, size: r.size, addedAt: r.added_at });
  app.get('/api/media', (req, res) => res.json(db.prepare('SELECT * FROM media ORDER BY id DESC').all().map(mediaRow)));
  app.post('/api/media', async (req, res) => {
    try {
      const saved = await mediaLib.saveUpload(req, mediaDir);
      let row = db.prepare('SELECT * FROM media WHERE file = ?').get(saved.file);
      if (!row) {
        const r = db.prepare('INSERT INTO media (name, type, file, size, added_by) VALUES (?, ?, ?, ?, ?)').run(mediaLib.cleanName(req.query.name), saved.type, saved.file, saved.size, req.user.id);
        row = db.prepare('SELECT * FROM media WHERE id = ?').get(r.lastInsertRowid);
        log(req.user.id, 'media.upload', row.name);
      }
      res.status(201).json(mediaRow(row));
    } catch (e) {
      if (e instanceof mediaLib.UploadError) return res.status(e.status).json({ error: e.message });
      console.error(e); res.status(500).json({ error: 'Upload failed.' });
    }
  });
  app.put('/api/media/:id', (req, res) => {
    const r = db.prepare('UPDATE media SET name = ? WHERE id = ?').run(mediaLib.cleanName(req.body.name), Number(req.params.id));
    if (!r.changes) return res.status(404).json({ error: 'No such file' });
    res.json(mediaRow(db.prepare('SELECT * FROM media WHERE id = ?').get(Number(req.params.id))));
  });
  app.delete('/api/media/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM media WHERE id = ?').get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'No such file' });
    db.prepare('DELETE FROM media WHERE id = ?').run(row.id);
    fs.rm(path.join(mediaDir, row.file), { force: true }, () => {});
    log(req.user.id, 'media.delete', row.name);
    res.json({ ok: true });
  });

  // ---- songs ----
  const songRow = (r) => ({ id: r.id, title: r.title, ccli: r.ccli, copyright: r.copyright, lyrics: r.lyrics, sections: JSON.parse(r.sections), arrangement: JSON.parse(r.arrangement), perSlide: r.per_slide, updatedAt: r.updated_at });
  const cleanArrangement = (a, n) => (Array.isArray(a) && a.length <= 200 ? a.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < n) : []);
  const cleanPerSlide = (v) => { const n = Math.round(Number(v)); return n >= 1 && n <= 12 ? n : 4; };
  function cleanSections(sections) {
    if (!Array.isArray(sections) || sections.length > 200) return null;
    return sections.map((s) => ({ kind: str(s && s.kind, 20) || 'verse', label: str(s && s.label, 60), text: str(s && s.text, 4000) }));
  }
  app.get('/api/songs', (req, res) => res.json(db.prepare('SELECT * FROM songs ORDER BY title COLLATE NOCASE').all().map(songRow)));
  app.post('/api/songs', (req, res) => {
    const title = str(req.body.title); const sections = cleanSections(req.body.sections);
    if (!title || !sections) return res.status(400).json({ error: 'Title and sections are required' });
    const r = db.prepare('INSERT INTO songs (title, ccli, copyright, lyrics, sections, arrangement, per_slide) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(title, str(req.body.ccli, 30), str(req.body.copyright, 300), String(req.body.lyrics || '').slice(0, 20000), JSON.stringify(sections), JSON.stringify(cleanArrangement(req.body.arrangement, sections.length)), cleanPerSlide(req.body.perSlide));
    log(req.user.id, 'song.create', title);
    res.status(201).json(songRow(db.prepare('SELECT * FROM songs WHERE id = ?').get(r.lastInsertRowid)));
  });
  app.post('/api/songs/bulk', (req, res) => {
    const list = Array.isArray(req.body.songs) ? req.body.songs : null;
    if (!list || !list.length || list.length > 500) return res.status(400).json({ error: 'Send between 1 and 500 songs' });
    const ins = db.prepare('INSERT INTO songs (title, ccli, copyright, lyrics, sections, arrangement, per_slide) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const made = [];
    db.exec('BEGIN');
    try {
      for (const s of list) {
        const title = str(s && s.title); const sections = cleanSections(s && s.sections);
        if (!title || !sections || !sections.length) continue;
        const r = ins.run(title, str(s.ccli, 30), str(s.copyright, 300), String(s.lyrics || '').slice(0, 20000), JSON.stringify(sections), '[]', cleanPerSlide(s.perSlide));
        made.push(r.lastInsertRowid);
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    log(req.user.id, 'song.import', String(made.length));
    res.status(201).json({ imported: made.length, skipped: list.length - made.length, songs: made.map((id) => songRow(db.prepare('SELECT * FROM songs WHERE id = ?').get(id))) });
  });
  app.put('/api/songs/:id', (req, res) => {
    const title = str(req.body.title); const sections = cleanSections(req.body.sections);
    if (!title || !sections) return res.status(400).json({ error: 'Title and sections are required' });
    const r = db.prepare("UPDATE songs SET title=?, ccli=?, copyright=?, lyrics=?, sections=?, arrangement=?, per_slide=?, updated_at=datetime('now') WHERE id=?")
      .run(title, str(req.body.ccli, 30), str(req.body.copyright, 300), String(req.body.lyrics || '').slice(0, 20000), JSON.stringify(sections), JSON.stringify(cleanArrangement(req.body.arrangement, sections.length)), cleanPerSlide(req.body.perSlide), Number(req.params.id));
    if (!r.changes) return res.status(404).json({ error: 'No such song' });
    log(req.user.id, 'song.update', title);
    res.json(songRow(db.prepare('SELECT * FROM songs WHERE id = ?').get(Number(req.params.id))));
  });
  app.delete('/api/songs/:id', (req, res) => {
    db.prepare('DELETE FROM songs WHERE id = ?').run(Number(req.params.id));
    log(req.user.id, 'song.delete', String(req.params.id));
    res.json({ ok: true });
  });

  // ---- services ----
  const GROUP_TYPES = ['song', 'sermon', 'looping', 'announcements', 'welcome', 'countdown'];
  const mediaFile = (f) => (typeof f === 'string' && mediaLib.FILE_RE.test(f) ? f : '');
  function cleanSlideMedia(m) {
    const file = mediaFile(m && m.file); if (!file) return null;
    const type = /\.(mp4|webm|mov)$/.test(file) ? 'video' : /\.(jpg|png|gif|webp)$/.test(file) ? 'image' : null; if (!type) return null;
    return { file, type, name: str(m.name, 120), fit: m.fit === 'cover' ? 'cover' : 'contain', loop: !!m.loop, mute: !!m.mute };
  }
  function cleanMusic(m) {
    const file = mediaFile(m && m.file); if (!file || !/\.(mp3|m4a|ogg|wav|flac)$/.test(file)) return null;
    const n = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
    return { file, name: str(m.name, 120), volume: n(m.volume, 0, 100, 70), fadeIn: n(m.fadeIn, 0, 30, 4), fadeOut: n(m.fadeOut, 0, 30, 3) };
  }
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const dateStr = (v) => (typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(v)) ? v : '');
  function cleanLoop(l) {
    if (!l || typeof l !== 'object') return null;
    const sec = Number(l.seconds);
    return { on: l.on !== false, seconds: Number.isFinite(sec) ? Math.min(120, Math.max(2, Math.round(sec))) : 8 };
  }
  function cleanCountdown(c) {
    if (!c || typeof c !== 'object') return null;
    const n = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d; };
    const days = Array.isArray(c.days) ? [...new Set(c.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
    return {
      mode: c.mode === 'duration' ? 'duration' : 'time',
      time: typeof c.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(c.time) ? c.time : '10:00',
      weekly: c.weekly !== false, days: days.length ? days : [0], date: dateStr(c.date),
      minutes: n(c.minutes, 0, 600, 5), seconds: n(c.seconds, 0, 59, 0),
      label: str(c.label, 60), zero: c.zero === 'stay' ? 'stay' : 'welcome',
    };
  }
  function cleanGroups(groups) {
    if (!Array.isArray(groups) || groups.length > 200) return null;
    if (JSON.stringify(groups).length > MAX_GROUPS_JSON) return null;
    return groups.map((g) => ({
      id: str(g && g.id, 40),
      type: GROUP_TYPES.includes(g && g.type) ? g.type : 'sermon',
      title: str(g && g.title, 200),
      songId: g && g.songId ? Number(g.songId) || null : null,
      theme: str(g && g.theme, 40),
      music: cleanMusic(g && g.music),
      loop: cleanLoop(g && g.loop),
      countdown: cleanCountdown(g && g.countdown),
      notes: str(g && g.notes, 2000),
      slides: Array.isArray(g && g.slides) ? g.slides.slice(0, 500).map((s) => ({
        id: str(s && s.id, 40), text: str(s && s.text, 4000),
        kind: str(s && s.kind, 20), label: str(s && s.label, 60), ref: str(s && s.ref, 120),
        media: cleanSlideMedia(s && s.media),
        from: dateStr(s && s.from), to: dateStr(s && s.to),
      })) : [],
    }));
  }
  const svcRow = (r, full = true) => ({
    id: r.id, title: r.title, date: r.date, theme: r.theme, version: r.version, updatedAt: r.updated_at,
    ...(full ? { groups: JSON.parse(r.groups) } : {}),
  });
  app.get('/api/services', (req, res) =>
    res.json(db.prepare('SELECT * FROM services ORDER BY date DESC, id DESC').all().map((r) => svcRow(r, false))));
  // ---- service templates: a saved starting point for new services ----
  const freshIds = (groups) => groups.map((g) => ({ ...g, id: require('node:crypto').randomBytes(5).toString('hex'), slides: g.slides.map((s) => ({ ...s, id: require('node:crypto').randomBytes(5).toString('hex') })) }));
  app.get('/api/templates', (req, res) => res.json(db.prepare('SELECT id, name, groups, created_at AS createdAt FROM service_templates ORDER BY name COLLATE NOCASE').all().map((r) => ({ id: r.id, name: r.name, items: JSON.parse(r.groups).length, createdAt: r.createdAt }))));
  app.post('/api/templates', (req, res) => {
    const name = str(req.body.name, 80); if (!name) return res.status(400).json({ error: 'Give the template a name.' });
    if (db.prepare('SELECT COUNT(*) AS n FROM service_templates').get().n >= 50) return res.status(400).json({ error: 'Template limit reached. Delete one first.' });
    const src = db.prepare('SELECT groups, theme FROM services WHERE id = ?').get(Number(req.body.fromService));
    if (!src) return res.status(404).json({ error: 'No such service' });
    const existing = db.prepare('SELECT id FROM service_templates WHERE name = ? COLLATE NOCASE').get(name); // same name replaces it
    if (existing) db.prepare('UPDATE service_templates SET groups = ?, theme = ?, created_by = ? WHERE id = ?').run(src.groups, src.theme, req.user.id, existing.id);
    const id = existing ? existing.id : Number(db.prepare('INSERT INTO service_templates (name, groups, theme, created_by) VALUES (?, ?, ?, ?)').run(name, src.groups, src.theme, req.user.id).lastInsertRowid);
    log(req.user.id, 'template.save', name);
    res.status(existing ? 200 : 201).json({ id, name, replaced: !!existing });
  });
  app.delete('/api/templates/:id', (req, res) => {
    const r = db.prepare('SELECT name FROM service_templates WHERE id = ?').get(Number(req.params.id));
    if (!r) return res.status(404).json({ error: 'No such template' });
    db.prepare('DELETE FROM service_templates WHERE id = ?').run(Number(req.params.id)); log(req.user.id, 'template.delete', r.name);
    res.json({ ok: true });
  });
  app.post('/api/services', (req, res) => {
    const title = str(req.body.title) || 'Untitled service';
    let groups = [];
    if (req.body.templateId) {
      const t = db.prepare('SELECT groups, theme FROM service_templates WHERE id = ?').get(Number(req.body.templateId));
      if (!t) return res.status(404).json({ error: 'That template no longer exists.' });
      groups = freshIds(JSON.parse(t.groups)); req.body.theme = req.body.theme || t.theme;
    } else if (req.body.copyFrom) {
      const src = db.prepare('SELECT groups FROM services WHERE id = ?').get(Number(req.body.copyFrom));
      if (src) groups = JSON.parse(src.groups);
    } else if (req.body.groups !== undefined) {
      groups = cleanGroups(req.body.groups);
      if (!groups) return res.status(400).json({ error: 'That file is not a valid service.' });
    }
    const r = db.prepare('INSERT INTO services (title, date, groups, theme, updated_by) VALUES (?, ?, ?, ?, ?)')
      .run(title, str(req.body.date, 10), JSON.stringify(groups), str(req.body.theme, 40), req.user.id);
    db.prepare('INSERT INTO service_versions (service_id, version, title, groups, saved_by) VALUES (?, 1, ?, ?, ?)')
      .run(r.lastInsertRowid, title, JSON.stringify(groups), req.user.id);
    log(req.user.id, 'service.create', title);
    res.status(201).json(svcRow(db.prepare('SELECT * FROM services WHERE id = ?').get(r.lastInsertRowid)));
  });
  app.get('/api/services/:id', (req, res) => {
    const r = db.prepare('SELECT * FROM services WHERE id = ?').get(Number(req.params.id));
    if (!r) return res.status(404).json({ error: 'No such service' });
    res.json(svcRow(r));
  });
  app.put('/api/services/:id', (req, res) => {
    const id = Number(req.params.id);
    const cur = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
    if (!cur) return res.status(404).json({ error: 'No such service' });
    const groups = cleanGroups(req.body.groups);
    if (!groups) return res.status(400).json({ error: 'Invalid groups' });
    let merged = null;
    if (Number(req.body.baseVersion) !== cur.version) {
      // Someone saved in between (or this device was offline). Try to combine both sets of changes.
      const baseRow = db.prepare('SELECT * FROM service_versions WHERE service_id = ? AND version = ?').get(id, Number(req.body.baseVersion) || 0);
      if (!baseRow) return res.status(409).json({ error: 'This service was changed by someone else', current: svcRow(cur) });
      const theirsGroups = JSON.parse(cur.groups);
      const r = require('./merge').mergeService(
        { title: baseRow.title, date: cur.date, theme: cur.theme, groups: JSON.parse(baseRow.groups) },
        { title: str(req.body.title) || cur.title, date: str(req.body.date, 10), theme: str(req.body.theme, 40), groups },
        { title: cur.title, date: cur.date, theme: cur.theme, groups: theirsGroups });
      const who = cur.updated_by ? (db.prepare('SELECT name FROM users WHERE id = ?').get(cur.updated_by) || {}).name || '' : '';
      if (r.conflicts.length) return res.status(409).json({ error: 'Some items were changed by both of you', current: svcRow(cur), merged: r.state, conflicts: r.conflicts, by: who });
      merged = { ...r.state, by: who };
    }
    const title = merged ? merged.title : str(req.body.title) || cur.title;
    const next = cur.version + 1;
    const saveGroups = merged ? merged.groups : groups, saveDate = merged ? merged.date : str(req.body.date, 10), saveTheme = merged ? merged.theme : str(req.body.theme, 40);
    db.prepare("UPDATE services SET title=?, date=?, groups=?, theme=?, version=?, updated_at=datetime('now'), updated_by=? WHERE id=?")
      .run(title, saveDate, JSON.stringify(saveGroups), saveTheme, next, req.user.id, id);
    db.prepare('INSERT INTO service_versions (service_id, version, title, groups, saved_by) VALUES (?, ?, ?, ?, ?)')
      .run(id, next, title, JSON.stringify(saveGroups), req.user.id);
    // keep history bounded: newest 100 per service
    db.prepare('DELETE FROM service_versions WHERE service_id = ? AND id NOT IN (SELECT id FROM service_versions WHERE service_id = ? ORDER BY id DESC LIMIT 100)').run(id, id);
    log(req.user.id, 'service.update', title);
    res.json({ ...svcRow(db.prepare('SELECT * FROM services WHERE id = ?').get(id)), ...(merged ? { merged: true, mergedWith: merged.by } : {}) });
  });
  app.delete('/api/services/:id', (req, res) => {
    db.prepare('DELETE FROM services WHERE id = ?').run(Number(req.params.id));
    log(req.user.id, 'service.delete', String(req.params.id));
    res.json({ ok: true });
  });
  app.get('/api/services/:id/versions', (req, res) =>
    res.json(db.prepare('SELECT v.id, v.version, v.title, v.saved_at AS savedAt, u.name AS savedBy FROM service_versions v LEFT JOIN users u ON u.id = v.saved_by WHERE service_id = ? ORDER BY v.id DESC').all(Number(req.params.id))));
  app.post('/api/services/:id/versions/:vid/restore', (req, res) => {
    const id = Number(req.params.id);
    const v = db.prepare('SELECT * FROM service_versions WHERE id = ? AND service_id = ?').get(Number(req.params.vid), id);
    const cur = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
    if (!v || !cur) return res.status(404).json({ error: 'Not found' });
    const next = cur.version + 1;
    db.prepare("UPDATE services SET title=?, groups=?, version=?, updated_at=datetime('now'), updated_by=? WHERE id=?").run(v.title, v.groups, next, req.user.id, id);
    db.prepare('INSERT INTO service_versions (service_id, version, title, groups, saved_by) VALUES (?, ?, ?, ?, ?)').run(id, next, v.title, v.groups, req.user.id);
    log(req.user.id, 'service.restore', `${id}@${v.version}`);
    res.json(svcRow(db.prepare('SELECT * FROM services WHERE id = ?').get(id)));
  });

  app.get('/api/activity', requireAdmin, (req, res) =>
    res.json(db.prepare('SELECT a.id, a.action, a.item, a.at, u.name AS user FROM activity a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 100').all()));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // ---- static pages ----
  const pub = path.join(__dirname, '..', 'public');
  app.get('/output/:token', (req, res) => res.sendFile(path.join(pub, 'output.html')));
  app.get('/remote/:token', (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer'); res.sendFile(path.join(pub, 'remote.html')); });
  app.use(express.static(pub, { maxAge: 0, setHeaders: (res, p) => { if (p.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache'); } }));

  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Too large' });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad JSON' });
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  });

  return app;
}

// ---- live sync (WebSocket) ----
function attachLive(server, db, bus) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  let liveState = null; // last payload published by an operator
  let seq = 0;
  const clients = new Set();

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/ws') return socket.destroy();
    let role = null;
    if (url.searchParams.get('role') === 'remote') {
      const tok = url.searchParams.get('token') || '';
      const real = db.prepare('SELECT remote_token FROM church WHERE id = 1').get().remote_token;
      if (real && tok.length === real.length && require('node:crypto').timingSafeEqual(Buffer.from(tok), Buffer.from(real))) role = 'remote';
    } else if (url.searchParams.get('role') === 'output') {
      const tok = url.searchParams.get('token') || '';
      if (db.prepare('SELECT 1 FROM outputs WHERE token = ?').get(tok)) role = 'output';
    } else {
      const cookies = Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p.length === 2));
      if (auth.userFromToken(db, cookies[COOKIE])) role = 'operator';
    }
    if (!role) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return socket.destroy(); }
    wss.handleUpgrade(req, socket, head, (ws) => { ws.role = role; ws.token = role !== 'operator' ? url.searchParams.get('token') : null; wss.emit('connection', ws); });
  });

  if (bus) {
    bus.liveStats = () => { const outputs = {}; let operators = 0, remotes = 0; for (const c of clients) { if (c.readyState !== 1) continue; if (c.role === 'output') outputs[c.token] = (outputs[c.token] || 0) + 1; else if (c.role === 'remote') remotes++; else operators++; } return { outputs, operators, remotes }; };
    bus.on('config', (tok) => { for (const c of clients) if (c.token === tok && c.readyState === 1) c.send(JSON.stringify({ type: 'config' })); });
    bus.on('revoke', (tok) => { for (const c of clients) if (c.token === tok) c.close(4001, 'revoked'); });
    bus.on('revoke', () => presence());
  }
  // The phone remote drives whichever operator screen was used most recently, so only one computer reacts.
  const RC = new Set(['next', 'prev', 'blank', 'logo', 'freeze', 'back', 'welcome', 'music', 'play', 'pause', 'restart', 'goto', 'mixMusic', 'mixVideo']);
  const operators = () => [...clients].filter((c) => c.role === 'operator' && c.readyState === 1);
  const activeOp = () => { const ops = operators().sort((a, b) => (b.active || 0) - (a.active || 0)); return ops.find((o) => o.outline) || ops[0] || null; };
  const toRemotes = (obj) => { const s = JSON.stringify(obj); for (const c of clients) if (c.role === 'remote' && c.readyState === 1) c.send(s); };
  const presence = () => { const op = activeOp(); toRemotes({ type: 'presence', operators: operators().length }); if (op && op.outline) toRemotes({ type: 'outline', outline: op.outline }); };
  wss.on('connection', (ws) => {
    clients.add(ws);
    if (ws.role === 'remote') { ws.send(JSON.stringify({ type: 'presence', operators: operators().length })); const op = activeOp(); if (op && op.outline) ws.send(JSON.stringify({ type: 'outline', outline: op.outline })); }
    else if (ws.role === 'operator') { ws.active = Date.now(); setTimeout(presence, 50); }
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    if (liveState) ws.send(JSON.stringify({ type: 'live', payload: liveState }));
    ws.on('message', (data) => {
      if (ws.role === 'remote') {
        let m; try { m = JSON.parse(data.toString()); } catch { return; }
        const now = Date.now(); ws.tokens = Math.min(30, (ws.tokens ?? 30) + ((now - (ws.t0 || now)) / 1000) * 20); ws.t0 = now; // 20 commands/second, burst 30
        if (ws.tokens < 1) return; ws.tokens -= 1;
        if (!m || m.type !== 'rc' || !RC.has(m.action)) return;
        const cmd = { type: 'rc', action: m.action };
        if (m.action === 'goto') { if (typeof m.groupId !== 'string' || typeof m.slideId !== 'string' || m.groupId.length > 40 || m.slideId.length > 40) return; cmd.groupId = m.groupId; cmd.slideId = m.slideId; }
        if (m.action === 'mixMusic' || m.action === 'mixVideo') { const v = Number(m.value); if (!Number.isFinite(v)) return; cmd.value = Math.min(1, Math.max(0, v)); }
        const op = activeOp();
        if (!op) return ws.send(JSON.stringify({ type: 'rcack', ok: false }));
        op.send(JSON.stringify(cmd));
        return;
      }
      if (ws.role !== 'operator') return;
      let msg; try { msg = JSON.parse(data.toString()); } catch { return; }
      ws.active = Date.now();
      if (msg && msg.type === 'outline' && msg.outline && typeof msg.outline === 'object') { ws.outline = msg.outline; if (activeOp() === ws) toRemotes({ type: 'outline', outline: ws.outline }); return; }
      if (msg && msg.type === 'cmd' && ['play', 'pause', 'restart'].includes(msg.action)) { // operator -> outputs (video controls)
        const out = JSON.stringify({ type: 'cmd', action: msg.action });
        for (const c of clients) if (c.readyState === 1) c.send(out);
        return;
      }
      if (msg && msg.type === 'live' && msg.payload && typeof msg.payload === 'object') {
        liveState = { ...msg.payload, seq: ++seq, at: Date.now() };
        const out = JSON.stringify({ type: 'live', payload: liveState });
        for (const c of clients) if (c.readyState === 1) c.send(out);
      }
    });
    ws.on('close', () => { clients.delete(ws); if (ws.role === 'operator') presence(); });
  });

  const ping = setInterval(() => {
    for (const ws of clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false; ws.ping();
    }
  }, 15000);
  ping.unref();
  return { wss, getLive: () => liveState };
}

function start({ port = Number(process.env.PORT) || 3000, dbFile = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'worship.db') } = {}) {
  const db = openDb(dbFile);
  const app = createApp(db, { fontDir: path.join(path.dirname(dbFile === ':memory:' ? os.tmpdir() + '/x' : dbFile), 'fonts'), mediaDir: path.join(path.dirname(dbFile === ':memory:' ? os.tmpdir() + '/x' : dbFile), 'media') });
  const server = http.createServer(app);
  attachLive(server, db, app.locals.bus);
  return new Promise((resolve) => server.listen(port, () => resolve({ server, db, port: server.address().port })));
}

module.exports = { createApp, attachLive, start };

if (require.main === module) {
  start().then(({ port }) => console.log(`Worship Presenter running on http://localhost:${port}`));
}
