'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { openDb } = require('../server/db');
const { createApp } = require('../server/index.js');
const bible = require('../server/bible');
const { parseBible } = require('../server/bible-import');
const { sniff } = require('../server/media');

let server, base, cookie, mediaDir;
const call = async (method, p, body, ck = cookie) => {
  const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(ck ? { Cookie: ck } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie');
  return { status: res.status, data: await res.json().catch(() => ({})), cookie: sc ? sc.split(';')[0] : null };
};
const upload = async (name, buf, ck = cookie) => {
  const res = await fetch(`${base}/api/media?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', ...(ck ? { Cookie: ck } : {}) }, body: buf });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake png payload '), Buffer.from(String(Math.random()))]);
const mp4 = () => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42'), Buffer.alloc(300, 7)]);
const mp3 = () => Buffer.concat([Buffer.from('ID3'), Buffer.from([4, 0, 0, 0, 0, 0, 0]), Buffer.from(String(Math.random())), Buffer.alloc(64, 1)]);

test.before(async () => {
  mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wpm-'));
  server = http.createServer(createApp(openDb(':memory:'), { mediaDir })); await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
  cookie = (await call('POST', '/api/setup', { name: 'A', email: 'a@x.org', password: 'password123' }, '')).cookie;
});
test.after(() => server.close());

test('reference parser covers common ways people type references', () => {
  const p = (s) => bible.parseReference(s);
  assert.deepEqual(p('John 3:16-18'), { book: 43, ranges: [{ c1: 3, v1: 16, c2: 3, v2: 18 }] });
  assert.equal(p('1 Cor 13:4-7').book, 46); assert.equal(p('1cor13:4').book, 46); assert.equal(p('I John 1:9').book, 62);
  assert.equal(p('First John 1:9').book, 62); assert.equal(p('3rd john 4').book, 64); assert.equal(p('Song of Solomon 2:1').book, 22);
  assert.equal(p('revel 21:4').book, 66); assert.equal(p('Ps 23').ranges[0].v2, 9999); assert.equal(p('Psalm 23-24').ranges[0].c2, 24);
  assert.deepEqual(p('Gen 1:1-2:3').ranges[0], { c1: 1, v1: 1, c2: 2, v2: 3 });
  assert.equal(p('Rom 8:1,5-7; 9:1').ranges.length, 3); assert.deepEqual(p('Jude 5').ranges[0], { c1: 1, v1: 5, c2: 1, v2: 5 });
  assert.equal(p('Matthew 5:3–12').ranges[0].v2, 12); // en dash
  for (const bad of ['', 'Nonsense 3:1', 'John 3:x', 'John 3:9-2', 'John 0:1', ':::', '3:16']) assert.equal(p(bad), null, bad);
});

test('passage and search API read the bundled WEB', async () => {
  const t = (await call('GET', '/api/bible/translations')).data; assert.equal(t[0].abbr, 'WEB'); assert.ok(t[0].verses > 31000); assert.equal(t[0].builtin, true);
  const r = (await call('GET', '/api/bible/passage?t=WEB&ref=' + encodeURIComponent('John 3:16-17'))).data;
  assert.equal(r.book.name, 'John'); assert.equal(r.verses.length, 2); assert.match(r.verses[0].text, /^For God so loved the world/);
  assert.equal((await call('GET', '/api/bible/passage?t=WEB&ref=Ps%2023')).data.verses.length, 6);
  const g = (await call('GET', '/api/bible/passage?t=WEB&ref=' + encodeURIComponent('Gen 1:30-2:2'))).data; assert.deepEqual(g.ends, { 1: 31, 2: 25 });
  const lib = await import('../public/lib.mjs');
  assert.equal(lib.formatRef('Genesis', g.verses, g.ends), 'Genesis 1:30\u20132:2'); // continues across the chapter break
  assert.equal(lib.formatRef('Romans', [{ c: 8, v: 1 }, { c: 8, v: 5 }, { c: 8, v: 6 }, { c: 9, v: 1 }], { 8: 39, 9: 33 }), 'Romans 8:1, 5\u20136, 9:1'); // gap is not hidden
  assert.equal((await call('GET', '/api/bible/passage?t=WEB&ref=Nonsense')).status, 400);
  assert.equal((await call('GET', '/api/bible/passage?t=WEB&ref=John%2099:1')).status, 404);
  assert.equal((await call('GET', '/api/bible/passage?t=NOPE&ref=John%203:16')).status, 404);
  assert.equal((await call('GET', '/api/bible/passage?t=WEB&ref=John%203:16', null, '')).status, 401);
  const s = (await call('GET', '/api/bible/search?t=WEB&q=' + encodeURIComponent('only born Son'))).data; assert.ok(s.some((x) => x.bookName === 'John' && x.c === 3 && x.v === 16));
  assert.deepEqual((await call('GET', '/api/bible/search?t=WEB&q=%25')).data, []); // wildcard characters are not special
});

const fake = [];
for (let c = 1; c <= 6; c++) for (let v = 1; v <= 25; v++) fake.push(['Genesis', c, v, `Verse ${c}:${v} of "test" text & more`]);
const fmt = {
  text: fake.map((r) => `${r[0]} ${r[1]}:${r[2]} ${r[3]}`).join('\n'),
  csv: 'Book,Chapter,Verse,Text\n' + fake.map((r) => `${r[0]},${r[1]},${r[2]},"${r[3].replace(/"/g, '""')}"`).join('\n'),
  json: JSON.stringify({ books: [{ name: 'Genesis', chapters: [1, 2, 3, 4, 5, 6].map((c) => ({ chapter: c, verses: fake.filter((r) => r[1] === c).map((r) => ({ verse: r[2], text: r[3] })) })) }] }),
  zefania: '<XMLBIBLE><BIBLEBOOK bnumber="1" bname="Genesis">' + [1, 2, 3, 4, 5, 6].map((c) => `<CHAPTER cnumber="${c}">` + fake.filter((r) => r[1] === c).map((r) => `<VERS vnumber="${r[2]}">${r[3].replace(/&/g, '&amp;')}</VERS>`).join('') + '</CHAPTER>').join('') + '</BIBLEBOOK></XMLBIBLE>',
  osis: '<osis><osisText>' + fake.map((r) => `<verse osisID="Gen.${r[1]}.${r[2]}">${r[3].replace(/&/g, '&amp;')}</verse>`).join('') + '</osisText></osis>',
  osisMilestone: '<osis><osisText>' + fake.map((r) => `<verse sID="Gen.${r[1]}.${r[2]}" osisID="Gen.${r[1]}.${r[2]}"/>${r[3].replace(/&/g, '&amp;')}<verse eID="Gen.${r[1]}.${r[2]}"/>`).join('') + '</osisText></osis>',
};
test('importers read text, CSV, JSON, Zefania and both OSIS styles', () => {
  for (const [name, content] of Object.entries(fmt)) {
    const r = parseBible(content, name === 'csv' ? 'a.csv' : '');
    assert.equal(r.rows.length, 150, `${name}: ${r.rows.length} rows (${r.format})`);
    assert.deepEqual(r.rows[0].slice(0, 3), [1, 1, 1], name);
    assert.equal(r.rows[149][3], 'Verse 6:25 of "test" text & more', name);
  }
});

