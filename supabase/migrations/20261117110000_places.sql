-- Place lookup (Google Places API New).
--
-- Google's Places policies: the place ID may be stored indefinitely; latitude
-- and longitude may be cached for at most 30 consecutive days; other Places
-- content (names, addresses, price level, hours) is not stored. So Linko keeps
-- google_place_id, keeps latitude/longitude with place_fetched_at and clears
-- them after 30 days (refreshed before that by /api/cron/places), and fetches
-- address, price level and opening hours live. The address and price_level
-- columns stay for addresses or prices a member types in themselves.

alter table public.saved_items
  add column if not exists place_fetched_at timestamptz,   -- when lat/lng came from Google
  add column if not exists place_lookup_at timestamptz;    -- when a lookup last ran (null = never tried)

-- ---------------------------------------------------------------------------
-- Daily cap on Places calls, shared by every server instance.
-- ---------------------------------------------------------------------------
create table if not exists public.places_api_usage (
  day date primary key,
  calls integer not null default 0
);
alter table public.places_api_usage enable row level security;
revoke all on public.places_api_usage from anon, authenticated;
-- No policies: only the service role (server) reads or writes it.

-- Takes one call from today's budget (America/Los_Angeles day). Returns false,
-- without counting, once `daily_limit` calls have been used today.
create or replace function public.use_places_call(daily_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  used integer;
begin
  insert into public.places_api_usage as u (day, calls)
  values ((now() at time zone 'America/Los_Angeles')::date, 1)
  on conflict (day) do update set calls = u.calls + 1 where u.calls < daily_limit
  returning u.calls into used;
  return used is not null;
end;
$$;
revoke execute on function public.use_places_call(integer) from public, anon, authenticated;
grant execute on function public.use_places_call(integer) to service_role;

-- Deletes Google coordinates older than 30 days. Returns how many rows changed.
create or replace function public.clear_expired_place_coordinates()
returns integer
language sql
security definer
set search_path = ''
as $$
  with cleared as (
    update public.saved_items
    set latitude = null, longitude = null, place_fetched_at = null
    where place_fetched_at < now() - interval '30 days'
    returning 1
  )
  select count(*)::integer from cleared;
$$;
revoke execute on function public.clear_expired_place_coordinates() from public, anon, authenticated;
grant execute on function public.clear_expired_place_coordinates() to service_role;

-- ---------------------------------------------------------------------------
-- View: add needs_location (a place save with no usable coordinates).
-- ---------------------------------------------------------------------------
drop view if exists public.saved_items_view;
create view public.saved_items_view
with (security_invoker = true) as
select
  s.*,
  case
    when s.capture_status = 'processing' and s.updated_at < now() - interval '2 minutes' then 'needs_input'
    else s.capture_status
  end as effective_status,
  case
    when s.capture_status = 'processing' and s.updated_at < now() - interval '2 minutes'
      then coalesce(s.capture_error, 'timed out while reading the post')
    else s.capture_error
  end as effective_error,
  (s.category = 'place' and (s.latitude is null or s.longitude is null)) as needs_location
from public.saved_items s;

revoke all on public.saved_items_view from anon;
grant select on public.saved_items_view to authenticated;
