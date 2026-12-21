'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { openDb } = require('../server/db');
const { createApp } = require('../server/index.js');
const { parseFaces, validFamily } = require('../server/fonts.js');

const FIXTURE_CSS = `/* cyrillic */
@font-face { font-family: 'Lora'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/s/lora/v1/cyr.woff2) format('woff2'); unicode-range: U+0400-045F; }
/* latin */
@font-face { font-family: 'Lora'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/s/lora/v1/lat.woff2) format('woff2'); unicode-range: U+0000-00FF; }
/* khmer */
@font-face { font-family: 'Lora'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/s/lora/v1/khm.woff2) format('woff2'); }
/* latin */
@font-face { font-family: 'Lora'; font-style: normal; font-weight: 700; src: url(https://evil.example.com/x.woff2) format('woff2'); }
`;
const woff2 = (tag) => Buffer.concat([Buffer.from('wOF2'), Buffer.from(tag)]);

let server, base, cookie, calls, fontDir;
const mockFetch = async (url) => {
  calls.push(String(url));
  const u = new URL(url);
  if (u.host === 'fonts.googleapis.com') {
    if (u.searchParams.get('family').startsWith('Nope')) return new Response('', { status: 400 });
    if (u.searchParams.get('family').startsWith('Down')) throw new Error('network');
    if (u.searchParams.get('family').includes('wght@300;400;600;700;800')) return new Response('bad weights', { status: 400 }); // forces the fallback
    return new Response(FIXTURE_CSS, { status: 200 });
  }
  if (u.host === 'fonts.gstatic.com') return new Response(woff2(u.pathname), { status: 200 });
  throw new Error('unexpected host ' + u.host);
};
const call = async (method, p, body, ck = cookie) => {
  const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(ck ? { Cookie: ck } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie');
  const ct = res.headers.get('content-type') || '';
  return { status: res.status, ct, data: ct.includes('json') ? await res.json() : await res.text(), cookie: sc ? sc.split(';')[0] : null };
};

test.before(async () => {
  fontDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wpf-'));
  calls = [];
  const app = createApp(openDb(':memory:'), { fontDir, fetchImpl: mockFetch });
  server = http.createServer(app); await new Promise((r) => server.listen(0, r)); base = `http://localhost:${server.address().port}`;
  const r = await call('POST', '/api/setup', { name: 'A', email: 'a@x.org', password: 'password123' }, ''); cookie = r.cookie;
});
test.after(() => server.close());

test('themes: create, validate, update, delete resets default', async () => {
  assert.equal((await call('POST', '/api/themes', { type: 'solid' })).status, 400); // needs a name
  const t = (await call('POST', '/api/themes', { name: 'Warm', type: 'gradient', c1: '#112233', c2: 'not-a-color', angle: 999, font: 'serif', margin: 99, align: 'weird' })).data;
  assert.match(t.id, /^custom:\d+$/); assert.equal(t.c2, '#0e4a63'); assert.equal(t.angle, 360); assert.equal(t.margin, 20); assert.equal(t.align, 'center');
  await call('PUT', '/api/church', { defaultTheme: t.id });
  assert.equal((await call('GET', '/api/status')).data.church.defaultTheme, t.id);
  assert.equal((await call('PUT', '/api/church', { defaultTheme: 'evil;drop' })).status, 400);
  const svc = (await call('POST', '/api/services', { title: 'S', theme: t.id })).data; assert.equal(svc.theme, t.id);
  await call('DELETE', '/api/themes/' + t.id.split(':')[1]);
  assert.equal((await call('GET', '/api/status')).data.church.defaultTheme, 'preset:midnight');
  assert.equal((await call('GET', '/api/services/' + svc.id)).data.theme, '');
});

test('themes accept imported-font keys but reject junk', async () => {
  const ok = (await call('POST', '/api/themes', { name: 'GF', font: 'gf:Montserrat' })).data; assert.equal(ok.font, 'gf:Montserrat');
  const bad = (await call('POST', '/api/themes', { name: 'Bad', font: 'gf:x"};body{display:none' })).data; assert.equal(bad.font, 'system');
});

test('song arrangement and slides-per-slide are validated and stored', async () => {
  const sections = [{ kind: 'verse', label: 'Verse 1', text: 'a' }, { kind: 'chorus', label: 'Chorus', text: 'b' }];
  const s = (await call('POST', '/api/songs', { title: 'T', sections, arrangement: [0, 1, 1, 7, -2, 'x', 0], perSlide: 99 })).data;
  assert.deepEqual(s.arrangement, [0, 1, 1, 0]); assert.equal(s.perSlide, 4);
  const u = (await call('PUT', '/api/songs/' + s.id, { title: 'T', sections, arrangement: [1, 0], perSlide: 2 })).data;
  assert.deepEqual(u.arrangement, [1, 0]); assert.equal(u.perSlide, 2);
});

test('font import: downloads only latin-family subsets from Google hosts, serves locally', async () => {
  calls.length = 0;
  const r = await call('POST', '/api/fonts', { family: 'Lora' });
  assert.equal(r.status, 201); assert.equal(r.data.family, 'Lora');
  assert.ok(calls.some((c) => c.includes('wght@400;700')), 'falls back to fewer weights when Google refuses');
  const fetched = calls.filter((c) => c.includes('gstatic'));
  assert.deepEqual(fetched.sort(), ['https://fonts.gstatic.com/s/lora/v1/cyr.woff2', 'https://fonts.gstatic.com/s/lora/v1/lat.woff2']); // no khmer, no evil host
  assert.ok(!calls.some((c) => c.includes('evil.example.com')));
  const css = (await call('GET', '/fonts.css', null, '')).data; // public: outputs have no login
  assert.match(css, /font-family:"Lora"/); assert.match(css, /url\(\/fonts\/[a-f0-9]{32}\.woff2\)/);
  const file = /url\((\/fonts\/[a-f0-9]{32}\.woff2)\)/.exec(css)[1];
  const f = await fetch(base + file); assert.equal(f.status, 200); assert.equal(f.headers.get('content-type'), 'font/woff2');
  assert.equal((await fetch(base + '/fonts/..%2F..%2Fetc%2Fpasswd')).status, 404);
  assert.equal((await fetch(base + '/fonts/notahash.woff2')).status, 404);
  assert.equal((await call('GET', '/api/fonts')).data[0].family, 'Lora');
});

test('font import: validation, duplicates, errors', async () => {
  assert.equal((await call('POST', '/api/fonts', { family: '../../etc' })).status, 400);
  assert.equal((await call('POST', '/api/fonts', { family: 'a' })).status, 400);
  assert.equal((await call('POST', '/api/fonts', { family: 'lora' })).status, 409);
  assert.equal((await call('POST', '/api/fonts', { family: 'Nope Font' })).status, 404);
  assert.equal((await call('POST', '/api/fonts', { family: 'Down Font' })).status, 502);
  assert.equal((await call('POST', '/api/fonts', { family: 'Lora' }, '')).status, 401); // requires login
});

test('font removal deletes the files', async () => {
  const [f] = (await call('GET', '/api/fonts')).data;
  assert.ok(fs.readdirSync(fontDir).length >= 2);
  await call('DELETE', '/api/fonts/' + f.id);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(fs.readdirSync(fontDir).length, 0);
  assert.equal((await call('GET', '/fonts.css', null, '')).data.trim(), '');
});

test('parseFaces / validFamily', () => {
  assert.equal(parseFaces(FIXTURE_CSS).length, 3); // evil host dropped
  assert.ok(validFamily('Open Sans') && validFamily('Roboto Slab') && !validFamily('x"y') && !validFamily('') && !validFamily('A'.repeat(70)));
});

test('lib: textToSlides, arrangement, theme css', async () => {
  const lib = await import('../public/lib.mjs');
  assert.equal(lib.textToSlides('a\nb\n\nc').length, 2);
  assert.equal(lib.textToSlides('a\nb\nc', 'line').length, 3);
  assert.deepEqual(lib.textToSlides('1\n2\n3\n4\n5', 2).map((s) => s.text), ['1\n2', '3\n4', '5']);
  assert.equal(lib.textToSlides('   ').length, 0);
  const secs = [{ kind: 'verse', label: 'V1', text: 'a' }, { kind: 'chorus', label: 'C', text: 'b' }];
  assert.deepEqual(lib.sectionsToSlides(secs, 4, [0, 1, 0, 1]).map((s) => s.label), ['V1', 'C', 'V1', 'C']);
  assert.deepEqual(lib.sectionsToSlides(secs, 4, []).map((s) => s.label), ['V1', 'C']);
  const css = lib.themeCss({ ...lib.THEME_BASE, font: 'gf:Open Sans', type: 'solid', c1: '#123456', valign: 'bottom', uppercase: true });
  assert.equal(css.background, '#123456'); assert.match(css.fontFamily, /^"Open Sans",/); assert.equal(css.alignItems, 'flex-end'); assert.equal(css.textTransform, 'uppercase');
  assert.match(lib.themeCss({ font: 'gf:x"};evil' }).fontFamily, /^-apple-system/); // unsafe names fall back
});
