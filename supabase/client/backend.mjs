// Supabase backend for the app. It answers the same calls the Node server does
// (api('/songs'), api('/services/3', …)) so the rest of the app doesn't care which one it talks to.
import { createClient } from '@supabase/supabase-js';
import clean from '../../server/clean.js';
import merge from '../../server/merge.js';
import theme from '../../server/theme.js';

const { cleanGroups, cleanSections, cleanArrangement, cleanPerSlide, str } = clean;

const fail = (message, status = 400, data) => Object.assign(new Error(message), { status, data });
const isNet = (e) => !!e && (e.status === 0 || /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(String(e.message || e)));
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const freshIds = (groups) => groups.map((g) => ({ ...g, id: hex(5), slides: (g.slides || []).map((s) => ({ ...s, id: hex(5) })) }));
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

export function createBackend({ url, anonKey }) {
  const sb = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });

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

    // Not moved yet: these answer "empty" so the rest of the app starts normally.
    ['GET', '/outputs', none], ['GET', '/outputs/status', () => ({ operators: 0, outputs: [] })], ['GET', '/output-presets', none],
    ['GET', '/fonts', none], ['GET', '/media', none], ['GET', '/bible/translations', none],
    ['GET', '/remote', () => ({ token: '', connected: 0 })],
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
  return { api, client: sb };
}
