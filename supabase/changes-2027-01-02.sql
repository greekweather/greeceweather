-- Run once in the Supabase SQL editor (safe to re-run).

-- 1. Devices that may open /admin. Only the server (service role) reads or writes this table:
--    row security is on and there is deliberately no policy.
create table if not exists public.admin_devices (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(label) between 1 and 60),
  token_hash text unique,
  pair_hash text unique,
  pair_expires_at timestamptz,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);

alter table public.admin_devices enable row level security;
revoke all on public.admin_devices from anon, authenticated;

-- 2. Notification subscriptions with no sign of life for 12 months are deleted (as the privacy
--    policy says). A phone checks in when the site is opened, which updates the row.
alter table public.push_subscriptions
  add column if not exists last_seen_at timestamptz not null default now();

create or replace function public.touch_push_subscription()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.last_seen_at := now();
  return new;
end;
$$;

drop trigger if exists touch_push_subscription on public.push_subscriptions;
create trigger touch_push_subscription
before update on public.push_subscriptions
for each row execute function public.touch_push_subscription();

create extension if not exists pg_cron;

select cron.schedule(
  'greeceweather-push-retention',
  '30 2 * * *',
  $job$delete from public.push_subscriptions where last_seen_at < now() - interval '12 months'$job$
);
