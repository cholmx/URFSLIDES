'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { WebSocket } = require('ws');
const { start } = require('../server/index.js');

let ctx, base, cookie = '';
const call = async (method, path, body, ck = cookie) => {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(ck ? { Cookie: ck } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie');
  return { status: res.status, data: await res.json().catch(() => ({})), cookie: sc ? sc.split(';')[0] : null };
};

test.before(async () => { ctx = await start({ port: 0, dbFile: ':memory:' }); base = `http://localhost:${ctx.port}`; });
test.after(() => ctx.server.close());

test('requires setup, then login protects the API', async () => {
  assert.equal((await call('GET', '/api/status')).data.needsSetup, true);
  assert.equal((await call('GET', '/api/songs')).status, 401);
  assert.equal((await call('POST', '/api/setup', { name: 'A', email: 'a@x.org', password: 'short' })).status, 400);
  const r = await call('POST', '/api/setup', { name: 'Admin', email: 'a@x.org', password: 'password123', churchName: 'Grace' });
  assert.equal(r.status, 200); cookie = r.cookie;
  assert.equal((await call('POST', '/api/setup', { name: 'B', email: 'b@x.org', password: 'password123' })).status, 403);
  const st = (await call('GET', '/api/status')).data;
  assert.equal(st.user.isAdmin, true); assert.equal(st.church.name, 'Grace');
});

test('login: wrong password rejected, right password accepted, rate limited', async () => {
  assert.equal((await call('POST', '/api/login', { email: 'a@x.org', password: 'nope' }, '')).status, 401);
  assert.equal((await call('POST', '/api/login', { email: 'a@x.org', password: 'password123' }, '')).status, 200);
  let last; for (let i = 0; i < 10; i++) last = await call('POST', '/api/login', { email: 'z@x.org', password: 'bad' }, '');
  assert.equal(last.status, 429);
});

test('admin adds team member who can log in but not manage users', async () => {
  assert.equal((await call('POST', '/api/users', { name: 'Sam', email: 'sam@x.org', password: 'password123' })).status, 201);
  assert.equal((await call('POST', '/api/users', { name: 'Sam', email: 'sam@x.org', password: 'password123' })).status, 409);
  const l = await call('POST', '/api/login', { email: 'sam@x.org', password: 'password123' }, '');
  assert.equal(l.status, 200);
  assert.equal((await call('GET', '/api/users', null, l.cookie)).status, 403);
  assert.equal((await call('GET', '/api/songs', null, l.cookie)).status, 200);
});

test('songs and services CRUD with version conflict detection', async () => {
  const song = (await call('POST', '/api/songs', { title: 'Amazing Grace', sections: [{ kind: 'verse', label: 'Verse 1', text: 'Amazing grace' }] })).data;
  assert.equal(song.sections[0].label, 'Verse 1');
  const svc = (await call('POST', '/api/services', { title: 'Sunday', date: '2026-12-27' })).data;
  const groups = [{ id: 'g1', type: 'song', title: 'Amazing Grace', songId: song.id, slides: [{ id: 's1', text: 'Amazing grace', kind: 'verse', label: 'Verse 1' }] }];
  const put1 = await call('PUT', `/api/services/${svc.id}`, { title: 'Sunday', date: '2026-12-27', groups, baseVersion: svc.version });
  assert.equal(put1.status, 200); assert.equal(put1.data.version, 2);
  const stale = await call('PUT', `/api/services/${svc.id}`, { title: 'X', groups: [{ id: 'g1', type: 'sermon', title: 'Different', slides: [] }], baseVersion: 1 });
  assert.equal(stale.status, 409); assert.equal(stale.data.current.groups[0].title, 'Amazing Grace');
  const vers = (await call('GET', `/api/services/${svc.id}/versions`)).data;
  assert.equal(vers.length, 2);
  const restored = (await call('POST', `/api/services/${svc.id}/versions/${vers[1].id}/restore`)).data;
  assert.equal(restored.groups.length, 0);
  const copy = (await call('POST', '/api/services', { title: 'Copy', copyFrom: svc.id })).data;
  assert.equal(copy.groups.length, 0);
});

test('invalid group payload rejected, bad types normalised', async () => {
  const svc = (await call('POST', '/api/services', { title: 'T' })).data;
  assert.equal((await call('PUT', `/api/services/${svc.id}`, { groups: 'nope', baseVersion: 1 })).status, 400);
  const r = await call('PUT', `/api/services/${svc.id}`, { groups: [{ id: 'a', type: '<script>', slides: [] }], baseVersion: 1 });
  assert.equal(r.data.groups[0].type, 'sermon');
});

test('websocket: output needs a valid token and receives operator live updates', async () => {
  const outputs = (await call('GET', '/api/outputs')).data;
  const wsUrl = `ws://localhost:${ctx.port}/ws`;
  const bad = new WebSocket(`${wsUrl}?role=output&token=wrong`);
  await new Promise((res) => { bad.on('error', res); bad.on('unexpected-response', res); });
  const out = new WebSocket(`${wsUrl}?role=output&token=${outputs[0].token}`);
  await new Promise((r) => out.on('open', r));
  const op = new WebSocket(wsUrl, { headers: { Cookie: cookie } });
  await new Promise((r) => op.on('open', r));
  const got = new Promise((r) => out.on('message', (d) => r(JSON.parse(d.toString()))));
  op.send(JSON.stringify({ type: 'live', payload: { by: 'c1', n: 1, mode: 'slide', slide: { text: 'Hello' } } }));
  const msg = await got;
  assert.equal(msg.payload.slide.text, 'Hello');
  // outputs cannot publish
  out.send(JSON.stringify({ type: 'live', payload: { by: 'evil', n: 1, slide: { text: 'hack' } } }));
  await new Promise((r) => setTimeout(r, 100));
  const late = new WebSocket(`${wsUrl}?role=output&token=${outputs[0].token}`);
  const first = await new Promise((r) => late.on('message', (d) => r(JSON.parse(d.toString()))));
  assert.equal(first.payload.slide.text, 'Hello'); // late joiners get current state
  [out, op, late].forEach((w) => w.close());
});

test('lyrics parser: labels, repeats and splitting', async () => {
  const { parseLyrics, sectionsToSlides } = await import('../public/lib.mjs');
  const s = parseLyrics('Verse 1\nLine a\nLine b\n\nChorus\nSing\nout\n\nVerse 2\nMore\n\nChorus\n\nBridge\nB line');
  assert.deepEqual(s.map((x) => x.label), ['Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Bridge']);
  assert.equal(s[3].text, 'Sing\nout');
  const un = parseLyrics('First\nblock\n\nSecond\nblock');
  assert.deepEqual(un.map((x) => x.label), ['Verse 1', 'Verse 2']);
  const slides = sectionsToSlides([{ kind: 'verse', label: 'Verse 1', text: '1\n2\n3\n4\n5\n6' }], 4);
  assert.equal(slides.length, 2); assert.equal(slides[1].label, 'Verse 1 (2/2)');
});