test('import API: validation, success, search across translations, delete', async () => {
  const good = { abbr: 'TST', name: 'Test Version', license: 'Public Domain', content: fmt.json, filename: 'tst.json' };
  assert.equal((await call('POST', '/api/bible/import', { ...good, abbr: 'x y' })).status, 400);
  assert.equal((await call('POST', '/api/bible/import', { ...good, license: '' })).status, 400); // license note required
  assert.equal((await call('POST', '/api/bible/import', { ...good, content: 'hello world' })).status, 400);
  assert.equal((await call('POST', '/api/bible/import', { ...good, abbr: 'web' })).status, 409);
  const ok = await call('POST', '/api/bible/import', good); assert.equal(ok.status, 201); assert.equal(ok.data.verses, 150);
  const p = (await call('GET', '/api/bible/passage?t=tst&ref=Gen%202:3-4')).data; assert.equal(p.verses[0].text, 'Verse 2:3 of "test" text & more');
  assert.equal((await call('DELETE', '/api/bible/translations/1')).status, 400); // built-in is protected
  assert.equal((await call('DELETE', '/api/bible/translations/' + ok.data.id)).status, 200);
  assert.equal((await call('GET', '/api/bible/passage?t=TST&ref=Gen%201:1')).status, 404);
});

test('sniff identifies real formats and rejects scripts/SVG', () => {
  assert.equal(sniff(png()).ext, 'png'); assert.equal(sniff(mp4()).type, 'video'); assert.equal(sniff(mp3()).type, 'audio');
  assert.equal(sniff(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), null);
  assert.equal(sniff(Buffer.from('<html><script>alert(1)</script></html>')), null); assert.equal(sniff(Buffer.from('tiny')), null);
});

