// Minimal stand-in for Supabase (PostgREST + GoTrue) over a local Postgres, for testing only.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Pool } = require('pg');
const SECRET = 'test-secret', PORT = Number(process.env.PORT || 3300);
const pool = new Pool({ host: '/tmp', port: 5499, user: 'postgres', database: process.env.DB || 'e2e' });
const dist = '/home/user/urfslides/dist';
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const sign = (claims) => { const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64(claims); return `${h}.${p}.${crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url')}`; };
const verify = (t) => { try { const [h, p, s] = t.split('.'); if (crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url') !== s) return null; const c = JSON.parse(Buffer.from(p, 'base64url')); return c.exp * 1000 > Date.now() ? c : null; } catch { return null; } };
const session = (u) => { const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: sign({ sub: u.id, role: 'authenticated', exp, aud: 'authenticated' }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: sign({ sub: u.id, kind: 'refresh', exp: exp + 86400 * 30 }), user: { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }; };
const send = (res, code, body, extra = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', ...extra }); res.end(body === undefined ? '' : JSON.stringify(body)); };
const ident = (s) => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error('bad ident ' + s); return '"' + s + '"'; };
async function asUser(sub, fn) {
  const c = await pool.connect();
  try { await c.query('BEGIN'); await c.query(`SET LOCAL ROLE ${sub ? 'authenticated' : 'anon'}`); await c.query("select set_config('request.jwt.claim.sub', $1, true)", [sub || '']); const r = await fn(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}
function filters(url, vals) {
  const w = [];
  for (const [k, v] of url.searchParams) {
    if (['select', 'order', 'limit', 'offset', 'columns'].includes(k)) continue;
    const m = /^(eq|neq|ilike|in)\.(.*)$/.exec(v); if (!m) continue;
    vals.push(m[2]); w.push(`${ident(k)} ${m[1] === 'eq' ? '=' : m[1] === 'neq' ? '<>' : m[1] === 'ilike' ? 'ilike' : '='} $${vals.length}`);
  }
  return w.length ? ' WHERE ' + w.join(' AND ') : '';
}
const cols = (sel) => (!sel || sel === '*' ? '*' : sel.split(',').map((c) => ident(c.trim())).join(','));
async function rest(req, res, url, body) {
  const claims = (req.headers.authorization || '').startsWith('Bearer ') ? verify(req.headers.authorization.slice(7)) : null;
  const sub = claims && claims.sub;
  const wantObj = /vnd\.pgrst\.object/.test(req.headers.accept || ''), wantRows = /return=representation/.test(req.headers.prefer || '');
  const name = url.pathname.replace('/rest/v1/', '');
  try {
    const out = await asUser(sub, async (c) => {
      if (name.startsWith('rpc/')) {
        const fn = name.slice(4), args = body || {}, keys = Object.keys(args);
        const r = await c.query(`select public.${ident(fn)}(${keys.map((k, i) => `${ident(k)} := $${i + 1}`).join(',')}) as r`, keys.map((k) => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k])));
        return { code: 200, data: r.rows[0].r };
      }
      const vals = [];
      if (req.method === 'GET') {
        const w = filters(url, vals); const ord = url.searchParams.getAll('order').join(',').split(',').filter(Boolean).map((o) => { const [col, dir] = o.split('.'); return `${ident(col)} ${dir === 'desc' ? 'DESC' : 'ASC'}`; });
        const r = await c.query(`select ${cols(url.searchParams.get('select'))} from public.${ident(name)}${w}${ord.length ? ' order by ' + ord.join(',') : ''}`, vals);
        return { code: 200, data: r.rows };
      }
      if (req.method === 'POST') {
        const rows = Array.isArray(body) ? body : [body]; const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
        const ph = rows.map((r) => '(' + keys.map((k) => { vals.push(r[k] !== null && typeof r[k] === 'object' ? JSON.stringify(r[k]) : r[k] ?? null); return '$' + vals.length; }).join(',') + ')').join(',');
        const r = await c.query(`insert into public.${ident(name)} (${keys.map(ident).join(',')}) values ${ph} returning ${cols(url.searchParams.get('select'))}`, vals);
        return { code: 201, data: r.rows };
      }
      if (req.method === 'PATCH') {
        const keys = Object.keys(body); const set = keys.map((k) => { vals.push(body[k] !== null && typeof body[k] === 'object' ? JSON.stringify(body[k]) : body[k]); return `${ident(k)} = $${vals.length}`; });
        const w = filters(url, vals);
        const r = await c.query(`update public.${ident(name)} set ${set.join(',')}${w} returning ${cols(url.searchParams.get('select'))}`, vals);
        return { code: 200, data: r.rows };
      }
      if (req.method === 'DELETE') {
        const w = filters(url, vals); const r = await c.query(`delete from public.${ident(name)}${w} returning ${cols(url.searchParams.get('select'))}`, vals);
        return { code: 200, data: r.rows };
      }
      throw new Error('unsupported');
    });
    if (name.startsWith('rpc/')) return send(res, 200, out.data);
    const showBody = out.code === 200 && req.method === 'GET' || wantRows;
    if (!showBody) return send(res, 204);
    if (wantObj) { if (out.data.length !== 1) return send(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${out.data.length} rows` }); return send(res, out.code, out.data[0]); }
    return send(res, out.code, out.data);
  } catch (e) { const code = e.code === '42501' ? 403 : /^P0/.test(e.code || '') ? 400 : e.code === '23505' ? 409 : 400; send(res, code, { code: e.code, message: e.message, details: null, hint: null }); }
}
async function auth(req, res, url, body) {
  const p = url.pathname.replace('/auth/v1', '');
  const claims = (req.headers.authorization || '').startsWith('Bearer ') ? verify(req.headers.authorization.slice(7)) : null;
  try {
    if (p === '/signup') {
      const r = await pool.query("insert into auth.users (email, encrypted_password, raw_user_meta_data) values (lower($1), extensions.crypt($2, extensions.gen_salt('bf')), $3) returning id, email", [body.email, body.password, JSON.stringify(body.data || {})]).catch((e) => { throw Object.assign(new Error(/invited/.test(e.message) ? 'Database error saving new user' : e.message), { status: 422 }); });
      return send(res, 200, session(r.rows[0]));
    }
    if (p === '/token') {
      const g = url.searchParams.get('grant_type');
      if (g === 'password') {
        const r = await pool.query("select id, email from auth.users where email = lower($1) and encrypted_password = extensions.crypt($2, encrypted_password)", [body.email, body.password]);
        if (!r.rows.length) return send(res, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials', message: 'Invalid login credentials' });
        return send(res, 200, session(r.rows[0]));
      }
      const c = verify(body.refresh_token || ''); if (!c || c.kind !== 'refresh') return send(res, 400, { msg: 'Invalid Refresh Token' });
      const r = await pool.query('select id, email from auth.users where id = $1', [c.sub]); return send(res, 200, session(r.rows[0]));
    }
    if (p === '/user' && req.method === 'GET') { if (!claims) return send(res, 401, { msg: 'invalid JWT' }); const r = await pool.query('select id,email from auth.users where id=$1', [claims.sub]); return send(res, 200, { id: r.rows[0].id, email: r.rows[0].email, aud: 'authenticated' }); }
    if (p === '/user' && req.method === 'PUT') { if (!claims) return send(res, 401, { msg: 'invalid JWT' }); await pool.query("update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf')) where id=$1", [claims.sub, body.password]); return send(res, 200, { id: claims.sub }); }
    if (p === '/logout') return send(res, 204);
    send(res, 404, { msg: 'no ' + p });
  } catch (e) { send(res, e.status || 400, { code: e.status || 400, msg: e.message, message: e.message }); }
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') return send(res, 204, undefined, { 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' });
  const chunks = []; for await (const ch of req) chunks.push(ch); const buf = Buffer.concat(chunks); const raw = buf.toString(); let body = {}; try { body = raw ? JSON.parse(raw) : {}; } catch { /* binary or empty */ }
  if (url.pathname === '/functions/v1/google-slides') {
    const { handle } = await import('/home/user/urfslides/supabase/functions/google-slides/handler.js');
    const fixture = fs.readFileSync('/home/user/urfslides/test/fixtures/sample.pptx');
    const fetchImpl = async (u) => (/\/d\/PRIVATE/.test(u) ? new Response(null, { status: 302, headers: { location: 'https://accounts.google.com/signin' } }) : /\/d\/MISSING/.test(u) ? new Response('', { status: 404 }) : new Response(fixture, { status: 200 }));
    const hdrs = new Headers(); for (const [k, v] of Object.entries(req.headers)) hdrs.set(k, String(v));
    const r = await handle(new Request('http://x/', { method: req.method, headers: hdrs, body: req.method === 'POST' ? raw : undefined }), { fetchImpl });
    const out = Buffer.from(await r.arrayBuffer()); const h = {}; r.headers.forEach((v, k) => { h[k] = v; }); res.writeHead(r.status, h); return res.end(out);
  }
  if (url.pathname.startsWith('/storage/v1/')) return storage(req, res, url, buf, body);
  if (url.pathname.startsWith('/rest/v1/')) return rest(req, res, url, body);
  if (url.pathname.startsWith('/auth/v1/')) return auth(req, res, url, body);
  if (url.pathname === '/realtime/v1/api/broadcast') { for (const m of body.messages || []) fan(null, m.topic.startsWith('realtime:') ? m.topic : 'realtime:' + m.topic, { type: 'broadcast', event: m.event, payload: m.payload }); return send(res, 202, {}); }
  let p = url.pathname; if (p.startsWith('/output/')) p = '/output.html'; else if (p.startsWith('/remote/')) p = '/remote.html'; else if (p === '/') p = '/index.html';
  const f = path.join(dist, path.normalize(p)); if (!f.startsWith(dist) || !fs.existsSync(f)) { res.writeHead(404).end(); return; }
  const T = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json' };
  res.writeHead(200, { 'Content-Type': T[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); fs.createReadStream(f).pipe(res);
});
// ---- Storage ----
const STORE = '/tmp/claude-0/s/918633921622/scratchpad/storage'; fs.mkdirSync(STORE, { recursive: true });
async function storage(req, res, url, buf, body) {
  const claims = (req.headers.authorization || '').startsWith('Bearer ') ? verify(req.headers.authorization.slice(7)) : null;
  const m = /^\/storage\/v1\/object\/(public\/)?([^/]+)(?:\/(.+))?$/.exec(url.pathname);
  const sErr = (code, message) => send(res, code, { statusCode: String(code), error: message, message });
  if (!m) return sErr(404, 'not found');
  const [, pub, bucket, name] = m;
  try {
    const b = (await pool.query('select * from storage.buckets where id = $1', [bucket])).rows[0];
    if (!b) return sErr(404, 'Bucket not found');
    if (req.method === 'GET' && pub) {
      const f = path.join(STORE, bucket, name); if (!b.public || !fs.existsSync(f)) return sErr(404, 'Object not found');
      const st = fs.statSync(f), type = fs.readFileSync(f + '.type', 'utf8'); const rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      const h = { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Accept-Ranges': 'bytes', 'Cache-Control': 'max-age=3600' };
      if (rg) { const a = rg[1] === '' ? Math.max(0, st.size - Number(rg[2])) : Number(rg[1]); const z = rg[2] === '' ? st.size - 1 : Math.min(Number(rg[2]), st.size - 1); res.writeHead(206, { ...h, 'Content-Range': `bytes ${a}-${z}/${st.size}`, 'Content-Length': z - a + 1 }); return fs.createReadStream(f, { start: a, end: z }).pipe(res); }
      res.writeHead(200, { ...h, 'Content-Length': st.size }); return fs.createReadStream(f).pipe(res);
    }
    if (!claims) return sErr(401, 'Unauthorized');
    if (req.method === 'POST' && name) {
      const type = (req.headers['content-type'] || '').split(';')[0];
      if (b.allowed_mime_types && !b.allowed_mime_types.includes(type)) return sErr(415, `mime type ${type} is not supported`);
      if (b.file_size_limit && buf.length > Number(b.file_size_limit)) return sErr(413, 'The object exceeded the maximum allowed size');
      const f = path.join(STORE, bucket, name); const exists = fs.existsSync(f); const upsert = req.headers['x-upsert'] === 'true';
      if (exists && !upsert) return sErr(409, 'The resource already exists');
      await asUser(claims.sub, async (c) => { if (exists) await c.query('update storage.objects set name = name where bucket_id = $1 and name = $2', [bucket, name]); else await c.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name]); });
      fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); fs.writeFileSync(f + '.type', type);
      return send(res, 200, { Key: bucket + '/' + name, Id: 'x' });
    }
    if (req.method === 'DELETE' && !name) {
      for (const n of body.prefixes || []) { await asUser(claims.sub, (c) => c.query('delete from storage.objects where bucket_id = $1 and name = $2', [bucket, n])); fs.rmSync(path.join(STORE, bucket, n), { force: true }); fs.rmSync(path.join(STORE, bucket, n + '.type'), { force: true }); }
      return send(res, 200, []);
    }
    sErr(400, 'unsupported');
  } catch (e) { sErr(e.code === '42501' ? 403 : 400, e.message); }
}
// ---- Realtime (Phoenix channels, JSON protocol 1.0.0) ----
const { WebSocketServer } = require('ws');
const wss = new WebSocketServer({ noServer: true });
const topics = new Map();
function fan(from, topic, payload) { for (const c of topics.get(topic) || []) if (c !== from || (c.self && c.self.get(topic))) c.send(JSON.stringify({ topic, event: 'broadcast', payload, ref: null })); }
server.on('upgrade', (req, sock, head) => { if (!req.url.startsWith('/realtime/v1/websocket')) return sock.destroy(); wss.handleUpgrade(req, sock, head, (ws) => wss.emit('connection', ws)); });
wss.on('connection', (ws) => {
  ws.joined = new Set(); ws.self = new Map();
  const reply = (m, response = {}) => ws.send(JSON.stringify({ topic: m.topic, event: 'phx_reply', payload: { status: 'ok', response }, ref: m.ref, join_ref: m.join_ref }));
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw.toString()); } catch { return; }
    if (m.event === 'heartbeat') return reply(m);
    if (m.event === 'phx_join') { if (!topics.has(m.topic)) topics.set(m.topic, new Set()); topics.get(m.topic).add(ws); ws.joined.add(m.topic); ws.self.set(m.topic, !!(m.payload.config && m.payload.config.broadcast && m.payload.config.broadcast.self)); return reply(m, { postgres_changes: [] }); }
    if (m.event === 'phx_leave') { (topics.get(m.topic) || new Set()).delete(ws); ws.joined.delete(m.topic); return reply(m); }
    if (m.event === 'broadcast') { fan(ws, m.topic, m.payload); return; }
    if (m.event === 'access_token') return;
  });
  ws.on('close', () => { for (const t of ws.joined) (topics.get(t) || new Set()).delete(ws); });
});
server.listen(PORT, () => console.log('emu on', PORT));
