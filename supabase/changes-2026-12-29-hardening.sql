-- Run once in the Supabase SQL editor (safe to re-run). Deploy the code first, then run this.

-- 1. The second factor is now required by the database itself, not only by the site.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid())
    and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

create or replace function public.is_admin_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_admin_member() to anon, authenticated;

-- 2. Old addresses of drafts are no longer readable by visitors.
drop policy if exists "slug_redirects_are_public" on public.post_slug_redirects;
create policy "slug_redirects_are_public" on public.post_slug_redirects
for select to anon, authenticated
using (
  public.is_admin()
  or exists (
    select 1 from public.posts p
    where p.id = post_id and p.published and p.published_at <= now()
  )
);

-- 3. Row security for tags and the banner: everyone reads, only the admin writes.

alter table public.tags enable row level security;

drop policy if exists "tags_are_public" on public.tags;
create policy "tags_are_public" on public.tags
for select to anon, authenticated
using (true);

drop policy if exists "admins_manage_tags" on public.tags;
create policy "admins_manage_tags" on public.tags
for all to authenticated
using (public.is_admin())
with check (public.is_admin());

alter table public.post_tags enable row level security;

drop policy if exists "post_tags_are_public" on public.post_tags;
create policy "post_tags_are_public" on public.post_tags
for select to anon, authenticated
using (true);

drop policy if exists "admins_manage_post_tags" on public.post_tags;
create policy "admins_manage_post_tags" on public.post_tags
for all to authenticated
using (public.is_admin())
with check (public.is_admin());

alter table public.weather_banner enable row level security;

drop policy if exists "weather_banner_are_public" on public.weather_banner;
create policy "weather_banner_are_public" on public.weather_banner
for select to anon, authenticated
using (true);

drop policy if exists "admins_manage_weather_banner" on public.weather_banner;
create policy "admins_manage_weather_banner" on public.weather_banner
for all to authenticated
using (public.is_admin())
with check (public.is_admin());

-- 4. The image bucket accepts only images, up to 5 MB.
update storage.buckets
set file_size_limit = 5242880,
  allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png', 'image/gif', 'image/avif']
where id = 'post-images';
