-- Phase 2: output screens (projector, stream overlay, stage monitor) and the private keys for live sync.

alter table public.church add column if not exists live_key text not null default encode(extensions.gen_random_bytes(18), 'hex');
update public.church set remote_token = encode(extensions.gen_random_bytes(18), 'hex') where id = 1 and remote_token = '';

create table if not exists public.outputs (
  id bigint generated always as identity primary key,
  name text not null,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  config jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.outputs enable row level security;
drop policy if exists team_all on public.outputs;
create policy team_all on public.outputs for all to authenticated using (public.is_member()) with check (public.is_member());
grant select, insert, update, delete on public.outputs to authenticated;

create or replace function public.limit_outputs() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select count(*) from public.outputs) >= 12 then raise exception 'Output limit reached.'; end if;
  return new;
end $$;
drop trigger if exists limit_outputs on public.outputs;
create trigger limit_outputs before insert on public.outputs for each row execute function public.limit_outputs();

insert into public.outputs (name, config) select 'Main screen', '{"kind":"main"}' where not exists (select 1 from public.outputs);

-- The projector pages have no login. They identify themselves with their secret token only.
create or replace function public.output_config(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o public.outputs; src public.outputs;
begin
  select * into o from public.outputs where token = p_token;
  if not found then return null; end if;
  if (o.config ->> 'mirrorOf') ~ '^\d+$' and (o.config ->> 'mirrorOf')::bigint > 0 then
    select * into src from public.outputs where id = (o.config ->> 'mirrorOf')::bigint;
    if found then
      return jsonb_build_object('name', o.name, 'config', src.config || jsonb_build_object('mirrorOf', o.config -> 'mirrorOf') || case when o.config ? 'audio' then jsonb_build_object('audio', o.config -> 'audio') else '{}'::jsonb end);
    end if;
  end if;
  return jsonb_build_object('name', o.name, 'config', o.config);
end $$;

-- Which outputs follow this one (a backup screen copies another's layout), so they can be told to reload.
create or replace function public.output_tokens_following(p_id bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(token), '[]'::jsonb) from public.outputs where public.is_member() and (config ->> 'mirrorOf') = p_id::text;
$$;

create or replace function public.regenerate_output_token(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare old text; fresh text := encode(extensions.gen_random_bytes(18), 'hex');
begin
  if not public.is_member() then raise exception 'Sign in first'; end if;
  select token into old from public.outputs where id = p_id for update;
  if not found then raise exception 'No such output' using errcode = 'P0002'; end if;
  update public.outputs set token = fresh where id = p_id;
  return jsonb_build_object('old', old, 'token', fresh);
end $$;

-- Keys that keep live sync private to the team (public channels are only reachable by name).
create or replace function public.get_live_key() returns text
language sql stable security definer set search_path = public as $$
  select live_key from public.church where id = 1 and public.is_member();
$$;

create or replace function public.get_remote_token() returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not public.is_member() then raise exception 'Sign in first'; end if;
  select remote_token into t from public.church where id = 1;
  if t = '' then t := encode(extensions.gen_random_bytes(18), 'hex'); update public.church set remote_token = t where id = 1; end if;
  return t;
end $$;

create or replace function public.regenerate_remote_token() returns jsonb
language plpgsql security definer set search_path = public as $$
declare old text; fresh text := encode(extensions.gen_random_bytes(18), 'hex');
begin
  if not public.is_member() then raise exception 'Sign in first'; end if;
  select remote_token into old from public.church where id = 1;
  update public.church set remote_token = fresh where id = 1;
  return jsonb_build_object('old', old, 'token', fresh);
end $$;

-- Activity log for outputs
create or replace function public.log_output() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.activity (user_id, action, item) values (auth.uid(), 'output.' || case tg_op when 'INSERT' then 'create' when 'UPDATE' then 'update' else 'delete' end, left(coalesce(case when tg_op = 'DELETE' then old.name else new.name end, ''), 200));
  return null;
end $$;
drop trigger if exists log_outputs on public.outputs;
create trigger log_outputs after insert or update or delete on public.outputs for each row execute function public.log_output();

revoke execute on function public.output_config(text), public.output_tokens_following(bigint), public.regenerate_output_token(bigint),
  public.get_live_key(), public.get_remote_token(), public.regenerate_remote_token() from public, anon, authenticated;
grant execute on function public.output_config(text) to anon, authenticated;
grant execute on function public.output_tokens_following(bigint), public.regenerate_output_token(bigint), public.get_live_key(),
  public.get_remote_token(), public.regenerate_remote_token() to authenticated;
