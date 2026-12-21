'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { openDb } = require('../server/db');
const { createApp, attachLive } = require('../server/index.js');
const { cleanConfig } = require('../server/outputs');
const WebSocket = require('ws');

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
  cookie = (await call('POST', '/api/setup', { name: 'A', email: 'a@x.org', password: 'password123' }, '')).cookie;
});
test.after(() => server.close());

test('config validation clamps values and only streams can be transparent', () => {
  const c = cleanConfig({ kind: 'main', transparent: true, band: 999, inset: -5, width: 'x', pos: 'weird', ratio: '21:9' });
  assert.equal(c.transparent, false); assert.equal(c.band, 100); assert.equal(c.inset, 0); assert.equal(c.width, 88); assert.equal(c.pos, 'bottom'); assert.equal(c.ratio, '16:9');
  const s = cleanConfig({ kind: 'stream', transparent: true, pos: 'top', ratio: '4:3' });
  assert.equal(s.fade, 250); assert.equal(cleanConfig({ fade: 500 }).fade, 500); assert.equal(cleanConfig({ fade: 9999 }).fade, 250); assert.equal(s.transparent, true); assert.equal(s.pos, 'top'); assert.equal(s.ratio, '4:3'); assert.equal(s.audio, false);
});

test('outputs: create, update, public config by token, regenerate, delete', async () => {
  let list = (await call('GET', '/api/outputs')).data;
  assert.equal(list.length, 1); assert.equal(list[0].config.kind, 'main');
  assert.equal((await call('GET', '/api/outputs', null, '')).status, 401);
  const made = await call('POST', '/api/outputs', { name: 'Stream', config: { kind: 'stream', transparent: true, pos: 'bottom', ratio: '16:10' } });
  assert.equal(made.status, 201); assert.equal(made.data.config.transparent, true);
  const upd = await call('PUT', `/api/outputs/${made.data.id}`, { config: { band: 30, inset: 8 } });
  assert.equal(upd.data.config.band, 30); assert.equal(upd.data.config.ratio, '16:10'); assert.equal(upd.data.config.transparent, true);
  assert.equal((await call('PUT', `/api/outputs/${made.data.id}`, { name: '  ' })).status, 400);
  const pub = await call('GET', `/api/output-config/${made.data.token}`, null, ''); // output pages have no login
  assert.equal(pub.status, 200); assert.equal(pub.data.config.band, 30);
  assert.equal((await call('GET', '/api/output-config/nope', null, '')).status, 404);
  // switching away from stream drops transparency
  assert.equal((await call('PUT', `/api/outputs/${made.data.id}`, { config: { kind: 'stage' } })).data.config.transparent, false);
  const re = await call('POST', `/api/outputs/${made.data.id}/regenerate`);
  assert.notEqual(re.data.token, made.data.token);
  assert.equal((await call('GET', `/api/output-config/${made.data.token}`, null, '')).status, 404);
  assert.equal((await call('DELETE', `/api/outputs/${made.data.id}`)).status, 200);
  assert.equal((await call('DELETE', `/api/outputs/${list[0].id}`)).status, 400); // keep at least one
});

test('config change is pushed to that output only, revoked links are disconnected', async () => {
  const a = (await call('GET', '/api/outputs')).data[0];
  const b = (await call('POST', '/api/outputs', { name: 'B' })).data;
  const wsUrl = base.replace('http', 'ws') + '/ws';
  const open = (tok) => new Promise((res) => { const w = new WebSocket(`${wsUrl}?role=output&token=${tok}`); const got = []; w.on('message', (m) => got.push(JSON.parse(m))); w.on('open', () => res({ w, got })); });
  const A = await open(a.token), B = await open(b.token);
  await call('PUT', `/api/outputs/${b.id}`, { config: { ratio: '4:3' } });
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(B.got.some((m) => m.type === 'config')); assert.ok(!A.got.some((m) => m.type === 'config'));
  const closed = new Promise((r) => B.w.on('close', (code) => r(code)));
  await call('POST', `/api/outputs/${b.id}/regenerate`);
  assert.equal(await closed, 4001);
  A.w.close();
});

