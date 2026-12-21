'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { openDb } = require('../server/db');
const { createApp, attachLive } = require('../server/index.js');
const WebSocket = require('ws');

let server, base, cookie;
const call = async (method, p, body, ck = cookie) => {
  const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(ck ? { Cookie: ck } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie');
  return { status: res.status, data: await res.json().catch(() => ({})), cookie: sc ? sc.split(';')[0] : null };
};
const wsUrl = () => base.replace('http', 'ws') + '/ws';
const open = (qs, headers = {}) => new Promise((res, rej) => { const w = new WebSocket(wsUrl() + qs, { headers }); w.got = []; w.on('message', (m) => w.got.push(JSON.parse(m))); w.on('open', () => res(w)); w.on('error', rej); w.on('unexpected-response', (_q, r) => rej(new Error('HTTP ' + r.statusCode))); });
const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));

test.before(async () => {
  const db = openDb(':memory:', { seedBible: false }); const app = createApp(db, {});
  server = http.createServer(app); attachLive(server, db, app.locals.bus);
  await new Promise((r) => server.listen(0, r)); base = `http://localhost:${server.address().port}`;
  cookie = (await call('POST', '/api/setup', { name: 'A', email: 'a@x.org', password: 'password123' }, '')).cookie;
});
test.after(() => server.close());

test('QR generator produces a valid-looking matrix', async () => {
  const { qrMatrix, qrSvg } = await import('../public/qr.mjs');
  const m = qrMatrix('https://example.org/remote/' + 'ab'.repeat(18));
  assert.equal(m.length, 4 * 5 + 17); // version 5
  assert.ok(m.every((r) => r.length === m.length));
  assert.deepEqual([m[0].slice(0, 7), m[6].slice(0, 7)], [[true, true, true, true, true, true, true], [true, true, true, true, true, true, true]]); // finder pattern
  assert.ok(qrSvg('hi').startsWith('<svg'));
  assert.throws(() => qrMatrix('x'.repeat(400)));
});

test('remote link: needs auth to read, regenerates, page is served', async () => {
  assert.equal((await call('GET', '/api/remote', null, '')).status, 401);
  const a = (await call('GET', '/api/remote')).data; assert.equal(a.token.length, 36);
  assert.equal((await call('GET', '/api/remote')).data.token, a.token); // stable
  const page = await fetch(`${base}/remote/${a.token}`); assert.equal(page.status, 200); assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
});

test('remote commands reach the most recently active operator only; bad input is dropped', async () => {
  const tok = (await call('GET', '/api/remote')).data.token;
  await assert.rejects(open('?role=remote&token=wrong'), /401/);
  const op1 = await open('', { Cookie: cookie }), op2 = await open('', { Cookie: cookie });
  const remote = await open(`?role=remote&token=${tok}`); await wait();
  assert.ok(remote.got.some((m) => m.type === 'presence' && m.operators === 2));
  op1.send(JSON.stringify({ type: 'outline', outline: { service: 'Sunday', groups: [], live: {} } })); await wait();
  assert.ok(remote.got.some((m) => m.type === 'outline' && m.outline.service === 'Sunday'));
  op2.send(JSON.stringify({ type: 'outline', outline: { service: 'Other', groups: [], live: {} } })); await wait(); // op2 is now the active one
  remote.send(JSON.stringify({ type: 'rc', action: 'next' })); await wait();
  assert.ok(op2.got.some((m) => m.type === 'rc' && m.action === 'next')); assert.ok(!op1.got.some((m) => m.type === 'rc'));
  remote.send(JSON.stringify({ type: 'rc', action: 'goto', groupId: 'g1', slideId: 's1' }));
  remote.send(JSON.stringify({ type: 'rc', action: 'mixMusic', value: 5 }));
  remote.send(JSON.stringify({ type: 'rc', action: 'deleteEverything' }));
  remote.send(JSON.stringify({ type: 'rc', action: 'goto', groupId: { x: 1 }, slideId: 's' }));
  remote.send('not json'); await wait();
  const rcs = op2.got.filter((m) => m.type === 'rc');
  assert.deepEqual(rcs.map((m) => m.action), ['next', 'goto', 'mixMusic']); assert.equal(rcs[2].value, 1); // volume clamped
  // a remote can't publish live state, and outputs/remotes can't send commands as operators
  remote.send(JSON.stringify({ type: 'live', payload: { slide: { text: 'hijack' } } })); await wait();
  assert.ok(!op1.got.some((m) => m.type === 'live'));
  // flood control
  for (let i = 0; i < 100; i++) remote.send(JSON.stringify({ type: 'rc', action: 'next' }));
  await wait(300); assert.ok(op2.got.filter((m) => m.type === 'rc').length < 60);
  // no operators -> ack false
  op1.close(); op2.close(); await wait();
  remote.got.length = 0; remote.send(JSON.stringify({ type: 'rc', action: 'prev' })); await wait();
  assert.ok(remote.got.some((m) => m.type === 'rcack' && m.ok === false));
  // regenerate disconnects old remotes
  const closed = new Promise((r) => remote.on('close', (c) => r(c)));
  await call('POST', '/api/remote/regenerate'); assert.equal(await closed, 4001);
  await assert.rejects(open(`?role=remote&token=${tok}`), /401/);
});
