-- Scheduled severe weather maps are saved early and become visible at their release time.
-- The table holds only generated maps, so it is safe to create it again.
drop table if exists public.severe_outlook;

create table public.severe_outlook (
	release_at timestamptz primary key,
	data jsonb not null
);

alter table public.severe_outlook enable row level security;

grant select on public.severe_outlook to anon, authenticated;
grant all on public.severe_outlook to service_role;

create policy "severe_outlook_is_public" on public.severe_outlook
for select to anon, authenticated
using (release_at <= now());

alter table public.severe_outlook_archive
add column if not exists release_at timestamptz not null default now();

drop policy if exists "severe_outlook_archive_is_public" on public.severe_outlook_archive;
create policy "severe_outlook_archive_is_public" on public.severe_outlook_archive
for select to anon, authenticated
using (release_at <= now());
