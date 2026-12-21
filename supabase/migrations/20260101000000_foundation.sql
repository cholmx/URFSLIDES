-- Worship Presenter on Supabase — phase 1: team, songs, services, themes.
-- Everyone on the team has the same access (matching the app's "single mode"); admins also manage the team.

create extension if not exists pgcrypto with schema extensions;

-- ---------- tables ----------
create table if not exists public.church (
  id int primary key default 1 check (id = 1),
  name text not null default 'My Church',
  timezone text not null default 'UTC',
  default_theme text not null default 'preset:midnight',
  remote_token text not null default ''
);
insert into public.church (id) values (1) on conflict do nothing;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  email text not null,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.invites (
  email text primary key,
  name text not null,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.songs (
  id bigint generated always as identity primary key,
  title text not null,
  ccli text not null default '',
  copyright text not null default '',
  lyrics text not null default '',
  sections jsonb not null default '[]',
  arrangement jsonb not null default '[]',
  per_slide int not null default 4,
  updated_at timestamptz not null default now()
);

create table if not exists public.services (
  id bigint generated always as identity primary key,
  title text not null,
  date text not null default '',
  theme text not null default '',
  groups jsonb not null default '[]',
  version int not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

create table if not exists public.service_versions (
  id bigint generated always as identity primary key,
  service_id bigint not null references public.services (id) on delete cascade,
  version int not null,
  title text not null,
  groups jsonb not null,
  saved_by uuid references public.profiles (id) on delete set null,
  saved_at timestamptz not null default now()
);
create index if not exists service_versions_by_service on public.service_versions (service_id, id desc);

create table if not exists public.service_templates (
  id bigint generated always as identity primary key,
  name text not null,
  groups jsonb not null default '[]',
  theme text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.themes (
  id bigint generated always as identity primary key,
  name text not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.activity (
  id bigint generated always as identity primary key,
  user_id uuid,
  action text not null,
  item text not null default '',
  at timestamptz not null default now()
);

-- ---------- access helpers ----------
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid()) $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid() and is_admin) $$;

-- ---------- sign-up rules: the first person becomes admin; everyone else needs an invite ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.invites; nm text;
begin
  perform pg_advisory_xact_lock(7001);
  nm := coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1));
  if not exists (select 1 from public.profiles) then
    insert into public.profiles (id, name, email, is_admin) values (new.id, nm, lower(new.email), true);
    update public.church set name = coalesce(nullif(trim(new.raw_user_meta_data ->> 'church_name'), ''), name) where id = 1;
    insert into public.activity (user_id, action, item) values (new.id, 'setup', '');
  else
    select * into inv from public.invites where email = lower(new.email);
    if not found then
      raise exception 'This email has not been invited to the team';
    end if;
    insert into public.profiles (id, name, email, is_admin) values (new.id, inv.name, lower(new.email), inv.is_admin);
    delete from public.invites where email = inv.email;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- what the sign-in screen needs before anyone is logged in
create or replace function public.join_status(p_email text default '') returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'needsSetup', not exists (select 1 from public.profiles),
    'invited', exists (select 1 from public.invites where email = lower(trim(p_email))),
    'church', (select jsonb_build_object('name', name, 'timezone', timezone, 'defaultTheme', default_theme) from public.church where id = 1));
$$;

-- ---------- row level security: team members only ----------
alter table public.church enable row level security;
alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.songs enable row level security;
alter table public.services enable row level security;
alter table public.service_versions enable row level security;
alter table public.service_templates enable row level security;
alter table public.themes enable row level security;
alter table public.activity enable row level security;

