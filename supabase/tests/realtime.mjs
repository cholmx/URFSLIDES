import assert from 'node:assert/strict';
import fs from 'node:fs';
const { createBackend } = await import('/home/user/urfslides/dist/backend.mjs');
const mk = () => createBackend({ url: 'http://localhost:3300', anonKey: 'anon', vsn: '1.0.0' });
const T = JSON.parse(fs.readFileSync('tokens.json', 'utf8'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const A = mk(); await A.api('/login', { method: 'POST', body: { email: 'ann@example.org', password: 'password123' } });
const B = mk(); await B.api('/login', { method: 'POST', body: { email: 'ann@example.org', password: 'password123' } });
const opA = A.socket('operator'), opB = B.socket('operator');
const gotA = [], gotB = []; opA.onmessage = (e) => gotA.push(JSON.parse(e.data)); opB.onmessage = (e) => gotB.push(JSON.parse(e.data));
const outline = { live: {}, groups: [] };
await wait(2500);
opA.send(JSON.stringify({ type: 'outline', outline })); // A has an outline, B does not -> A is the one the phone drives
await wait(1500);
const phone = mk().socket('remote', T.rem); const pGot = []; phone.onmessage = (e) => pGot.push(JSON.parse(e.data));
await wait(2500);
phone.send(JSON.stringify({ type: 'rc', action: 'next' })); await wait(1200);
assert.equal(gotA.filter((m) => m.type === 'rc').length, 1, 'elected operator A gets the command');
assert.equal(gotB.filter((m) => m.type === 'rc').length, 0, 'other operator ignores it');
assert.ok(pGot.some((m) => m.type === 'outline'), 'phone received the outline');
assert.equal(pGot.find((m) => m.type === 'presence').operators, 2);
// bad commands are dropped
phone.send(JSON.stringify({ type: 'rc', action: 'rm -rf' })); phone.send(JSON.stringify({ type: 'rc', action: 'goto', groupId: 'x'.repeat(99), slideId: 'y' })); await wait(800);
assert.equal(gotA.filter((m) => m.type === 'rc').length, 1);
// a live slide from A reaches B and the phone
opA.send(JSON.stringify({ type: 'live', payload: { by: 'a', slide: { text: 'hello' } } })); await wait(1200);
assert.ok(gotB.some((m) => m.type === 'live' && m.payload.slide.text === 'hello'), 'second operator follows');
assert.ok(pGot.some((m) => m.type === 'live'), 'phone sees the live slide');
// output link revoked
const out = mk().socket('output', T.out); let outClosed = null; out.onclose = (e) => { outClosed = e.code; };
await wait(1500);
const outs = await A.api('/outputs');
await A.api(`/outputs/${outs[0].id}/regenerate`, { method: 'POST' }); await wait(1500);
assert.equal(outClosed, 4001, 'old output link is closed');
assert.notEqual((await A.api('/outputs'))[0].token, T.out);
await assert.rejects(mk().api(`/output-config/${T.out}`), /Unknown output/);
// remote link regenerated
let phoneClosed = null; phone.onclose = (e) => { phoneClosed = e.code; };
const r = await A.api('/remote/regenerate', { method: 'POST' }); await wait(1500);
assert.equal(phoneClosed, 4001, 'old remote link is closed');
const phone2 = mk().socket('remote', r.token); const p2 = []; phone2.onmessage = (e) => p2.push(JSON.parse(e.data)); await wait(2500);
phone2.send(JSON.stringify({ type: 'rc', action: 'blank' })); await wait(1200);
assert.equal(gotA.filter((m) => m.type === 'rc' && m.action === 'blank').length, 1, 'new link works');
// second operator also moved to the new remote channel
assert.ok(p2.some((m) => m.type === 'presence'));
// a signed-out visitor cannot read outputs or tokens
await assert.rejects(mk().api('/outputs'), (e) => e.status >= 400);
await assert.rejects(mk().api('/remote'), /Sign in first|permission|403/i);
console.log('realtime OK');
process.exit(0);