test('media upload: stored by content, deduplicated, served publicly with Range, deleted from disk', async () => {
  const buf = png();
  const a = await upload('Cross.png', buf); assert.equal(a.status, 201); assert.equal(a.data.type, 'image'); assert.match(a.data.file, /^[a-f0-9]{64}\.png$/);
  const dup = await upload('Again.png', buf); assert.equal(dup.data.id, a.data.id); // same bytes, same file
  const v = await upload('Clip.mp4', mp4()); assert.equal(v.data.type, 'video');
  const au = await upload('Song.mp3', mp3()); assert.equal(au.data.type, 'audio');
  assert.equal((await upload('evil.png', Buffer.from('<svg><script>alert(1)</script></svg>'))).status, 415);
  assert.equal((await upload('doc.png', Buffer.from('just some text pretending to be an image'))).status, 415);
  assert.equal((await upload('x.png', png(), '')).status, 401);
  const list = (await call('GET', '/api/media')).data; assert.equal(list.length, 3);
  const pub = await fetch(`${base}/media/${v.data.file}`); // no login: outputs need it
  assert.equal(pub.status, 200); assert.equal(pub.headers.get('content-type'), 'video/mp4'); assert.equal(pub.headers.get('accept-ranges'), 'bytes');
  const part = await fetch(`${base}/media/${v.data.file}`, { headers: { Range: 'bytes=0-9' } }); assert.equal(part.status, 206); assert.equal((await part.arrayBuffer()).byteLength, 10);
  assert.equal((await fetch(`${base}/media/..%2F..%2Fetc%2Fpasswd`)).status, 404); assert.equal((await fetch(`${base}/media/${'a'.repeat(64)}.png`)).status, 404);
  assert.equal((await call('PUT', '/api/media/' + a.data.id, { name: '  Good Friday/..\\cross  ' })).data.name, 'cross');
  await call('DELETE', '/api/media/' + a.data.id); await new Promise((r) => setTimeout(r, 80));
  assert.equal((await fetch(`${base}/media/${a.data.file}`)).status, 404);
});

test('slides, music and theme backgrounds are validated', async () => {
  const img = (await upload('bg.png', png())).data, vid = (await upload('v.mp4', mp4())).data, aud = (await upload('m.mp3', mp3())).data;
  const svc = (await call('POST', '/api/services', { title: 'M' })).data;
  const groups = [{ id: 'g', type: 'looping', title: 'L', music: { file: aud.file, name: 'Song', volume: 500, fadeIn: -3, fadeOut: 99 }, slides: [
    { id: 's1', text: '', media: { file: vid.file, name: 'v', loop: 1, mute: 0, fit: 'cover' } },
    { id: 's2', text: 'John 3:16', ref: 'John 3:16 (WEB)', media: { file: '../../etc/passwd' } },
    { id: 's3', text: '', media: { file: aud.file } }] }, // audio can't be a slide
  { id: 'g2', type: 'sermon', title: 'S', music: { file: img.file }, slides: [] }]; // an image can't be music
  const r = (await call('PUT', '/api/services/' + svc.id, { groups, baseVersion: 1 })).data;
  const [s1, s2, s3] = r.groups[0].slides;
  assert.equal(s1.media.type, 'video'); assert.equal(s1.media.loop, true); assert.equal(s1.media.fit, 'cover'); assert.equal(s2.media, null); assert.equal(s2.ref, 'John 3:16 (WEB)'); assert.equal(s3.media, null);
  assert.deepEqual(r.groups[0].music, { file: aud.file, name: 'Song', volume: 100, fadeIn: 0, fadeOut: 30 }); assert.equal(r.groups[1].music, null);
  const th = (await call('POST', '/api/themes', { name: 'Pic', type: 'image', image: img.file, dim: 400 })).data;
  assert.equal(th.type, 'image'); assert.equal(th.image, img.file); assert.equal(th.dim, 85);
  assert.equal((await call('POST', '/api/themes', { name: 'Bad', type: 'image', image: 'http://evil/x.png' })).data.image, '');
});

test('shared helpers work on plain byte arrays (the browser has no Buffer)', () => {
  const { sniff: s2 } = require('../server/sniff');
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
  assert.equal(s2(bytes).ext, 'png'); assert.equal(s2(new Uint8Array(4)), null);
  const { buildRules } = require('../server/fontcss');
  const css = buildRules('Lora', [{ style: 'normal', weight: '400', range: 'U+0000-00FF', url: 'https://x/a.woff2' }], () => 'https://cdn.example/f.woff2');
  assert.match(css, /font-family:"Lora"/); assert.match(css, /src:url\(https:\/\/cdn\.example\/f\.woff2\) format\("woff2"\)/); assert.match(css, /unicode-range:U\+0000-00FF/);
});
