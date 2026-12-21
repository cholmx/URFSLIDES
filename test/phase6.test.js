'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { openDb } = require('../server/db');
const { createApp, attachLive } = require('../server/index.js');
const { mergeGroups } = require('../server/merge');
const WebSocket = require('ws');

const G = (id, title, texts = []) => ({ id, type: 'sermon', title, slides: texts.map((t, i) => ({ id: id + i, text: t })) });

test('merge: independent edits combine, identical edits do not conflict', () => {
  const base = [G('a', 'A', ['1']), G('b', 'B', ['2'])];
  const mine = [G('a', 'A', ['1', 'mine']), G('b', 'B', ['2'])];
  const theirs = [G('a', 'A', ['1']), G('b', 'B2', ['2']), G('c', 'C')];
  const r = mergeGroups(base, mine, theirs);
  assert.equal(r.conflicts.length, 0);
  assert.deepEqual(r.groups.map((g) => g.id), ['a', 'b', 'c']);
  assert.equal(r.groups[0].slides.length, 2); assert.equal(r.groups[1].title, 'B2');
  assert.equal(mergeGroups(base, mine, mine).conflicts.length, 0);
});
test('merge: both changed the same item differently is a conflict; delete vs edit too', () => {
  const base = [G('a', 'A', ['1']), G('b', 'B')];
  const r = mergeGroups(base, [G('a', 'A', ['mine']), G('b', 'B')], [G('a', 'A', ['theirs']), G('b', 'B')]);
  assert.equal(r.conflicts.length, 1); assert.equal(r.conflicts[0].id, 'a'); assert.equal(r.groups[0].slides[0].text, 'theirs');
  const d = mergeGroups(base, [G('a', 'A', ['edited']), G('b', 'B')], [G('b', 'B')]); // they deleted what I edited
  assert.equal(d.conflicts.length, 1); assert.equal(d.conflicts[0].theirs, null);
  const del = mergeGroups(base, [G('b', 'B')], base); // only I deleted: no conflict
  assert.equal(del.conflicts.length, 0); assert.deepEqual(del.groups.map((g) => g.id), ['b']);
});
test('merge: reorder by one side is kept, additions are slotted next to their neighbours', () => {
  const base = [G('a', 'A'), G('b', 'B'), G('c', 'C')];
  assert.deepEqual(mergeGroups(base, [G('c', 'C'), G('a', 'A'), G('b', 'B')], base).groups.map((g) => g.id), ['c', 'a', 'b']);
  assert.deepEqual(mergeGroups(base, [G('c', 'C'), G('a', 'A'), G('b', 'B')], [...base, G('d', 'D')]).groups.map((g) => g.id), ['c', 'd', 'a', 'b']);
  assert.deepEqual(mergeGroups(base, [G('a', 'A'), G('x', 'X'), G('b', 'B'), G('c', 'C')], [G('a', 'A'), G('b', 'B'), G('c', 'C'), G('d', 'D')]).groups.map((g) => g.id), ['a', 'x', 'b', 'c', 'd']);
});

