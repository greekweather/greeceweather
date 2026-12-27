-- The latest automatic severe weather map (one row, replaced every 6 hours).
create table if not exists public.severe_outlook (
	id smallint primary key check (id = 1),
	data jsonb not null,
	updated_at timestamptz not null default now()
);

alter table public.severe_outlook enable row level security;

grant select on public.severe_outlook to anon, authenticated;
grant all on public.severe_outlook to service_role;

drop policy if exists "severe_outlook_is_public" on public.severe_outlook;
create policy "severe_outlook_is_public" on public.severe_outlook
for select to anon, authenticated
using (true);

-- One map per day, kept for the archive.
create table if not exists public.severe_outlook_archive (
	day date primary key,
	data jsonb not null
);

alter table public.severe_outlook_archive enable row level security;

grant select on public.severe_outlook_archive to anon, authenticated;
grant all on public.severe_outlook_archive to service_role;

drop policy if exists "severe_outlook_archive_is_public" on public.severe_outlook_archive;
create policy "severe_outlook_archive_is_public" on public.severe_outlook_archive
for select to anon, authenticated
using (true);
