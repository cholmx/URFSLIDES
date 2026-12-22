// Supabase backend for the app. It answers the same calls the Node server does
// (api('/songs'), api('/services/3', …)) so the rest of the app doesn't care which one it talks to.
import { createClient } from '@supabase/supabase-js';
import clean from '../../server/clean.js';
import merge from '../../server/merge.js';
import theme from '../../server/theme.js';
import outputs from '../../server/outputs.js';
import sniffLib from '../../server/sniff.js';
import fontcss from '../../server/fontcss.js';
import bibleCore from '../../server/bible-core.js';
import bibleImport from '../../server/bible-import.js';

const { cleanGroups, cleanSections, cleanArrangement, cleanPerSlide, str } = clean;
const { sniff, LIMITS, MIME, cleanName: cleanFileName } = sniffLib;

const fail = (message, status = 400, data) => Object.assign(new Error(message), { status, data });
const isNet = (e) => !!e && (e.status === 0 || /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(String(e.message || e)));
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const freshIds = (groups) => groups.map((g) => ({ ...g, id: hex(5), slides: (g.slides || []).map((s) => ({ ...s, id: hex(5) })) }));
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

const RC = new Set(['next', 'prev', 'blank', 'clear', 'logo', 'freeze', 'back', 'welcome', 'music', 'play', 'pause', 'restart', 'goto', 'mixMusic', 'mixVideo', 'alert']);

