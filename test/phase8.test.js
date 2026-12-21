'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { openDb } = require('../server/db');
const { createApp } = require('../server/index.js');

const sample = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.pptx'));
let server, base, cookie, calls, script;
const fakeFetch = async (url, opts) => { calls.push(String(url)); return script(String(url), opts); };
const resp = (status, headers, body) => new Response(body, { status, headers });
const call = async (method, p, body, ck = cookie) => {
  const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(ck ? { Cookie: ck } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie');
  return { status: res.status, res, cookie: sc ? sc.split(';')[0] : null, data: res.headers.get('content-type')?.includes('json') ? await res.json() : null };
};
test.before(async () => {
  server = http.createServer(createApp(openDb(':memory:', { seedBible: false }), { fetchImpl: fakeFetch }));
  await new Promise((r) => server.listen(0, r)); base = `http://localhost:${server.address().port}`;
  cookie = (await call('POST', '/api/setup', { name: 'A', email: 'a@x.org', password: 'password123' }, '')).cookie;
});
test.after(() => server.close());

test('pptx reader: text order, entities, titles, pictures, empty slides', async () => {
  const { parsePptx } = await import('../public/pptx.mjs');
  const { slides } = await parsePptx(sample);
  assert.equal(slides.length, 4);
  assert.equal(slides[0].title, 'Welcome & news'); assert.ok(slides[0].body.includes('Coffee at 9 <join us>\nSecond line'));
  assert.equal(slides[1].body, ''); assert.equal(slides[1].images.length, 1); assert.equal(slides[1].images[0].ext, 'png');
  const bytes = await slides[1].images[0].bytes(); assert.equal(Buffer.from(bytes).subarray(1, 4).toString(), 'PNG');
  assert.equal(slides[2].title, 'Camp sign-up'); assert.ok(slides[2].body.includes('Register online')); assert.equal(slides[2].images.length, 1);
  assert.equal(slides[3].body, ''); assert.equal(slides[3].images.length, 0);
  await assert.rejects(parsePptx(Buffer.from('definitely not a zip file at all, just text.')), /not a \.pptx/);
});

test('google slides proxy: only google links, follows safe redirects, explains private decks', async () => {
  const id = 'a'.repeat(30);
  assert.equal((await call('POST', '/api/import/google-slides', { url: 'https://evil.example.com/presentation/d/' + id })).status, 400);
  assert.equal((await call('POST', '/api/import/google-slides', { url: 'http://docs.google.com/presentation/d/' + id })).status, 400);
  assert.equal((await call('POST', '/api/import/google-slides', { url: `https://docs.google.com/presentation/d/${id}/edit` }, '')).status, 401);
  calls = []; script = (u) => (u.includes('/export/pptx') ? resp(307, { location: 'https://doc-0g-slides.googleusercontent.com/export/abc' }) : resp(200, { 'content-type': 'application/octet-stream' }, sample));
  const ok = await call('POST', '/api/import/google-slides', { url: `https://docs.google.com/presentation/d/${id}/edit?usp=sharing` });
  assert.equal(ok.status, 200); assert.equal(Buffer.from(await ok.res.arrayBuffer()).length, sample.length);
  assert.equal(calls[0], `https://docs.google.com/presentation/d/${id}/export/pptx`); assert.equal(calls.length, 2);
  script = () => resp(302, { location: 'https://169.254.169.254/latest' }); assert.equal((await call('POST', '/api/import/google-slides', { url: `https://docs.google.com/presentation/d/${id}` })).status, 502);
  script = () => resp(302, { location: 'https://accounts.google.com/ServiceLogin' }); const priv = await call('POST', '/api/import/google-slides', { url: `https://docs.google.com/presentation/d/${id}` });
  assert.equal(priv.status, 403); assert.match(priv.data.error, /Anyone with the link/);
  script = () => resp(200, { 'content-type': 'text/html' }, '<html>sign in</html>'); assert.equal((await call('POST', '/api/import/google-slides', { url: `https://docs.google.com/presentation/d/${id}` })).status, 403);
  script = () => resp(404, {}, ''); assert.equal((await call('POST', '/api/import/google-slides', { url: `https://docs.google.com/presentation/d/${id}` })).status, 404);
  script = () => { throw new Error('boom'); }; assert.equal((await call('POST', '/api/import/google-slides', { url: `https://docs.google.com/presentation/d/${id}` })).status, 502);
});
