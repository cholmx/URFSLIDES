-- The time a service starts (HH:MM), so a countdown knows what to count down to.
alter table public.services add column if not exists time text not null default '';