test('video background themes are validated', async () => {
  const hash = 'a'.repeat(64);
  const ok = await call('POST', '/api/themes', { name: 'Loop', type: 'video', video: hash + '.mp4', dim: 40 });
  assert.equal(ok.status, 201); assert.equal(ok.data.type, 'video'); assert.equal(ok.data.video, hash + '.mp4');
  const bad = await call('POST', '/api/themes', { name: 'Bad', type: 'video', video: '../../etc/passwd' });
  assert.equal(bad.data.video, '');
  const mov = await call('POST', '/api/themes', { name: 'Mov', type: 'video', video: hash + '.mov' });
  assert.equal(mov.data.video, '');
});

test('phase 5 fields: loop, countdown and date-limited slides are validated', async () => {
  const groups = [
    { id: 'g1', type: 'looping', title: 'Loop', loop: { on: true, seconds: 999 }, countdown: { mode: 'time', time: '25:99', weekly: true, days: [0, 3, 9, 'x'], label: 'Service starts in' }, slides: [{ id: 's1', text: 'a', from: '2026-01-01', to: 'junk' }] },
    { id: 'g2', type: 'countdown', title: 'CD', countdown: { mode: 'duration', minutes: 5000, seconds: 70 }, slides: [] },
    { id: 'g3', type: 'nonsense', title: 'x', loop: 'no', countdown: 5, slides: [] },
  ];
  const svc = (await call('POST', '/api/services', { title: 'P5' })).data;
  const put = await call('PUT', `/api/services/${svc.id}`, { groups, baseVersion: svc.version });
  assert.equal(put.status, 200);
  const got = (await call('GET', `/api/services/${svc.id}`)).data.groups;
  assert.deepEqual(got[0].loop, { on: true, seconds: 120 });
  assert.equal(got[0].countdown.time, '10:00'); assert.deepEqual(got[0].countdown.days, [0, 3]); assert.equal(got[0].countdown.label, 'Service starts in');
  assert.equal(got[0].slides[0].from, '2026-01-01'); assert.equal(got[0].slides[0].to, '');
  assert.equal(got[1].type, 'countdown'); assert.equal(got[1].countdown.minutes, 600); assert.equal(got[1].countdown.seconds, 59);
  assert.equal(got[2].type, 'sermon'); assert.equal(got[2].loop, null); assert.equal(got[2].countdown, null);
});

test('countdown targets: weekly recurrence, one-off dates, durations, formatting, slide windows', async () => {
  const { countdownTarget, fmtCountdown, slideActive } = await import('../public/lib.mjs');
  const now = new Date(2026, 11, 21, 9, 0, 0).getTime(); // Monday 21 Dec 2026, 9:00 local
  const sun10 = countdownTarget({ mode: 'time', time: '10:00', weekly: true, days: [0] }, now);
  assert.equal(new Date(sun10).getDay(), 0); assert.equal(new Date(sun10).getDate(), 27); assert.equal(new Date(sun10).getHours(), 10);
  assert.equal(new Date(countdownTarget({ mode: 'time', time: '09:30', weekly: true, days: [1] }, now)).getDate(), 21); // later today
  assert.equal(new Date(countdownTarget({ mode: 'time', time: '08:00', weekly: true, days: [1] }, now)).getDate(), 28); // already passed: next week
  assert.equal(countdownTarget({ mode: 'time', time: '10:00', weekly: false, date: '2026-12-01' }, now), null);
  assert.ok(countdownTarget({ mode: 'time', time: '10:00', weekly: false, date: '2026-12-25' }, now) > now);
  assert.equal(countdownTarget({ mode: 'duration', minutes: 5, seconds: 30 }, now), now + 330000);
  assert.equal(fmtCountdown(330000), '5:30'); assert.equal(fmtCountdown(3725000), '1:02:05'); assert.equal(fmtCountdown(-5), '0:00');
  assert.equal(slideActive({ from: '2026-12-25' }, '2026-12-21'), false); assert.equal(slideActive({ to: '2026-12-20' }, '2026-12-21'), false);
  assert.equal(slideActive({ from: '2026-12-01', to: '2026-12-31' }, '2026-12-21'), true); assert.equal(slideActive({}, '2026-12-21'), true);
});

