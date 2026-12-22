'use strict';
// The Supabase edge function for Google Slides, and the browser-safe Bible helpers.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const zlib = require('node:zlib');
const core = require('../server/bible-core');

const jwt = (role) => 'Bearer x.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.y';
const req = (body, auth = jwt('authenticated'), method = 'POST') => new Request('http://x/', { method, headers: { authorization: auth, 'content-type': 'application/json' }, body: method === 'POST' ? JSON.stringify(body) : undefined });
const ID = 'A'.repeat(30);
const pptx = fs.readFileSync(__dirname + '/fixtures/sample.pptx');

test('google-slides function: only signed-in people, only Google links, redirects and sizes are checked', async () => {
  const { handle } = await import('../supabase/functions/google-slides/handler.js');
  const seen = [];
  const fetchImpl = async (u) => { seen.push(u); return new Response(pptx, { status: 200 }); };
  const ok = await handle(req({ url: `https://docs.google.com/presentation/d/${ID}/edit` }), { fetchImpl });
  assert.equal(ok.status, 200); assert.equal(Buffer.from(await ok.arrayBuffer()).subarray(0, 2).toString(), 'PK');
  assert.equal(seen[0], `https://docs.google.com/presentation/d/${ID}/export/pptx`);
  assert.equal((await handle(req({ url: `https://docs.google.com/presentation/d/${ID}` }, jwt('anon')), { fetchImpl })).status, 401, 'the public key is not a person');
  assert.equal((await handle(req({ url: `https://docs.google.com/presentation/d/${ID}` }, 'garbage'), { fetchImpl })).status, 401);
  assert.equal((await handle(req({ url: 'https://evil.example.com/presentation/d/' + ID }), { fetchImpl })).status, 400);
  assert.equal((await handle(req({ url: 'http://docs.google.com/presentation/d/' + ID }), { fetchImpl })).status, 400);
  assert.equal((await handle(req(null, jwt('authenticated'), 'GET'), { fetchImpl })).status, 405);
  assert.equal((await handle(new Request('http://x/', { method: 'OPTIONS' }), { fetchImpl })).status, 204);
  const redirect = (loc) => async () => new Response(null, { status: 302, headers: { location: loc } });
  assert.equal((await handle(req({ url: `https://docs.google.com/presentation/d/${ID}` }), { fetchImpl: redirect('https://evil.example.com/x') })).status, 502);
  const priv = await handle(req({ url: `https://docs.google.com/presentation/d/${ID}` }), { fetchImpl: redirect('https://accounts.google.com/signin') });
  assert.equal(priv.status, 403); assert.match((await priv.json()).error, /private/);
  assert.equal((await handle(req({ url: `https://docs.google.com/presentation/d/${ID}` }), { fetchImpl: async () => new Response('', { status: 404 }) })).status, 404);
  assert.equal((await handle(req({ url: `https://docs.google.com/presentation/d/${ID}` }), { fetchImpl: async () => new Response('<html>sign in</html>') })).status, 403);
  assert.equal((await handle(req({ url: `https://docs.google.com/presentation/d/${ID}` }), { fetchImpl: async () => new Response(pptx, { headers: { 'content-length': String(90 * 1024 * 1024) } }) })).status, 413);
  assert.equal((await handle(req({ url: `https://docs.google.com/presentation/d/${ID}` }), { fetchImpl: async () => { throw new Error('down'); } })).status, 502);
});

test('bible-core finds passages, chapter ends and words in plain rows', () => {
  const web = JSON.parse(zlib.gunzipSync(fs.readFileSync(__dirname + '/../server/data/web.json.gz')));
  const rows = []; web.books.forEach((ch, bi) => ch.forEach((vs, ci) => vs.forEach((t, vi) => { if (t) rows.push([bi + 1, ci + 1, vi + 1, t]); })));
  assert.equal(rows.length, 31098);
  const p = core.passageFrom(rows, core.parseReference('John 3:16-18'));
  assert.deepEqual(p.map((v) => v.v), [16, 17, 18]); assert.deepEqual(core.chapterEnds(rows, 43, p), { 3: 36 });
  assert.equal(core.passageFrom(rows, core.parseReference('Psalm 23')).length, 6);
  assert.deepEqual(core.passageFrom(rows, core.parseReference('Genesis 1:1,3')).map((v) => v.v), [1, 3]);
  assert.ok(core.searchRows(rows, 'loved the world').some((h) => h.bookName === 'John' && h.c === 3 && h.v === 16));
  assert.deepEqual(core.searchRows(rows, 'a'), [], 'one-letter words are ignored');
});