let server, base, cookie, app;
const call = async (method, p, body, ck = cookie) => {
  const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(ck ? { Cookie: ck } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie');
  return { status: res.status, data: await res.json().catch(() => ({})), cookie: sc ? sc.split(';')[0] : null };
};
test.before(async () => {
  const db = openDb(':memory:', { seedBible: false });
  app = createApp(db, {}); server = http.createServer(app); attachLive(server, db, app.locals.bus);
  await new Promise((r) => server.listen(0, r)); base = `http://localhost:${server.address().port}`;
  cookie = (await call('POST', '/api/setup', { name: 'Ann', email: 'a@x.org', password: 'password123' }, '')).cookie;
});
test.after(() => server.close());

test('saving from an old version merges automatically; real conflicts return both sides', async () => {
  const svc = (await call('POST', '/api/services', { title: 'S' })).data;
  const v2 = (await call('PUT', `/api/services/${svc.id}`, { baseVersion: 1, groups: [G('a', 'A', ['1']), G('b', 'B')] })).data; // base for both editors
  // editor 2 saves on top of v2
  const v3 = await call('PUT', `/api/services/${svc.id}`, { baseVersion: 2, groups: [G('a', 'A', ['1']), G('b', 'B'), G('c', 'Theirs new')] });
  assert.equal(v3.status, 200);
  // editor 1 (still on v2) edits a different item -> merged
  const m = await call('PUT', `/api/services/${svc.id}`, { baseVersion: 2, groups: [G('a', 'A', ['1', 'edited by me']), G('b', 'B')] });
  assert.equal(m.status, 200); assert.equal(m.data.merged, true); assert.equal(m.data.mergedWith, 'Ann');
  assert.deepEqual(m.data.groups.map((g) => g.id), ['a', 'b', 'c']); assert.equal(m.data.groups[0].slides.length, 2);
  // now a true conflict: both edit item b from v4
  const cur = (await call('GET', `/api/services/${svc.id}`)).data;
  await call('PUT', `/api/services/${svc.id}`, { baseVersion: cur.version, groups: cur.groups.map((g) => (g.id === 'b' ? G('b', 'B theirs') : g)) });
  const c = await call('PUT', `/api/services/${svc.id}`, { baseVersion: cur.version, groups: cur.groups.map((g) => (g.id === 'b' ? G('b', 'B mine') : g)) });
  assert.equal(c.status, 409); assert.equal(c.data.conflicts.length, 1); assert.equal(c.data.conflicts[0].mine.title, 'B mine'); assert.equal(c.data.conflicts[0].theirs.title, 'B theirs');
  assert.equal(c.data.merged.groups.find((g) => g.id === 'b').title, 'B theirs');
  // unknown base version cannot be merged
  assert.equal((await call('PUT', `/api/services/${svc.id}`, { baseVersion: 999, groups: [] })).status, 409);
});

test('service import via groups, full backup (admin), output status and mirrored outputs', async () => {
  const imp = await call('POST', '/api/services', { title: 'Imported', groups: [G('x', 'X', ['hi'])] });
  assert.equal(imp.status, 201); assert.equal(imp.data.groups[0].slides[0].text, 'hi');
  assert.equal((await call('POST', '/api/services', { title: 'Bad', groups: 'nope' })).status, 400);
  const bk = await call('GET', '/api/backup'); assert.equal(bk.status, 200); assert.ok(bk.data.services.length >= 2); assert.ok(!JSON.stringify(bk.data).includes('"token"'));
  assert.equal((await call('GET', '/api/backup', null, '')).status, 401);
  const outs = (await call('GET', '/api/outputs')).data;
  const wsUrl = base.replace('http', 'ws') + '/ws';
  const w = new WebSocket(`${wsUrl}?role=output&token=${outs[0].token}`); await new Promise((r) => w.on('open', r));
  const st = (await call('GET', '/api/outputs/status')).data;
  assert.equal(st.outputs.find((o) => o.id === outs[0].id).connected, 1);
  const bak = (await call('POST', '/api/outputs', { name: 'Backup', config: { kind: 'main', mirrorOf: outs[0].id, ratio: '4:3' } })).data;
  await call('PUT', `/api/outputs/${outs[0].id}`, { config: { ratio: '16:10' } });
  const cfg = (await call('GET', `/api/output-config/${bak.token}`, null, '')).data.config;
  assert.equal(cfg.ratio, '16:10'); assert.equal(cfg.mirrorOf, outs[0].id);
  w.close();
});

test('merge ignores key order (JSON stored by Postgres comes back reordered)', () => {
  const { mergeGroups } = require('../server/merge');
  const base = [{ id: 'a', title: 'One', slides: [{ id: 's', text: 'x', kind: '' }] }];
  const mine = [{ title: 'One', id: 'a', slides: [{ kind: '', text: 'x', id: 's' }] }];
  const theirs = [{ id: 'a', title: 'One!', slides: [{ id: 's', text: 'x', kind: '' }] }];
  const r = mergeGroups(base, mine, theirs);
  assert.equal(r.conflicts.length, 0); assert.equal(r.groups[0].title, 'One!');
});