export function createBackend({ url, anonKey, vsn, fontFetch }) {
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
  const svcRow = (r, full = true) => ({ id: r.id, title: r.title, date: r.date, time: r.time || '', theme: r.theme, version: r.version, updatedAt: r.updated_at, ...(full ? { groups: r.groups } : {}) });
  const outRow = (r) => ({ id: r.id, name: r.name, token: r.token, config: outputs.cleanConfig(r.config) });
  const SVC_LIST = 'id,title,date,time,theme,version,updated_at';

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

  const cleanTime = (v) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '');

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
        if (m.action === 'alert') cmd.text = typeof m.text === 'string' ? m.text.trim().slice(0, 140) : '';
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


  // ---- media library and fonts live in Supabase Storage (public buckets, unguessable names) ----
  const mediaRow = (r) => ({ id: r.id, name: r.name, type: r.type, file: r.file, size: Number(r.size), addedAt: r.added_at });
  const publicUrl = (bucket, file) => `${url}/storage/v1/object/public/${bucket}/${file}`;
  const storageError = (status, text) => {
    let msg = ''; try { msg = JSON.parse(text).message || ''; } catch { /* not JSON */ }
    if (status === 413 || /exceeded the maximum|too large/i.test(msg)) return fail('That file is bigger than your Supabase storage allows. Raise the limit in Supabase → Storage → Settings, or use a smaller file.', 413);
    if (status === 401 || status === 403) return fail('You are not allowed to upload. Sign in again.', 403);
    return fail(msg || 'Upload failed.', 400);
  };
  async function uploadMedia(file, onProgress = () => {}) {
    return guard(async () => {
      const kind = sniff(new Uint8Array(await file.slice(0, 32).arrayBuffer()));
      if (!kind) throw fail('Unsupported file. Use JPG, PNG, GIF, WebP, MP4, WebM, MP3, M4A, OGG, WAV or FLAC.', 415);
      if (file.size > LIMITS[kind.type]) throw fail(`${kind.type[0].toUpperCase() + kind.type.slice(1)} files can be up to ${Math.round(LIMITS[kind.type] / 1048576)} MB.`, 413);
      const name = hex(32) + '.' + kind.ext;
      const { data: { session } } = await sb.auth.getSession();
      if (!session) throw fail('Sign in first', 401);
      if (typeof XMLHttpRequest !== 'undefined') { // a real request so the progress bar moves
        await new Promise((resolve, reject) => {
          const x = new XMLHttpRequest();
          x.open('POST', `${url}/storage/v1/object/media/${name}`);
          x.setRequestHeader('apikey', anonKey); x.setRequestHeader('Authorization', 'Bearer ' + session.access_token);
          x.setRequestHeader('x-upsert', 'false'); x.setRequestHeader('cache-control', 'max-age=31536000'); x.setRequestHeader('Content-Type', MIME[kind.ext]);
          x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
          x.onload = () => (x.status < 300 ? resolve() : reject(storageError(x.status, x.responseText)));
          x.onerror = () => reject(Object.assign(new Error('offline'), { offline: true }));
          x.send(file);
        });
      } else {
        const r = await sb.storage.from('media').upload(name, await file.arrayBuffer(), { contentType: MIME[kind.ext], upsert: false });
        if (r.error) throw storageError(Number(r.error.statusCode) || 400, JSON.stringify({ message: r.error.message }));
      }
      onProgress(1);
      return mediaRow(ok(await sb.from('media').insert({ name: cleanFileName(file.name), type: kind.type, file: name, size: file.size }).select().single()));
    });
  }

  const sha = async (buf) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const doFetch = (...a) => (fontFetch || fetch)(...a);
  async function importFont(requested) {
    const family = String(requested || '').trim().replace(/\s+/g, ' ');
    if (!fontcss.validFamily(family)) throw fail('Enter a font name exactly as it appears on fonts.google.com, for example “Montserrat”.');
    const have = ok(await sb.from('fonts').select('id,family'));
    if (have.some((f) => f.family.toLowerCase() === family.toLowerCase())) throw fail(`“${family}” is already imported.`, 409);
    if (have.length >= 40) throw fail('Font limit reached. Remove one first.');
    let css = null;
    try {
      for (const w of fontcss.WEIGHT_TRIES) {
        const res = await doFetch(fontcss.cssUrl(family, w));
        if (res.ok) { css = await res.text(); break; }
        if (res.status !== 400) { if (res.status === 404) break; throw fail('Google Fonts returned an error. Try again in a moment.', 502); }
      }
    } catch (e) { if (e.status) throw e; throw fail('Could not reach Google Fonts. Check the internet connection and try again.', 502); }
    if (!css) throw fail(`“${family}” was not found on Google Fonts. Check the spelling and capitalization.`, 404);
    const faces = fontcss.parseFaces(css).filter((f) => fontcss.SUBSETS.has(f.subset));
    if (!faces.length) throw fail(`No usable font files were found for “${family}”.`, 404);
    const urls = [...new Set(faces.map((f) => f.url))];
    if (urls.length > fontcss.MAX_FILES) throw fail('This font has too many files to import.');
    const local = new Map();
    try {
      for (const u of urls) {
        const res = await doFetch(u);
        if (!res.ok) throw fail('A font file could not be downloaded. Try again.', 502);
        const buf = await res.arrayBuffer();
        if (!buf.byteLength || buf.byteLength > fontcss.MAX_FILE_BYTES) throw fail('A font file was an unexpected size.', 502);
        if (String.fromCharCode(...new Uint8Array(buf, 0, 4)) !== 'wOF2') throw fail('A downloaded file was not a valid font.', 502);
        const name = (await sha(buf)).slice(0, 32) + '.woff2';
        const up = await sb.storage.from('fonts').upload(name, buf, { contentType: 'font/woff2', upsert: true, cacheControl: '31536000' });
        if (up.error) throw fail('Could not store the font. ' + up.error.message, 400);
        local.set(u, name);
      }
    } catch (e) { if (e.status) throw e; throw fail('Could not download the font files. Check the internet connection and try again.', 502); }
    const rules = fontcss.buildRules(family, faces, (f) => publicUrl('fonts', local.get(f.url)));
    const row = ok(await sb.from('fonts').insert({ family, css: rules, files: [...local.values()] }).select('id,family').single());
    return { id: row.id, family: row.family };
  }
  const fontsCss = async () => { const t = await rpc('fonts_css'); return typeof t === 'string' ? t : ''; };


  // ---- scripture: the World English Bible is a file served with the site; imported translations live in the database ----
  const WEB_META = { id: 0, abbr: 'WEB', name: 'World English Bible', license: 'Public Domain (eBible.org). "World English Bible" is a trademark of eBible.org.', builtin: true, verses: 31098 };
  const rowCache = new Map(); // abbr (lower case) -> Promise of rows [book, chapter, verse, text]
  async function readWeb() {
    const res = await fetch('/bible-web.bin');
    if (!res.ok) throw fail('The Bible file could not be loaded.', 502);
    let buf = new Uint8Array(await res.arrayBuffer());
    if (buf[0] === 0x1f && buf[1] === 0x8b) { // gzip (some hosts already unpack it for us)
      buf = new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    }
    const web = JSON.parse(new TextDecoder().decode(buf));
    const rows = [];
    web.books.forEach((ch, bi) => ch.forEach((vs, ci) => vs.forEach((t, vi) => { if (t) rows.push([bi + 1, ci + 1, vi + 1, t]); })));
    return rows;
  }
  const importedMeta = (r) => ({ id: r.id, abbr: r.abbr, name: r.name, license: r.license, builtin: false, verses: r.verses });
  const importedList = async () => ok(await sb.from('bible_imports').select('id,abbr,name,license,verses').order('abbr'));
  async function rowsFor(abbr) {
    const key = String(abbr || 'WEB').toLowerCase();
    if (!rowCache.has(key)) {
      const p = key === 'web' ? readWeb() : (async () => {
        const r = ok(await sb.from('bible_imports').select('data').ilike('abbr', key.replace(/[\\%_]/g, '\\$&')).maybeSingle());
        if (!r) throw fail('Unknown translation', 404);
        return r.data;
      })();
      rowCache.set(key, p); p.catch(() => rowCache.delete(key));
    }
    return rowCache.get(key);
  }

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

    ['GET', '/services', async () => {
      const q = (cols) => sb.from('services').select(cols).order('date', { ascending: false }).order('id', { ascending: false });
      let r = await q(SVC_LIST);
      if (r.error && /time/i.test(r.error.message || '')) r = await q(SVC_LIST.replace(',time', '')); // the start-time migration hasn't been run yet: still show the app
      return ok(r).map((x) => svcRow(x, false));
    }],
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
      const made = await rpc('create_service', { p_title: str(b.title) || 'Untitled service', p_date: str(b.date, 10), p_theme: themeKey, p_groups: groups });
      const time = cleanTime(b.time);
      if (time) { ok(await sb.from('services').update({ time }).eq('id', made.id)); made.time = time; }
      return made;
    }],
    ['PATCH', '/services/:id', async ({ id }, b) => {
      const q = await sb.from('services').select('title,date,time').eq('id', Number(id)).maybeSingle();
      if (q.error && /time/i.test(q.error.message || '')) throw fail('Start times need one more database update. Run the newest migration (supabase/migrations/20260105000000_service_time.sql), then try again.', 400);
      const cur = ok(q);
      if (!cur) throw fail('No such service', 404);
      const row = { title: b.title === undefined ? cur.title : str(b.title) || cur.title, date: b.date === undefined ? cur.date : str(b.date, 10), time: b.time === undefined ? cur.time : cleanTime(b.time), updated_at: new Date().toISOString() };
      ok(await sb.from('services').update(row).eq('id', Number(id)));
      return svcRow({ id: Number(id), ...row, theme: '', version: 0 }, false);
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

    ['GET', '/bible/translations', async () => [WEB_META, ...(await importedList()).map(importedMeta)]],
    ['GET', '/bible/books', () => bibleCore.BOOKS.map((b, i) => ({ n: i + 1, name: b[0] }))],
    ['GET', '/bible/passage', async (_, __, q) => {
      const rows = await rowsFor(q.get('t'));
      const ref = bibleCore.parseReference(q.get('ref'));
      if (!ref) throw fail('I couldn’t read that reference. Try something like “John 3:16-18” or “Psalm 23”.');
      const verses = bibleCore.passageFrom(rows, ref);
      if (!verses.length) throw fail(`Nothing found for that reference in ${String(q.get('t') || 'WEB').toUpperCase()}.`, 404);
      return { translation: q.get('t') || 'WEB', book: { n: ref.book, name: bibleCore.bookName(ref.book) }, verses, ends: bibleCore.chapterEnds(rows, ref.book, verses) };
    }],
    ['GET', '/bible/search', async (_, __, q) => bibleCore.searchRows(await rowsFor(q.get('t')), q.get('q'))],
    ['POST', '/bible/import', async (_, b) => {
      const abbr = str(b.abbr, 12), name = str(b.name, 80), license = str(b.license, 300);
      if (!/^[A-Za-z0-9]{2,12}$/.test(abbr)) throw fail('Use a short abbreviation of letters and numbers, like “NKJV” or “MyBible”.');
      if (!name) throw fail('Give the translation a name.');
      if (license.length < 3) throw fail('Add a license note (for example “Public Domain” or “Licensed through our church”). You are responsible for having the right to use what you import.');
      if (abbr.toLowerCase() === 'web' || (await importedList()).some((t) => t.abbr.toLowerCase() === abbr.toLowerCase())) throw fail(`A translation called “${abbr}” already exists.`, 409);
      if (typeof b.content !== 'string' || !b.content.trim()) throw fail('No file content received.');
      let parsed;
      try { parsed = bibleImport.parseBible(b.content, str(b.filename, 200)); } catch { throw fail('That file could not be read. Check that it is a Bible in text, CSV, JSON, Zefania or OSIS format.'); }
      if (parsed.rows.length < 100) throw fail(`Only ${parsed.rows.length} verses could be read (format detected: ${parsed.format}). See the supported formats and try again.`);
      const row = ok(await sb.from('bible_imports').insert({ abbr, name, license, verses: parsed.rows.length, data: parsed.rows }).select('id').single());
      return { id: row.id, abbr, verses: parsed.rows.length, format: parsed.format };
    }],
    ['DELETE', '/bible/translations/:id', async ({ id }) => {
      if (Number(id) === 0) throw fail('The built-in translation cannot be removed.');
      const gone = ok(await sb.from('bible_imports').delete().eq('id', id).select('abbr'));
      if (!gone.length) throw fail('No such translation', 404);
      rowCache.delete(gone[0].abbr.toLowerCase());
      return { ok: true };
    }],
    ['POST', '/import/google-slides', async (_, b) => {
      const { data, error, response } = await sb.functions.invoke('google-slides', { body: { url: String(b.url || '') } });
      if (error) {
        if (isNet(error)) throw Object.assign(new Error('offline'), { offline: true });
        let msg = ''; try { msg = (await (error.context || response).json()).error; } catch { /* not JSON */ }
        const st = (error.context && error.context.status) || 502;
        throw fail(msg || (st === 404 ? 'The Google Slides importer is not installed yet. Deploy the google-slides function in Supabase.' : 'Couldn’t get that deck.'), st);
      }
      return data;
    }],
    ['GET', '/media', async () => ok(await sb.from('media').select('*').order('id', { ascending: false })).map(mediaRow)],
    ['PUT', '/media/:id', async ({ id }, b) => {
      const r = ok(await sb.from('media').update({ name: cleanFileName(b.name) }).eq('id', id).select());
      if (!r.length) throw fail('No such file', 404);
      return mediaRow(r[0]);
    }],
    ['DELETE', '/media/:id', async ({ id }) => {
      const r = ok(await sb.from('media').delete().eq('id', id).select('file'));
      if (!r.length) throw fail('No such file', 404);
      await sb.storage.from('media').remove(r.map((x) => x.file)).catch(() => {});
      return { ok: true };
    }],
    ['GET', '/fonts', async () => ok(await sb.from('fonts').select('id,family').order('family')).sort((a, b) => a.family.localeCompare(b.family, undefined, { sensitivity: 'base' }))],
    ['POST', '/fonts', async (_, b) => importFont(b.family)],
    ['DELETE', '/fonts/:id', async ({ id }) => {
      const gone = ok(await sb.from('fonts').delete().eq('id', id).select('files'));
      if (!gone.length) throw fail('No such font', 404);
      const still = new Set(ok(await sb.from('fonts').select('files')).flatMap((r) => r.files));
      const drop = gone.flatMap((r) => r.files).filter((f) => !still.has(f));
      if (drop.length) await sb.storage.from('fonts').remove(drop).catch(() => {});
      return { ok: true };
    }],

  ];
  const compiled = routes.map(([method, pat, fn]) => ({ method, re: new RegExp('^' + pat.replace(/:[a-z]+/g, '([^/]+)') + '$'), names: [...pat.matchAll(/:([a-z]+)/g)].map((m) => m[1]), fn }));

  async function api(path, { method = 'GET', body } = {}) {
    const [clean, qs] = path.split('?'); const query = new URLSearchParams(qs || '');
    for (const r of compiled) {
      if (r.method !== method) continue;
      const m = r.re.exec(clean); if (!m) continue;
      const params = Object.fromEntries(r.names.map((n, i) => [n, m[i + 1]]));
      return guard(() => r.fn(params, body || {}, query));
    }
    return later();
  }
  return { api, client: sb, socket, outputConfig, uploadMedia, fontsCss, googleSlides: async (u) => { const d = await api('/import/google-slides', { method: 'POST', body: { url: u } }); return d.arrayBuffer ? d.arrayBuffer() : d; } };
}