test('service templates: save, start a service from one (fresh ids), replace by name, delete', async () => {
  const svc = (await call('POST', '/api/services', { title: 'Sunday' })).data;
  const groups = [{ id: 'g1', type: 'welcome', title: 'Welcome', slides: [{ id: 's1', text: 'Welcome' }] }, { id: 'g2', type: 'song', title: 'Song slot', slides: [] }];
  await call('PUT', `/api/services/${svc.id}`, { baseVersion: svc.version, groups });
  const t = await call('POST', '/api/templates', { name: 'Sunday morning', fromService: svc.id });
  assert.equal(t.status, 201);
  assert.equal((await call('POST', '/api/templates', { name: '  ', fromService: svc.id })).status, 400);
  assert.equal((await call('POST', '/api/templates', { name: 'X', fromService: 99999 })).status, 404);
  const list = (await call('GET', '/api/templates')).data; assert.equal(list[0].name, 'Sunday morning'); assert.equal(list[0].items, 2);
  const made = await call('POST', '/api/services', { title: 'Dec 28', date: '2026-12-28', templateId: t.data.id });
  assert.equal(made.status, 201); assert.deepEqual(made.data.groups.map((g) => g.title), ['Welcome', 'Song slot']);
  assert.notEqual(made.data.groups[0].id, 'g1'); assert.notEqual(made.data.groups[0].slides[0].id, 's1');
  const again = await call('POST', '/api/templates', { name: 'sunday MORNING', fromService: svc.id }); assert.equal(again.status, 200); assert.equal(again.data.replaced, true);
  assert.equal((await call('GET', '/api/templates')).data.length, 1);
  assert.equal((await call('POST', '/api/services', { title: 'x', templateId: 9999 })).status, 404);
  assert.equal((await call('DELETE', `/api/templates/${t.data.id}`)).status, 200); assert.equal((await call('GET', '/api/templates')).data.length, 0);
  assert.equal((await call('GET', '/api/templates', null, '')).status, 401);
});

test('bulk song import: endpoint saves many at once, skips empties', async () => {
  const lyrics = 'Verse 1\nAmazing grace\nHow sweet\n\nChorus\nPraise Him';
  const { parseLyrics } = await import('../public/lib.mjs');
  const r = await call('POST', '/api/songs/bulk', { songs: [
    { title: 'One', lyrics, sections: parseLyrics(lyrics), ccli: '123' }, { title: 'Two', lyrics, sections: parseLyrics(lyrics) }, { title: '', sections: [] }, { title: 'Empty', sections: [] }] });
  assert.equal(r.status, 201); assert.equal(r.data.imported, 2); assert.equal(r.data.skipped, 2);
  assert.equal(r.data.songs[0].sections.length, 2); assert.equal(r.data.songs[0].ccli, '123');
  assert.equal((await call('POST', '/api/songs/bulk', { songs: [] })).status, 400);
  assert.equal((await call('POST', '/api/songs/bulk', { songs: [{ title: 'x' }] }, '')).status, 401);
});

test('song file parser: plain text, several songs, ChordPro, OpenSong', async () => {
  const { parseSongText } = await import('../public/songimport.mjs');
  const plain = parseSongText('How_Great.txt', 'Verse 1\nG  C  D\nHow great is our God\n\nChorus\nSing');
  assert.equal(plain.length, 1); assert.equal(plain[0].title, 'How Great'); assert.ok(!plain[0].lyrics.includes('G  C'));
  const multi = parseSongText('all.txt', 'Song A\nCCLI: 42\nVerse 1\nLine a\n---\nSong B\nVerse 1\nLine b');
  assert.deepEqual(multi.map((s) => s.title), ['Song A', 'Song B']); assert.equal(multi[0].ccli, '42'); assert.ok(multi[1].lyrics.startsWith('Verse 1'));
  const cho = parseSongText('x.cho', '{title: Cho Song}\n{copyright: Me}\n{start_of_chorus}\n[G]Hello [C]world\n{end_of_chorus}');
  assert.equal(cho[0].title, 'Cho Song'); assert.equal(cho[0].copyright, 'Me'); assert.equal(cho[0].lyrics, 'Chorus\nHello world');
  const os = parseSongText('Song', '<song><title>Open &amp; Song</title><ccli>9</ccli><lyrics>[V1]\n.G C\n First line\n Second\n\n[C]\n Sing it</lyrics></song>');
  assert.equal(os[0].title, 'Open & Song'); assert.equal(os[0].ccli, '9'); assert.equal(os[0].lyrics, 'Verse 1\nFirst line\nSecond\n\nChorus\nSing it');
  assert.deepEqual(parseSongText('empty.txt', '   '), []);
});
