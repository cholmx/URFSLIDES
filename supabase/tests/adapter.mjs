import assert from 'node:assert/strict';
const { createBackend } = await import('/home/user/urfslides/dist/backend.mjs');
const mk = () => createBackend({ url: 'http://localhost:3300', anonKey: 'anon' }).api;
const A = mk();
assert.equal((await A('/status')).needsSetup, true);
await A('/setup', { method: 'POST', body: { name: 'Ann', email: 'ann@example.org', password: 'password123', churchName: 'Grace' } });
let st = await A('/status'); assert.equal(st.user.isAdmin, true); assert.equal(st.church.name, 'Grace'); assert.equal(st.needsSetup, false);
await assert.rejects(A('/setup', { method: 'POST', body: { name: 'x', email: 'x@example.org', password: 'password123' } }), /Already set up/);

// service + merge
const g = (id, t) => ({ id, type: 'sermon', title: t, slides: [{ id: id + 's', text: t }] });
let svc = await A('/services', { method: 'POST', body: { title: 'Sunday', date: '2026-12-27', groups: [g('a', 'One'), g('b', 'Two')] } });
assert.equal(svc.version, 1); assert.equal(svc.groups.length, 2);
const B = mk(); await B('/login', { method: 'POST', body: { email: 'ann@example.org', password: 'password123' } });
const v2 = await A('/services/' + svc.id, { method: 'PUT', body: { title: 'Sunday', date: '2026-12-27', groups: [g('a', 'One!'), g('b', 'Two')], baseVersion: 1 } });
assert.equal(v2.version, 2);
const merged = await B('/services/' + svc.id, { method: 'PUT', body: { title: 'Sunday', date: '2026-12-27', groups: [g('a', 'One'), g('b', 'Two?')], baseVersion: 1 } });
assert.equal(merged.merged, true); assert.equal(merged.version, 3);
assert.deepEqual(merged.groups.map((x) => x.title), ['One!', 'Two?']);
await A('/services/' + svc.id, { method: 'PUT', body: { title: 'Sunday', date: '2026-12-27', groups: [g('a', 'A-mine'), g('b', 'Two?')], baseVersion: 3 } });
await assert.rejects(B('/services/' + svc.id, { method: 'PUT', body: { title: 'Sunday', date: '2026-12-27', groups: [g('a', 'B-mine'), g('b', 'Two?')], baseVersion: 3 } }), (e) => e.status === 409 && e.data.conflicts.length === 1 && e.data.current.version === 4);
// versions + restore
const vers = await A(`/services/${svc.id}/versions`); assert.equal(vers.length, 4);
const restored = await A(`/services/${svc.id}/versions/${vers[vers.length - 1].id}/restore`, { method: 'POST' }); assert.equal(restored.groups[0].title, 'One'); assert.equal(restored.version, 5);
// templates
const t = await A('/templates', { method: 'POST', body: { name: 'Sun', fromService: svc.id } }); assert.equal(t.replaced, false);
assert.equal((await A('/templates', { method: 'POST', body: { name: 'sun', fromService: svc.id } })).replaced, true);
assert.equal((await A('/templates')).length, 1);
const fromT = await A('/services', { method: 'POST', body: { title: 'Next', templateId: t.id } }); assert.equal(fromT.groups.length, 2); assert.notEqual(fromT.groups[0].id, 'a');
await assert.rejects(A('/services', { method: 'POST', body: { title: 'x', templateId: 9999 } }), /no longer exists/);
await A('/templates/' + t.id, { method: 'DELETE' }); assert.equal((await A('/templates')).length, 0);
const list = await A('/services'); assert.equal(list[0].title, 'Sunday'); assert.equal(list[0].groups, undefined);
await A('/services/' + fromT.id, { method: 'DELETE' }); await assert.rejects(A('/services/' + fromT.id), /No such service/);
// songs + bulk
const s1 = await A('/songs', { method: 'POST', body: { title: 'Zeta', sections: [{ kind: 'verse', label: 'Verse 1', text: 'x' }], lyrics: 'x' } });
const bulk = await A('/songs/bulk', { method: 'POST', body: { songs: [{ title: 'Alpha', sections: [{ kind: 'verse', label: 'Verse 1', text: 'y' }] }, { title: '', sections: [] }] } });
assert.equal(bulk.imported, 1); assert.equal(bulk.skipped, 1);
assert.deepEqual((await A('/songs')).map((s) => s.title), ['Alpha', 'Zeta']);
const up = await A('/songs/' + s1.id, { method: 'PUT', body: { title: 'Zeta2', sections: s1.sections, perSlide: 6 } }); assert.equal(up.perSlide, 6);
await A('/songs/' + s1.id, { method: 'DELETE' });
// themes
const th = await A('/themes', { method: 'POST', body: { name: 'Warm', c1: '#112233' } }); assert.equal(th.id.startsWith('custom:'), true); assert.equal(th.c1, '#112233');
await A('/church', { method: 'PUT', body: { defaultTheme: th.id } }); assert.equal((await A('/status')).church.defaultTheme, th.id);
await A('/themes/' + th.id.slice(7), { method: 'DELETE' }); assert.equal((await A('/status')).church.defaultTheme, 'preset:midnight');
// team
await A('/users', { method: 'POST', body: { name: 'Bob', email: 'bob@example.org' } });
const team = await A('/users'); assert.equal(team.length, 2); assert.equal(team.find((u) => u.pending).email, 'bob@example.org');
const C = mk(); await C('/join', { method: 'POST', body: { email: 'bob@example.org', password: 'password123' } });
await assert.rejects(C('/users'), /Admin only/); await assert.rejects(C('/backup'), /Admin only/); await assert.rejects(C('/church', { method: 'PUT', body: { name: 'Hacked' } }), /Admin only/);
const bobId = (await A('/users')).find((u) => u.email === 'bob@example.org').id;
await A(`/users/${bobId}/password`, { method: 'POST', body: { password: 'newpassword1' } });
const D = mk(); await assert.rejects(D('/login', { method: 'POST', body: { email: 'bob@example.org', password: 'password123' } }), /Incorrect/);
await D('/login', { method: 'POST', body: { email: 'bob@example.org', password: 'newpassword1' } });
await assert.rejects(D('/me/password', { method: 'POST', body: { current: 'wrong', password: 'another123' } }), /incorrect/);
await D('/me/password', { method: 'POST', body: { current: 'newpassword1', password: 'another123' } });
await D('/logout', { method: 'POST' }); assert.equal((await D('/status')).user, null);
await assert.rejects(D('/songs'), (e) => e.status === 403 || e.status === 401 || e.status === 400, 'signed-out songs');
const bk = await A('/backup'); assert.equal(bk.songs.length >= 1, true); assert.equal(bk.services.length >= 1, true);
assert.deepEqual(await A('/outputs'), []);
console.log('adapter OK');
process.exit(0);
