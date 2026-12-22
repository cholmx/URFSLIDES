// Supabase backend for the app. It answers the same calls the Node server does
// (api('/songs'), api('/services/3', …)) so the rest of the app doesn't care which one it talks to.
import { createClient } from '@supabase/supabase-js';
import clean from '../../server/clean.js';
import merge from '../../server/merge.js';
import theme from '../../server/theme.js';
import outputs from '../../server/outputs.js';

const { cleanGroups, cleanSections, cleanArrangement, cleanPerSlide, str } = clean;

const fail = (message, status = 400, data) => Object.assign(new Error(message), { status, data });
const isNet = (e) => !!e && (e.status === 0 || /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(String(e.message || e)));
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const freshIds = (groups) => groups.map((g) => ({ ...g, id: hex(5), slides: (g.slides || []).map((s) => ({ ...s, id: hex(5) })) }));
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

const RC = new Set(['next', 'prev', 'blank', 'logo', 'freeze', 'back', 'welcome', 'music', 'play', 'pause', 'restart', 'goto', 'mixMusic', 'mixVideo']);

export function createBackend({ url, anonKey, vsn }) {
  const sb = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }, ...(vsn ? { realtime: { vsn } } : {}) });

  // Turn a supabase-js result into data, or throw an error shaped like the server's errors.
  const ok = ({ data, error, status }) => {
    if (!error) return data;
    if (isNet(error) || status === 0) throw Object.assign(new Error('offline'), { offline: true });
    const code = error.code === 'P0002' ? 404 : error.code === '42501' ? 403 : error.code === '23505' ? 409 : status >= 400 ? status : 400;
    throw fail(error.message || 'Request failed', code);
  };
  const rpc = async (fn, args) => ok(await sb.rpc(fn, args || {}));
  const guard = async (fn) => { try { return await fn(); } catch (e) { if (e.offline || e.status) throw e; if (isNet(e)) throw Object.assign(new Error('offline'), { offline: true }); throw fail(e.message || 'Request failed'); } };

  const songRow = (r) => ({ id: r.id, title: r.title, ccli: r.ccli, copyright: r.copyright, lyrics: r.lyrics, sections: r.sections, arrangement: r.arrangement, perSlide: r.per_slide, updatedAt: r.updated_at });
  const themeRow = (r) => ({ ...r.data, id: 'custom:' + r.id, name: r.data.name });
  const svcRow = (r, full = true) => ({ id: r.id, title: r.title, date: r.date, theme: r.theme, version: r.version, updatedAt: r.updated_at, ...(full ? { groups: r.groups } : {}) });
  const outRow = (r) => ({ id: r.id, name: r.name, token: r.token, config: outputs.cleanConfig(r.config) });
  const SVC_LIST = 'id,title,date,theme,version,updated_at';

  async function currentUser() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    const { data: p, error } = await sb.from('profiles').select('id,name,email,is_admin').eq('id', session.user.id).maybeSingle();
    if (error) { if (isNet(error)) throw Object.assign(new Error('offline'), { offline: true }); return null; }
    if (!p) { await sb.auth.signOut(); return null; }
    return { id: p.id, name: p.name, email: p.email, isAdmin: p.is_admin };
  }

  const signUpMessage = (error) => {
    if (/already registered|already been registered/i.test(error.message)) return 'That email already has an account. Sign in instead.';
    if (/password/i.test(error.message)) return error.message;
    return error.message;
  };

  async function signUp(email, password, meta) {
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: meta } });
    if (error) { if (isNet(error)) throw Object.assign(new Error('offline'), { offline: true }); throw fail(signUpMessage(error), 400); }
    if (!data.session) throw fail('Almost done: check your email to confirm your address, then sign in. (An administrator can turn email confirmation off in Supabase → Authentication.)', 400);
    return { ok: true };
  }

  async function saveService(id, body) {
    const groups = cleanGroups(body.groups);
    if (!groups) throw fail('Invalid groups');
    const title = str(body.title), date = str(body.date, 10), themeKey = str(body.theme, 40);
    let base = Number(body.baseVersion);
    let merged = null, g = groups, t = title, d = date, th = themeKey;
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await rpc('save_service', { p_id: id, p_base: base, p_title: t, p_date: d, p_theme: th, p_groups: g });
      if (!r.stale) return { ...r.service, ...(merged ? { merged: true, mergedWith: merged.by } : {}) };
      const cur = r.current;
      if (!r.base) throw fail('This service was changed by someone else', 409, { error: 'This service was changed by someone else', current: cur });
      const m = merge.mergeService(
        { title: r.base.title, date: cur.date, theme: cur.theme, groups: r.base.groups },
        { title: title || cur.title, date, theme: themeKey, groups },
        { title: cur.title, date: cur.date, theme: cur.theme, groups: cur.groups });
      if (m.conflicts.length) throw fail('Some items were changed by both of you', 409, { error: 'Some items were changed by both of you', current: cur, merged: m.state, conflicts: m.conflicts, by: r.by });
      merged = { by: r.by };
      base = cur.version; g = m.state.groups; t = m.state.title; d = m.state.date; th = m.state.theme;
    }
    throw fail('Someone else keeps saving this service. Try again in a moment.', 409);
  }


  // ---------------------------------------------------------------------------------------------
  // Live sync over Supabase Realtime (broadcast). It looks like a WebSocket to the rest of the app.
  //   team:<key>      operators tell each other where the service is
  //   out:<token>     one per output screen: the operator sends slides, the screen says hello
  //   remote:<token>  the phone remote and the operators
  // Channel names are secrets only the team (or the holder of a link) knows.
  // ---------------------------------------------------------------------------------------------
  const shell = () => ({ readyState: 0, onopen: null, onclose: null, onmessage: null, onerror: null, auto: false, send() {}, close() {} });
  const fire = (s, name, ev) => { try { if (s[name]) s[name](ev); } catch { /* a handler failed; keep the connection */ } };
  const asEvent = (m) => ({ data: JSON.stringify(m) });
  function chan(name, onMsg, onStatus) {
    const ch = sb.channel(name, { config: { broadcast: { self: false, ack: false } } });
    let joined = false, queue = [];
    const push = (obj) => { try { ch.send({ type: 'broadcast', event: 'm', payload: obj }).catch(() => {}); } catch { /* not connected */ } };
    ch.on('broadcast', { event: 'm' }, ({ payload }) => { try { onMsg(payload || {}); } catch { /* ignore a bad message */ } });
    ch.subscribe((st) => {
      if (st === 'SUBSCRIBED') { joined = true; const q = queue; queue = []; q.forEach(push); }
      else if (st === 'CLOSED' || st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') joined = false;
      if (onStatus) onStatus(st);
    });
    return {
      // Messages sent before the channel has joined wait their turn (only the newest slide is kept).
      send: (obj) => { if (joined) return push(obj); if (obj && obj.type === 'live') queue = queue.filter((q) => q.type !== 'live'); if (queue.length < 20) queue.push(obj); },
      close: () => { try { sb.removeChannel(ch); } catch { /* ignore */ } },
    };
  }
  const isUp = (st) => st === 'SUBSCRIBED';
  const isDown = (st) => st === 'CLOSED' || st === 'CHANNEL_ERROR' || st === 'TIMED_OUT';

  let opLive = null; // this browser's operator connection (set while the operator screen is open)

  function operatorSocket() {
    const s = shell();
    const cid = hex(6);
    let active = Date.now(), myOutline = null, lastLive = null, seq = 0, team = null, remote = null, remoteToken = '', closed = false, timer = null, up = 0;
    const peers = new Map(), remotesSeen = new Map(), outs = new Map(); // outs: token -> { c, seen: Map }
    const fresh = (ms) => Date.now() - ms < 9000;
    const elected = () => {
      const all = [{ cid, active, has: !!myOutline }, ...[...peers].filter(([, p]) => fresh(p.seen)).map(([c, p]) => ({ cid: c, active: p.active, has: p.has }))];
      all.sort((a, b) => (b.has - a.has) || (b.active - a.active) || (a.cid < b.cid ? -1 : 1));
      return all[0].cid === cid;
    };
    const operatorCount = () => 1 + [...peers.values()].filter((p) => fresh(p.seen)).length;
    const toOutputs = (m, only) => { for (const [tok, o] of outs) if (!only || only === tok) o.c.send(m); };
    const presence = () => { if (remote && elected()) remote.send({ type: 'presence', operators: operatorCount() }); };
    const onTeam = (m) => {
      if (m.t === 'op' && m.cid && m.cid !== cid) peers.set(m.cid, { active: Number(m.active) || 0, has: !!m.has, seen: Date.now() });
      else if (m.t === 'gone') peers.delete(m.cid);
      else if (m.t === 'rt' && typeof m.token === 'string' && m.token !== remoteToken) openRemote(m.token);
      else if (m.type === 'live' && m.payload && typeof m.payload === 'object') { lastLive = m.payload; fire(s, 'onmessage', asEvent(m)); }
      else if (m.type === 'hello' && elected() && lastLive) team.send({ type: 'live', payload: lastLive });
    };
    const onRemote = (m) => {
      if (m.type === 'hello') { if (elected()) { presence(); if (myOutline) remote.send({ type: 'outline', outline: myOutline }); if (lastLive) remote.send({ type: 'live', payload: lastLive }); } }
      else if (m.type === 'beacon' && m.id) remotesSeen.set(String(m.id).slice(0, 20), Date.now());
      else if (m.type === 'rc' && RC.has(m.action) && elected()) {
        const cmd = { type: 'rc', action: m.action };
        if (m.action === 'goto') { if (typeof m.groupId !== 'string' || typeof m.slideId !== 'string' || m.groupId.length > 40 || m.slideId.length > 40) return; cmd.groupId = m.groupId; cmd.slideId = m.slideId; }
        if (m.action === 'mixMusic' || m.action === 'mixVideo') { const v = Number(m.value); if (!Number.isFinite(v)) return; cmd.value = Math.min(1, Math.max(0, v)); }
        const now = Date.now(); s.rcTokens = Math.min(30, (s.rcTokens ?? 30) + ((now - (s.rcT0 || now)) / 1000) * 20); s.rcT0 = now; // 20 commands a second, burst of 30
        if (s.rcTokens < 1) return; s.rcTokens -= 1;
        fire(s, 'onmessage', asEvent(cmd));
      }
    };
    function openRemote(token) {
      if (remote) remote.close();
      remoteToken = token;
      remote = chan('remote:' + token, onRemote, (st) => { if (isUp(st)) presence(); });
    }
    async function syncOutputs() {
      let rows; try { rows = ok(await sb.from('outputs').select('token')); } catch { return; }
      const want = new Set(rows.map((r) => r.token));
      for (const [tok, o] of outs) if (!want.has(tok)) { o.c.close(); outs.delete(tok); }
      for (const tok of want) {
        if (outs.has(tok)) continue;
        const o = { seen: new Map(), c: null };
        o.c = chan('out:' + tok, (m) => {
          if (m.type === 'hello' && elected() && lastLive) o.c.send({ type: 'live', payload: lastLive });
          else if (m.type === 'beacon' && m.id) o.seen.set(String(m.id).slice(0, 20), Date.now());
        });
        outs.set(tok, o);
      }
    }
    async function init() {
      const [key, token] = await Promise.all([rpc('get_live_key'), rpc('get_remote_token')]);
      if (closed) return;
      team = chan('team:' + key, onTeam, (st) => {
        if (isUp(st)) { if (!up++) { s.auto = true; } s.readyState = 1; fire(s, 'onopen', {}); team.send({ type: 'hello' }); beacon(); }
        else if (isDown(st) && s.readyState === 1) { s.readyState = 0; fire(s, 'onclose', { code: 1006, transient: true }); }
      });
      openRemote(token);
      await syncOutputs();
      timer = setInterval(beacon, 3000);
    }
    function beacon() { if (team) team.send({ t: 'op', cid, active, has: !!myOutline }); presence(); }
    const touch = () => { active = Date.now(); };
    for (const ev of ['pointerdown', 'keydown']) if (typeof document !== 'undefined') document.addEventListener(ev, touch, true);

    s.send = (data) => {
      let m; try { m = JSON.parse(data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      active = Date.now();
      if (m.type === 'outline' && m.outline && typeof m.outline === 'object') { myOutline = m.outline; if (remote && elected()) remote.send({ type: 'outline', outline: myOutline }); beacon(); }
      else if (m.type === 'cmd' && ['play', 'pause', 'restart'].includes(m.action)) toOutputs({ type: 'cmd', action: m.action });
      else if (m.type === 'live' && m.payload && typeof m.payload === 'object') {
        lastLive = { ...m.payload, seq: ++seq, at: Date.now() };
        const out = { type: 'live', payload: lastLive };
        if (team) team.send(out); toOutputs(out); if (remote) remote.send(out);
      }
    };
    s.close = () => { closed = true; s.readyState = 3; clearInterval(timer); if (team) { team.send({ t: 'gone', cid }); team.close(); } if (remote) remote.close(); for (const o of outs.values()) o.c.close(); outs.clear(); if (opLive === api2) opLive = null; };
    const api2 = {
      syncOutputs,
      notify: (tok) => toOutputs({ type: 'config' }, tok),
      revoke: (tok) => { const o = outs.get(tok); if (o) { o.c.send({ type: 'revoke' }); setTimeout(() => o.c.close(), 800); outs.delete(tok); } },
      rotateRemote: (old, token) => { const prev = remote; if (prev) { prev.send({ type: 'revoke' }); setTimeout(() => prev.close(), 800); remote = null; } if (team) team.send({ t: 'rt', token }); openRemote(token); },
      stats: () => {
        const outputsSeen = {}; for (const [tok, o] of outs) outputsSeen[tok] = [...o.seen.values()].filter(fresh).length;
        return { outputs: outputsSeen, operators: operatorCount(), remotes: [...remotesSeen.values()].filter(fresh).length };
      },
    };
    opLive = api2;
    init().catch(() => { if (!closed) { s.readyState = 3; fire(s, 'onclose', { code: 1006 }); } });
    return s;
  }

  function outputSocket(token) {
    const s = shell(); s.auto = true;
    const id = hex(6); let timer = null, c = null;
    const stop = () => { clearInterval(timer); if (c) c.close(); };
    c = chan('out:' + token, (m) => {
      if (m.type === 'live' || m.type === 'cmd' || m.type === 'config') fire(s, 'onmessage', asEvent(m));
      else if (m.type === 'revoke') { s.auto = false; s.readyState = 3; stop(); fire(s, 'onclose', { code: 4001 }); }
    }, (st) => {
      if (isUp(st)) { s.readyState = 1; fire(s, 'onopen', {}); c.send({ type: 'hello' }); c.send({ type: 'beacon', id }); }
      else if (isDown(st) && s.readyState === 1) { s.readyState = 0; fire(s, 'onclose', { code: 1006, transient: true }); }
    });
    timer = setInterval(() => c.send({ type: 'beacon', id }), 5000);
    s.close = () => { s.readyState = 3; stop(); };
    return s;
  }

  function remoteSocket(token) {
    const s = shell(); s.auto = true;
    const id = hex(6); let timer = null, c = null, lastOp = 0;
    const stop = () => { clearInterval(timer); if (c) c.close(); };
    c = chan('remote:' + token, (m) => {
      if (m.type === 'presence' || m.type === 'outline') lastOp = Date.now();
      if (m.type === 'live' || m.type === 'outline' || m.type === 'presence') fire(s, 'onmessage', asEvent(m));
      else if (m.type === 'revoke') { s.auto = false; s.readyState = 3; stop(); fire(s, 'onclose', { code: 4001 }); }
    }, (st) => {
      if (isUp(st)) { s.readyState = 1; fire(s, 'onopen', {}); c.send({ type: 'hello' }); c.send({ type: 'beacon', id }); }
      else if (isDown(st) && s.readyState === 1) { s.readyState = 0; fire(s, 'onclose', { code: 1006, transient: true }); }
    });
    timer = setInterval(() => {
      c.send({ type: 'beacon', id });
      if (s.readyState === 1 && Date.now() - lastOp > 10000) fire(s, 'onmessage', asEvent({ type: 'presence', operators: 0 }));
    }, 5000);
    s.send = (data) => {
      let m; try { m = JSON.parse(data); } catch { return; }
      if (!m || m.type !== 'rc') return;
      if (Date.now() - lastOp > 10000) { fire(s, 'onmessage', asEvent({ type: 'rcack', ok: false })); return; }
      c.send(m);
    };
    s.close = () => { s.readyState = 3; stop(); };
    return s;
  }

  // Output pages have no login: they ask for their own settings with their secret token.
  async function outputConfig(token) {
    const r = ok(await sb.rpc('output_config', { p_token: token }));
    if (!r) throw fail('Unknown output', 404);
    return { name: r.name, config: outputs.cleanConfig(r.config) };
  }
  const socket = (role, token) => (role === 'operator' ? operatorSocket() : role === 'output' ? outputSocket(token) : remoteSocket(token));

  // ---- routes: [method, pattern, handler(params, body, query)] ----
  const none = () => [];
  const later = () => { throw fail('This part of the app is coming in a later phase of the move to Supabase.', 501); };
  const routes = [
    ['GET', '/status', async () => {
      const js = await rpc('join_status', { p_email: '' });
      return { needsSetup: js.needsSetup, user: js.needsSetup ? null : await currentUser(), church: js.church };
    }],
    ['POST', '/setup', async (_, b) => {
      const name = str(b.name), email = str(b.email).toLowerCase(), password = typeof b.password === 'string' ? b.password : '';
      if (!name || !validEmail(email)) throw fail('Name and a valid email are required');
      if (password.length < 8) throw fail('Password must be at least 8 characters');
      const js = await rpc('join_status', { p_email: email });
      if (!js.needsSetup) throw fail('Already set up', 403);
      return signUp(email, password, { name, church_name: str(b.churchName) || 'My Church' });
    }],
    ['POST', '/join', async (_, b) => {
      const email = str(b.email).toLowerCase(), password = typeof b.password === 'string' ? b.password : '';
      if (!validEmail(email)) throw fail('Enter the email your administrator invited');
      if (password.length < 8) throw fail('Password must be at least 8 characters');
      const js = await rpc('join_status', { p_email: email });
      if (!js.invited) throw fail('That email has not been invited. Ask your administrator to add it under Team.', 403);
      return signUp(email, password, {});
    }],
    ['POST', '/login', async (_, b) => {
      const { error } = await sb.auth.signInWithPassword({ email: str(b.email).toLowerCase(), password: typeof b.password === 'string' ? b.password : '' });
      if (error) { if (isNet(error)) throw Object.assign(new Error('offline'), { offline: true }); throw fail(/invalid login/i.test(error.message) ? 'Incorrect email or password' : error.message, 401); }
      return { ok: true };
    }],
    ['POST', '/logout', async () => { await sb.auth.signOut(); return { ok: true }; }],
    ['POST', '/me/password', async (_, b) => {
      const me = await currentUser(); if (!me) throw fail('Sign in first', 401);
      if (typeof b.password !== 'string' || b.password.length < 8) throw fail('Password must be at least 8 characters');
      const chk = await sb.auth.signInWithPassword({ email: me.email, password: String(b.current || '') });
      if (chk.error) { if (isNet(chk.error)) throw Object.assign(new Error('offline'), { offline: true }); throw fail('Current password is incorrect', 403); }
      const { error } = await sb.auth.updateUser({ password: b.password });
      if (error) throw fail(error.message);
      return { ok: true };
    }],

    ['GET', '/users', async () => rpc('list_team')],
    ['POST', '/users', async (_, b) => { await rpc('invite_member', { p_name: str(b.name, 80), p_email: str(b.email), p_admin: !!b.isAdmin }); return { ok: true }; }],
    ['POST', '/users/:id/password', async ({ id }, b) => { await rpc('admin_set_password', { p_user: id, p_password: typeof b.password === 'string' ? b.password : '' }); return { ok: true }; }],
    ['DELETE', '/users/:id', async ({ id }) => { await rpc('revoke_invite', { p_email: decodeURIComponent(id) }); return { ok: true }; }],
    ['PUT', '/church', async (_, b) => { await rpc('update_church', { p_name: b.name === undefined ? null : String(b.name), p_default_theme: b.defaultTheme === undefined ? null : String(b.defaultTheme) }); return { ok: true }; }],

    ['GET', '/themes', async () => ok(await sb.from('themes').select('*').order('id')).map(themeRow)],
    ['POST', '/themes', async (_, b) => {
      const t = theme.cleanTheme(b); if (!t) throw fail('A theme needs a name');
      return themeRow(ok(await sb.from('themes').insert({ name: t.name, data: t }).select().single()));
    }],
    ['PUT', '/themes/:id', async ({ id }, b) => {
      const t = theme.cleanTheme(b); if (!t) throw fail('A theme needs a name');
      const r = ok(await sb.from('themes').update({ name: t.name, data: t, updated_at: new Date().toISOString() }).eq('id', id).select());
      if (!r.length) throw fail('No such theme', 404);
      return themeRow(r[0]);
    }],
    ['DELETE', '/themes/:id', async ({ id }) => { await rpc('delete_theme', { p_id: Number(id) }); return { ok: true }; }],

    ['GET', '/songs', async () => ok(await sb.from('songs').select('*')).map(songRow).sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))],
    ['POST', '/songs/bulk', async (_, b) => {
      const list = Array.isArray(b.songs) ? b.songs : null;
      if (!list || !list.length || list.length > 500) throw fail('Send between 1 and 500 songs');
      const rows = list.map((s) => { const sections = cleanSections(s && s.sections); const title = str(s && s.title); return title && sections && sections.length ? { title, ccli: str(s.ccli, 30), copyright: str(s.copyright, 300), lyrics: String(s.lyrics || '').slice(0, 20000), sections, arrangement: [], per_slide: cleanPerSlide(s.perSlide) } : null; }).filter(Boolean);
      const made = rows.length ? ok(await sb.from('songs').insert(rows).select()) : [];
      return { imported: made.length, skipped: list.length - made.length, songs: made.map(songRow) };
    }],
    ['POST', '/songs', async (_, b) => {
      const title = str(b.title), sections = cleanSections(b.sections);
      if (!title || !sections) throw fail('Title and sections are required');
      return songRow(ok(await sb.from('songs').insert({ title, ccli: str(b.ccli, 30), copyright: str(b.copyright, 300), lyrics: String(b.lyrics || '').slice(0, 20000), sections, arrangement: cleanArrangement(b.arrangement, sections.length), per_slide: cleanPerSlide(b.perSlide) }).select().single()));
    }],
    ['PUT', '/songs/:id', async ({ id }, b) => {
      const title = str(b.title), sections = cleanSections(b.sections);
      if (!title || !sections) throw fail('Title and sections are required');
      const r = ok(await sb.from('songs').update({ title, ccli: str(b.ccli, 30), copyright: str(b.copyright, 300), lyrics: String(b.lyrics || '').slice(0, 20000), sections, arrangement: cleanArrangement(b.arrangement, sections.length), per_slide: cleanPerSlide(b.perSlide), updated_at: new Date().toISOString() }).eq('id', id).select());
      if (!r.length) throw fail('No such song', 404);
      return songRow(r[0]);
    }],
    ['DELETE', '/songs/:id', async ({ id }) => { ok(await sb.from('songs').delete().eq('id', id)); return { ok: true }; }],

    ['GET', '/templates', async () => ok(await sb.from('service_templates').select('id,name,groups,created_at')).map((r) => ({ id: r.id, name: r.name, items: r.groups.length, createdAt: r.created_at })).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))],
    ['POST', '/templates', async (_, b) => {
      const name = str(b.name, 80); if (!name) throw fail('Give the template a name.');
      const all = ok(await sb.from('service_templates').select('id,name'));
      const existing = all.find((t) => t.name.toLowerCase() === name.toLowerCase());
      if (!existing && all.length >= 50) throw fail('Template limit reached. Delete one first.');
      const src = ok(await sb.from('services').select('groups,theme').eq('id', Number(b.fromService)).maybeSingle());
      if (!src) throw fail('No such service', 404);
      if (existing) { ok(await sb.from('service_templates').update({ groups: src.groups, theme: src.theme }).eq('id', existing.id)); return { id: existing.id, name, replaced: true }; }
      const r = ok(await sb.from('service_templates').insert({ name, groups: src.groups, theme: src.theme }).select('id').single());
      return { id: r.id, name, replaced: false };
    }],
    ['DELETE', '/templates/:id', async ({ id }) => {
      const r = ok(await sb.from('service_templates').delete().eq('id', id).select('id'));
      if (!r.length) throw fail('No such template', 404);
      return { ok: true };
    }],

    ['GET', '/services', async () => ok(await sb.from('services').select(SVC_LIST).order('date', { ascending: false }).order('id', { ascending: false })).map((r) => svcRow(r, false))],
    ['POST', '/services', async (_, b) => {
      let groups = [], themeKey = str(b.theme, 40);
      if (b.templateId) {
        const t = ok(await sb.from('service_templates').select('groups,theme').eq('id', Number(b.templateId)).maybeSingle());
        if (!t) throw fail('That template no longer exists.', 404);
        groups = freshIds(t.groups); themeKey = themeKey || t.theme;
      } else if (b.copyFrom) {
        const src = ok(await sb.from('services').select('groups').eq('id', Number(b.copyFrom)).maybeSingle());
        if (src) groups = src.groups;
      } else if (b.groups !== undefined) {
        groups = cleanGroups(b.groups); if (!groups) throw fail('That file is not a valid service.');
      }
      return rpc('create_service', { p_title: str(b.title) || 'Untitled service', p_date: str(b.date, 10), p_theme: themeKey, p_groups: groups });
    }],
    ['GET', '/services/:id', async ({ id }) => {
      const r = ok(await sb.from('services').select('*').eq('id', id).maybeSingle());
      if (!r) throw fail('No such service', 404);
      return svcRow(r);
    }],
    ['PUT', '/services/:id', async ({ id }, b) => saveService(Number(id), b)],
    ['DELETE', '/services/:id', async ({ id }) => { ok(await sb.from('services').delete().eq('id', id)); return { ok: true }; }],
    ['GET', '/services/:id/versions', async ({ id }) => rpc('list_versions', { p_id: Number(id) })],
    ['POST', '/services/:id/versions/:vid/restore', async ({ id, vid }) => rpc('restore_service_version', { p_id: Number(id), p_vid: Number(vid) })],

    ['GET', '/backup', async () => {
      const me = await currentUser(); if (!me || !me.isAdmin) throw fail('Admin only', 403);
      const all = async (t) => ok(await sb.from(t).select('*'));
      return { app: 'worship-presenter', backend: 'supabase', exportedAt: new Date().toISOString(), church: (await all('church'))[0], songs: await all('songs'), themes: await all('themes'), services: await all('services'), templates: await all('service_templates') };
    }],


    ['GET', '/outputs', async () => ok(await sb.from('outputs').select('*').order('id')).map(outRow)],
    ['GET', '/outputs/status', async () => {
      const st = opLive ? opLive.stats() : { outputs: {}, operators: 0 };
      const rows = ok(await sb.from('outputs').select('id,token').order('id'));
      return { operators: st.operators, outputs: rows.map((o) => ({ id: o.id, connected: st.outputs[o.token] || 0 })) };
    }],
    ['GET', '/output-presets', () => outputs.PRESETS],
    ['POST', '/outputs', async (_, b) => {
      const name = outputs.cleanName(b.name) || 'New output';
      const row = ok(await sb.from('outputs').insert({ name, config: outputs.cleanConfig(b.config) }).select().single());
      if (opLive) await opLive.syncOutputs();
      return outRow(row);
    }],
    ['PUT', '/outputs/:id', async ({ id }, b) => {
      const prev = ok(await sb.from('outputs').select('*').eq('id', id).maybeSingle());
      if (!prev) throw fail('No such output', 404);
      const name = b.name === undefined ? prev.name : outputs.cleanName(b.name);
      if (!name) throw fail('Give the output a name.');
      const cfg = outputs.cleanConfig(b.config, outRow(prev).config);
      const row = ok(await sb.from('outputs').update({ name, config: cfg }).eq('id', id).select().single());
      if (opLive) { opLive.notify(row.token); for (const t of await rpc('output_tokens_following', { p_id: Number(id) })) opLive.notify(t); }
      return outRow(row);
    }],
    ['POST', '/outputs/:id/regenerate', async ({ id }) => {
      const r = await rpc('regenerate_output_token', { p_id: Number(id) });
      if (opLive) { opLive.revoke(r.old); await opLive.syncOutputs(); }
      return outRow(ok(await sb.from('outputs').select('*').eq('id', id).single()));
    }],
    ['DELETE', '/outputs/:id', async ({ id }) => {
      const row = ok(await sb.from('outputs').delete().eq('id', id).select('token'));
      if (opLive) for (const r of row) opLive.revoke(r.token);
      return { ok: true };
    }],
    ['GET', '/output-config/:token', async ({ token }) => outputConfig(decodeURIComponent(token))],
    ['GET', '/remote', async () => ({ token: await rpc('get_remote_token'), connected: opLive ? opLive.stats().remotes : 0 })],
    ['POST', '/remote/regenerate', async () => {
      const r = await rpc('regenerate_remote_token');
      if (opLive) opLive.rotateRemote(r.old, r.token);
      return { token: r.token, connected: 0 };
    }],

    // Not moved yet: these answer "empty" so the rest of the app starts normally.
    ['GET', '/fonts', none], ['GET', '/media', none], ['GET', '/bible/translations', none],
  ];
  const compiled = routes.map(([method, pat, fn]) => ({ method, re: new RegExp('^' + pat.replace(/:[a-z]+/g, '([^/]+)') + '$'), names: [...pat.matchAll(/:([a-z]+)/g)].map((m) => m[1]), fn }));

  async function api(path, { method = 'GET', body } = {}) {
    const clean = path.split('?')[0];
    for (const r of compiled) {
      if (r.method !== method) continue;
      const m = r.re.exec(clean); if (!m) continue;
      const params = Object.fromEntries(r.names.map((n, i) => [n, m[i + 1]]));
      return guard(() => r.fn(params, body || {}));
    }
    return later();
  }
  return { api, client: sb, socket, outputConfig };
}
