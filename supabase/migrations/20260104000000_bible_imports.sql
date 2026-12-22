-- Phase 4: Bible translations the team imports themselves. The bundled World English Bible ships with the site (no database rows).

create table if not exists public.bible_imports (
  id bigint generated always as identity primary key,
  abbr text not null,
  name text not null,
  license text not null,
  verses int not null,
  data jsonb not null,           -- [[book 1..66, chapter, verse, text], ...]
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now()
);
create unique index if not exists bible_imports_abbr_ci on public.bible_imports (lower(abbr));

alter table public.bible_imports enable row level security;
drop policy if exists team_all on public.bible_imports;
create policy team_all on public.bible_imports for all to authenticated using (public.is_member()) with check (public.is_member());
grant select, insert, delete on public.bible_imports to authenticated;

create or replace function public.log_bible_import() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.activity (user_id, action, item) values (auth.uid(), case tg_op when 'INSERT' then 'bible.import' else 'bible.delete' end, left(coalesce(case when tg_op = 'DELETE' then old.abbr else new.abbr end, ''), 200));
  return null;
end $$;
drop trigger if exists log_bible_imports on public.bible_imports;
create trigger log_bible_imports after insert or delete on public.bible_imports for each row execute function public.log_bible_import();
