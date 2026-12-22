import assert from 'node:assert/strict';
import fs from 'node:fs';
const { createBackend } = await import('/home/user/urfslides/dist/backend.mjs');
const SP = '/tmp/claude-0/s/918633921622/scratchpad';
const woff2 = (tag) => Buffer.concat([Buffer.from('wOF2'), Buffer.from(tag.padEnd(60, '.'))]);
const css = `/* latin */\n@font-face { font-family: 'Lora'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/s/lora/v1/lat.woff2) format('woff2'); unicode-range: U+0000-00FF; }\n/* khmer */\n@font-face { font-family: 'Lora'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/s/lora/v1/khm.woff2) format('woff2'); }`;
const fontFetch = async (u) => {
  const x = new URL(u);
  if (x.host === 'fonts.googleapis.com') return x.searchParams.get('family').startsWith('Nope') ? new Response('', { status: 400 }) : new Response(css, { status: 200 });
  if (x.host === 'fonts.gstatic.com') return new Response(woff2(x.pathname), { status: 200 });
  return new Response('', { status: 404 });
};
const B = createBackend({ url: 'http://localhost:3300', anonKey: 'anon', vsn: '1.0.0', fontFetch }); const A = B.api;
await A('/setup', { method: 'POST', body: { name: 'Ann', email: 'ann@example.org', password: 'password123' } });

// ---- media ----
const png = new File([fs.readFileSync(SP + '/test.png')], 'Welcome Photo.png');
let prog = []; const m = await B.uploadMedia(png, (v) => prog.push(v));
assert.equal(m.type, 'image'); assert.match(m.file, /^[a-f0-9]{64}\.png$/); assert.equal(m.name, 'Welcome Photo.png'); assert.equal(m.size, png.size);
const url = `http://localhost:3300/storage/v1/object/public/media/${m.file}`;
const got = await fetch(url); assert.equal(got.status, 200); assert.equal(got.headers.get('content-type'), 'image/png');
assert.deepEqual(Buffer.from(await got.arrayBuffer()), fs.readFileSync(SP + '/test.png'));
const mp4 = new File([fs.readFileSync(SP + '/bg.mp4')], 'bg.mp4'); const v = await B.uploadMedia(mp4); assert.equal(v.type, 'video');
const rg = await fetch(`http://localhost:3300/storage/v1/object/public/media/${v.file}`, { headers: { Range: 'bytes=0-99' } }); assert.equal(rg.status, 206); assert.equal((await rg.arrayBuffer()).byteLength, 100);
await assert.rejects(B.uploadMedia(new File([Buffer.from('<svg><script>alert(1)</script></svg>')], 'x.svg')), /Unsupported file/);
await assert.rejects(B.uploadMedia(new File([Buffer.from('hello world, not media at all')], 'x.png')), /Unsupported file/);
assert.deepEqual((await A('/media')).map((x) => x.id).sort(), [m.id, v.id].sort());
assert.equal((await A(`/media/${m.id}`, { method: 'PUT', body: { name: 'Renamed' } })).name, 'Renamed');
// signed-out visitors can read public files but cannot upload or list
const anon = createBackend({ url: 'http://localhost:3300', anonKey: 'anon', vsn: '1.0.0' });
await assert.rejects(anon.uploadMedia(png), (e) => e.status === 401);
await assert.rejects(anon.api('/media'), (e) => e.status >= 400);
const raw = await fetch('http://localhost:3300/storage/v1/object/media/evil.png', { method: 'POST', headers: { 'content-type': 'image/png', authorization: 'Bearer nonsense' }, body: Buffer.from('x') }); assert.equal(raw.status, 401);
await A(`/media/${m.id}`, { method: 'DELETE' });
assert.equal((await fetch(url)).status, 404); assert.equal((await A('/media')).length, 1);

// ---- fonts ----
const f = await A('/fonts', { method: 'POST', body: { family: 'Lora' } }); assert.equal(f.family, 'Lora');
const sheet = await B.fontsCss(); assert.match(sheet, /font-family:"Lora"/); assert.match(sheet, /\/storage\/v1\/object\/public\/fonts\/[a-f0-9]{32}\.woff2/);
const fileUrl = /url\((http[^)]+)\)/.exec(sheet)[1]; assert.equal((await fetch(fileUrl)).status, 200);
assert.equal((await createBackend({ url: 'http://localhost:3300', anonKey: 'anon', vsn: '1.0.0' }).fontsCss()).includes('Lora'), true, 'output pages (no login) can read the stylesheet');
await assert.rejects(A('/fonts', { method: 'POST', body: { family: 'lora' } }), /already imported/);
await assert.rejects(A('/fonts', { method: 'POST', body: { family: 'Nope Font' } }), /not found/);
await assert.rejects(A('/fonts', { method: 'POST', body: { family: '<script>' } }), /exactly as it appears/);
assert.deepEqual(await A('/fonts'), [{ id: f.id, family: 'Lora' }]);
await A('/fonts/' + f.id, { method: 'DELETE' });
assert.equal((await fetch(fileUrl)).status, 404); assert.equal(await B.fontsCss(), '');
console.log('media + fonts OK');
process.exit(0);