do $$ declare t text; begin
  foreach t in array array['songs', 'services', 'service_versions', 'service_templates', 'themes'] loop
    execute format('drop policy if exists team_all on public.%I', t);
    execute format('create policy team_all on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
  end loop;
end $$;

drop policy if exists church_read on public.church;
create policy church_read on public.church for select to authenticated using (public.is_member());
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (public.is_member());
drop policy if exists invites_read on public.invites;
create policy invites_read on public.invites for select to authenticated using (public.is_admin());
drop policy if exists activity_read on public.activity;
create policy activity_read on public.activity for select to authenticated using (public.is_admin());

-- ---------- activity log (admins can see who changed what) ----------
create or replace function public.log_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare label text; nm text; act text;
begin
  nm := case when tg_op = 'DELETE' then coalesce(to_jsonb(old) ->> 'title', to_jsonb(old) ->> 'name', '')
             else coalesce(to_jsonb(new) ->> 'title', to_jsonb(new) ->> 'name', '') end;
  label := case tg_table_name when 'songs' then 'song' when 'services' then 'service' when 'service_templates' then 'template' else 'theme' end;
  act := label || '.' || case tg_op when 'INSERT' then 'create' when 'UPDATE' then 'update' else 'delete' end;
  insert into public.activity (user_id, action, item) values (auth.uid(), act, left(nm, 200));
  delete from public.activity where id <= (select max(id) from public.activity) - 500;
  return null;
end $$;

drop trigger if exists log_songs on public.songs;
create trigger log_songs after insert or update or delete on public.songs for each row execute function public.log_change();
drop trigger if exists log_services on public.services;
create trigger log_services after insert or update or delete on public.services for each row execute function public.log_change();
drop trigger if exists log_templates on public.service_templates;
create trigger log_templates after insert or update or delete on public.service_templates for each row execute function public.log_change();
drop trigger if exists log_themes on public.themes;
create trigger log_themes after insert or update or delete on public.themes for each row execute function public.log_change();

-- ---------- church settings ----------
create or replace function public.update_church(p_name text default null, p_default_theme text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception 'Sign in first'; end if;
  if p_name is not null then
    if not public.is_admin() then raise exception 'Admin only'; end if;
    if length(trim(p_name)) = 0 then raise exception 'Name required'; end if;
    update public.church set name = left(trim(p_name), 100) where id = 1;
  end if;
  if p_default_theme is not null then
    if p_default_theme !~ '^(preset:[a-z0-9-]+|custom:\d+)$' then raise exception 'Bad theme'; end if;
    update public.church set default_theme = p_default_theme where id = 1;
  end if;
end $$;

create or replace function public.delete_theme(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare k text := 'custom:' || p_id;
begin
  if not public.is_member() then raise exception 'Sign in first'; end if;
  delete from public.themes where id = p_id;
  update public.church set default_theme = 'preset:midnight' where default_theme = k;
  update public.services set theme = '' where theme = k;
  update public.service_templates set theme = '' where theme = k;
end $$;

-- ---------- services (with version history) ----------
create or replace function public.svc_json(s public.services, with_groups boolean default true) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', s.id, 'title', s.title, 'date', s.date, 'theme', s.theme, 'version', s.version, 'updatedAt', s.updated_at)
         || case when with_groups then jsonb_build_object('groups', s.groups) else '{}'::jsonb end
$$;

create or replace function public.create_service(p_title text, p_date text, p_theme text, p_groups jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.services;
begin
  if not public.is_member() then raise exception 'Sign in first'; end if;
  if jsonb_typeof(p_groups) <> 'array' then raise exception 'Groups must be a list'; end if;
  insert into public.services (title, date, theme, groups, updated_by)
    values (coalesce(nullif(trim(p_title), ''), 'Untitled service'), left(coalesce(p_date, ''), 10), left(coalesce(p_theme, ''), 40), p_groups, auth.uid())
    returning * into s;
  insert into public.service_versions (service_id, version, title, groups, saved_by) values (s.id, 1, s.title, s.groups, auth.uid());
  return public.svc_json(s);
end $$;

-- Saves when p_base is the current version. Otherwise it reports what changed so the app can merge both sets of edits.
create or replace function public.save_service(p_id bigint, p_base int, p_title text, p_date text, p_theme text, p_groups jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cur public.services; base public.service_versions; nm text; nxt int; s public.services;
begin
  if not public.is_member() then raise exception 'Sign in first'; end if;
  if jsonb_typeof(p_groups) <> 'array' then raise exception 'Invalid groups'; end if;
  select * into cur from public.services where id = p_id for update;
  if not found then raise exception 'No such service' using errcode = 'P0002'; end if;
  if p_base is distinct from cur.version then
    select * into base from public.service_versions where service_id = p_id and version = p_base order by id desc limit 1;
    select name into nm from public.profiles where id = cur.updated_by;
    return jsonb_build_object('stale', true, 'current', public.svc_json(cur), 'by', coalesce(nm, ''),
      'base', case when base.id is null then null else jsonb_build_object('title', base.title, 'groups', base.groups) end);
  end if;
  nxt := cur.version + 1;
  update public.services set title = coalesce(nullif(trim(p_title), ''), cur.title), date = left(coalesce(p_date, ''), 10), theme = left(coalesce(p_theme, ''), 40),
    groups = p_groups, version = nxt, updated_at = now(), updated_by = auth.uid() where id = p_id returning * into s;
  insert into public.service_versions (service_id, version, title, groups, saved_by) values (p_id, nxt, s.title, s.groups, auth.uid());
  delete from public.service_versions where service_id = p_id and id not in (select id from public.service_versions where service_id = p_id order by id desc limit 100);
  return jsonb_build_object('stale', false, 'service', public.svc_json(s));
end $$;

create or replace function public.restore_service_version(p_id bigint, p_vid bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.service_versions; cur public.services; s public.services;
begin
  if not public.is_member() then raise exception 'Sign in first'; end if;
  select * into v from public.service_versions where id = p_vid and service_id = p_id;
  select * into cur from public.services where id = p_id for update;
  if v.id is null or cur.id is null then raise exception 'Not found' using errcode = 'P0002'; end if;
  update public.services set title = v.title, groups = v.groups, version = cur.version + 1, updated_at = now(), updated_by = auth.uid() where id = p_id returning * into s;
  insert into public.service_versions (service_id, version, title, groups, saved_by) values (p_id, s.version, s.title, s.groups, auth.uid());
  return public.svc_json(s);
end $$;

create or replace function public.list_versions(p_id bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'version', v.version, 'title', v.title, 'savedAt', v.saved_at, 'savedBy', u.name) order by v.id desc), '[]'::jsonb)
  from public.service_versions v left join public.profiles u on u.id = v.saved_by
  where v.service_id = p_id and public.is_member();
$$;

-- ---------- team management (admin only) ----------
create or replace function public.list_team() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  return coalesce((select jsonb_agg(x order by x ->> 'createdAt') from (
    select jsonb_build_object('id', id, 'name', name, 'email', email, 'isAdmin', is_admin, 'createdAt', created_at, 'pending', false) as x from public.profiles
    union all
    select jsonb_build_object('id', email, 'name', name, 'email', email, 'isAdmin', is_admin, 'createdAt', created_at, 'pending', true) from public.invites) q), '[]'::jsonb);
end $$;

create or replace function public.invite_member(p_name text, p_email text, p_admin boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(p_email));
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  if length(trim(coalesce(p_name, ''))) = 0 or e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Name and a valid email are required'; end if;
  if exists (select 1 from public.profiles where email = e) then raise exception 'That email already has an account'; end if;
  insert into public.invites (email, name, is_admin) values (e, left(trim(p_name), 80), coalesce(p_admin, false))
    on conflict (email) do update set name = excluded.name, is_admin = excluded.is_admin;
end $$;

create or replace function public.revoke_invite(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  delete from public.invites where email = lower(trim(p_email));
end $$;

create or replace function public.admin_set_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'Password must be at least 8 characters'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_user;
  if not found then raise exception 'No such user' using errcode = 'P0002'; end if;
end $$;

-- ---------- privileges ----------
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on public.songs, public.services, public.service_versions, public.service_templates, public.themes to authenticated;
grant select on public.church, public.profiles, public.invites, public.activity to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.join_status(text) to anon, authenticated;
grant execute on function public.is_member(), public.is_admin(), public.update_church(text, text), public.delete_theme(bigint),
  public.create_service(text, text, text, jsonb), public.save_service(bigint, int, text, text, text, jsonb),
  public.restore_service_version(bigint, bigint), public.list_versions(bigint), public.list_team(),
  public.invite_member(text, text, boolean), public.revoke_invite(text), public.admin_set_password(uuid, text) to authenticated;
