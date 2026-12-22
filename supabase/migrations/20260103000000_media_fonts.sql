-- Phase 3: media library and imported Google fonts, stored in Supabase Storage.
-- Files are named by an unguessable id and the buckets are public, so output screens (which have no login) can load them.

create table if not exists public.media (
  id bigint generated always as identity primary key,
  name text not null,
  type text not null check (type in ('image', 'video', 'audio')),
  file text not null unique check (file ~ '^[a-f0-9]{64}\.(jpg|png|gif|webp|mp4|webm|mov|mp3|m4a|ogg|wav|flac)$'),
  size bigint not null default 0,
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now()
);

create table if not exists public.fonts (
  id bigint generated always as identity primary key,
  family text not null unique,
  css text not null,
  files jsonb not null default '[]',
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now()
);
create unique index if not exists fonts_family_ci on public.fonts (lower(family));

alter table public.media enable row level security;
alter table public.fonts enable row level security;
drop policy if exists team_all on public.media;
create policy team_all on public.media for all to authenticated using (public.is_member()) with check (public.is_member());
drop policy if exists team_all on public.fonts;
create policy team_all on public.fonts for all to authenticated using (public.is_member()) with check (public.is_member());
grant select, insert, update, delete on public.media, public.fonts to authenticated;

create or replace function public.limit_fonts() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select count(*) from public.fonts) >= 40 then raise exception 'Font limit reached. Remove one first.'; end if;
  return new;
end $$;
drop trigger if exists limit_fonts on public.fonts;
create trigger limit_fonts before insert on public.fonts for each row execute function public.limit_fonts();

drop trigger if exists log_media on public.media;
create or replace function public.log_media_font() returns trigger
language plpgsql security definer set search_path = public as $$
declare nm text; act text;
begin
  nm := case when tg_op = 'DELETE' then coalesce(to_jsonb(old) ->> 'name', to_jsonb(old) ->> 'family') else coalesce(to_jsonb(new) ->> 'name', to_jsonb(new) ->> 'family') end;
  act := case tg_table_name when 'media' then 'media.' else 'font.' end || case tg_op when 'INSERT' then (case tg_table_name when 'media' then 'upload' else 'import' end) when 'UPDATE' then 'update' else 'delete' end;
  insert into public.activity (user_id, action, item) values (auth.uid(), act, left(coalesce(nm, ''), 200));
  return null;
end $$;
create trigger log_media after insert or delete on public.media for each row execute function public.log_media_font();
drop trigger if exists log_fonts on public.fonts;
create trigger log_fonts after insert or delete on public.fonts for each row execute function public.log_media_font();

-- The stylesheet for imported fonts. Output screens have no login, so anyone may read it (it holds only font file addresses).
create or replace function public.fonts_css() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(string_agg(css, E'\n' order by id), '') from public.fonts;
$$;

-- ---------- storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('media', 'media', true, 1073741824, array['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/flac']),
  ('fonts', 'fonts', true, 2097152, array['font/woff2'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "team uploads" on storage.objects;
create policy "team uploads" on storage.objects for insert to authenticated with check (bucket_id in ('media', 'fonts') and public.is_member());
drop policy if exists "team updates" on storage.objects;
create policy "team updates" on storage.objects for update to authenticated using (bucket_id in ('media', 'fonts') and public.is_member());
drop policy if exists "team deletes" on storage.objects;
create policy "team deletes" on storage.objects for delete to authenticated using (bucket_id in ('media', 'fonts') and public.is_member());

revoke execute on function public.fonts_css() from public, anon, authenticated;
grant execute on function public.fonts_css() to anon, authenticated;
