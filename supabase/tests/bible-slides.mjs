import assert from 'node:assert/strict';
const realFetch = globalThis.fetch;
globalThis.fetch = (u, ...a) => realFetch(typeof u === 'string' && u.startsWith('/') ? 'http://localhost:3300' + u : u, ...a); // the browser resolves /bible-web.bin on its own
const { createBackend } = await import('/home/user/urfslides/dist/backend.mjs');
const B = createBackend({ url: 'http://localhost:3300', anonKey: 'anon', vsn: '1.0.0' }); const A = B.api;
await A('/setup', { method: 'POST', body: { name: 'Ann', email: 'ann@example.org', password: 'password123' } });

// ---- the bundled Bible ----
const tr = await A('/bible/translations'); assert.deepEqual(tr.map((t) => t.abbr), ['WEB']); assert.equal(tr[0].builtin, true);
const p = await A('/bible/passage?t=WEB&ref=' + encodeURIComponent('John 3:16-18'));
assert.deepEqual(p.verses.map((v) => v.v), [16, 17, 18]); assert.equal(p.book.name, 'John'); assert.equal(p.ends['3'], 36);
assert.equal((await A('/bible/passage?t=WEB&ref=Psalm%2023')).verses.length, 6);
assert.equal((await A('/bible/passage?t=web&ref=Jude%203')).verses[0].v, 3, 'single-chapter books');
await assert.rejects(A('/bible/passage?t=WEB&ref=Hello%20there'), /couldn’t read that reference/);
await assert.rejects(A('/bible/passage?t=WEB&ref=Genesis%2099'), /Nothing found/);
await assert.rejects(A('/bible/passage?t=NOPE&ref=John%203'), /Unknown translation/);
const hits = await A('/bible/search?t=WEB&q=' + encodeURIComponent('loved the world')); assert.ok(hits.some((h) => h.bookName === 'John' && h.c === 3 && h.v === 16));
assert.equal((await A('/bible/books')).length, 66);

// ---- importing another translation ----
const rows = Array.from({ length: 150 }, (_, i) => ({ book: 'Genesis', chapter: 1 + Math.floor(i / 30), verse: (i % 30) + 1, text: `In the beginning ${i}` }));
const imp = await A('/bible/import', { method: 'POST', body: { abbr: 'TEST', name: 'Test Bible', license: 'Public Domain', content: JSON.stringify(rows), filename: 'test.json' } });
assert.equal(imp.verses, 150);
assert.deepEqual((await A('/bible/translations')).map((t) => t.abbr), ['WEB', 'TEST']);
assert.equal((await A('/bible/passage?t=test&ref=Genesis%201%3A2-3')).verses.length, 2);
await assert.rejects(A('/bible/import', { method: 'POST', body: { abbr: 'test', name: 'x', license: 'Public Domain', content: JSON.stringify(rows) } }), /already exists/);
await assert.rejects(A('/bible/import', { method: 'POST', body: { abbr: 'WEB', name: 'x', license: 'Public Domain', content: JSON.stringify(rows) } }), /already exists/);
await assert.rejects(A('/bible/import', { method: 'POST', body: { abbr: 'SMALL', name: 'x', license: 'Public Domain', content: JSON.stringify(rows.slice(0, 5)) } }), /Only 5 verses/);
await assert.rejects(A('/bible/import', { method: 'POST', body: { abbr: 'NOLIC', name: 'x', license: '', content: JSON.stringify(rows) } }), /license note/);
await assert.rejects(A('/bible/translations/0', { method: 'DELETE' }), /cannot be removed/);
await A(`/bible/translations/${imp.id}`, { method: 'DELETE' });
await assert.rejects(A('/bible/passage?t=TEST&ref=Genesis%201'), /Unknown translation/);
const anon = createBackend({ url: 'http://localhost:3300', anonKey: 'anon', vsn: '1.0.0' });
await assert.rejects(anon.api('/bible/import', { method: 'POST', body: { abbr: 'ANON', name: 'x', license: 'Public Domain', content: JSON.stringify(rows) } }), (e) => e.status >= 400);

// ---- Google Slides through the edge function ----
const id = 'A'.repeat(30);
const buf = await B.googleSlides(`https://docs.google.com/presentation/d/${id}/edit`);
assert.equal(new Uint8Array(buf)[0], 0x50); assert.ok(buf.byteLength > 1000);
await assert.rejects(B.googleSlides('https://evil.example.com/presentation/d/' + id), /Paste a Google Slides link/);
await assert.rejects(B.googleSlides('https://docs.google.com/presentation/d/PRIVATE' + 'X'.repeat(20)), /private/);
await assert.rejects(B.googleSlides('https://docs.google.com/presentation/d/MISSING' + 'X'.repeat(20)), /couldn’t find/);
await assert.rejects(anon.googleSlides(`https://docs.google.com/presentation/d/${id}`), (e) => e.status === 401 || /Sign in/.test(e.message));
console.log('bible + slides OK');
process.exit(0);
