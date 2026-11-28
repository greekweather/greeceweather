-- Run once in the Supabase SQL editor (safe to re-run). Run it BEFORE deploying the new code.
-- When an article's slug changes, the old address keeps working: it sends the visitor to the
-- new one. That also covers notifications already delivered, shared links and search results.
create table if not exists public.post_slug_redirects (
  old_slug text primary key check (old_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists post_slug_redirects_post_id_idx on public.post_slug_redirects (post_id);

alter table public.post_slug_redirects enable row level security;

drop policy if exists "slug_redirects_are_public" on public.post_slug_redirects;
create policy "slug_redirects_are_public" on public.post_slug_redirects
for select to anon, authenticated
using (true);

drop policy if exists "admins_can_insert_slug_redirects" on public.post_slug_redirects;
create policy "admins_can_insert_slug_redirects" on public.post_slug_redirects
for insert to authenticated
with check (public.is_admin());

drop policy if exists "admins_can_update_slug_redirects" on public.post_slug_redirects;
create policy "admins_can_update_slug_redirects" on public.post_slug_redirects
for update to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "admins_can_delete_slug_redirects" on public.post_slug_redirects;
create policy "admins_can_delete_slug_redirects" on public.post_slug_redirects
for delete to authenticated
using (public.is_admin());
