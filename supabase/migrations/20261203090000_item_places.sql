-- Several places per save (v1/16).
--
-- A post often recommends more than one place ("5 cafes in North Park"), or an
-- activity with its own venue and time ("night market, Sat 5-10 pm, Balboa
-- Park"). item_places holds one row per place or activity in a save. It is now
-- where locations live: the AI fills it, the locate step and confirm/change
-- write to it, the map, the planner and the daily places job read it.
--
-- saved_items keeps place_name, google_place_id, latitude, longitude,
-- place_fetched_at, place_lookup_at and location_confirmed as a copy of the
-- FIRST place (lowest position), kept in sync by a trigger, so search, save
-- cards, metrics and the eval keep working unchanged. place_names holds every
-- place's name (and activity) so search finds a save by any of its places.
--
-- Google policy (team decision 2026-11-17) applies per place: google_place_id
-- kept; latitude/longitude at most 30 days (place_fetched_at); Google's names,
-- addresses and hours never stored. `name` is the AI's or the member's text.

create table public.item_places (
  id uuid primary key default gen_random_uuid(),
  saved_item_id uuid not null references public.saved_items (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  position integer not null default 0,
  name text not null check (char_length(name) between 1 and 200),       -- place or venue, as the post/member names it
  activity text check (char_length(activity) <= 200),                    -- name of the activity or event, if any
  when_text text check (char_length(when_text) <= 200),                   -- date/time as written ("Sat Dec 6, 5-10 pm")
  location_hint text check (char_length(location_hint) <= 200),           -- neighborhood, city or address from the post
  added_by text not null default 'ai' check (added_by in ('ai', 'member')),
  google_place_id text,
  latitude double precision,
  longitude double precision,
  place_fetched_at timestamptz,   -- when lat/lng came from Google (30-day limit)
  place_lookup_at timestamptz,    -- when a lookup last ran (null = never tried)
  location_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index item_places_item_idx on public.item_places (saved_item_id, position);
create index item_places_user_idx on public.item_places (user_id);

create trigger item_places_set_updated_at
  before update on public.item_places
  for each row execute function public.set_updated_at();

-- The owner always comes from the save (never from the caller).
create function public.item_places_set_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select s.user_id into new.user_id from public.saved_items s where s.id = new.saved_item_id;
  if new.user_id is null then
    raise exception 'saved item % not found', new.saved_item_id;
  end if;
  return new;
end;
$$;
revoke execute on function public.item_places_set_owner() from public, anon, authenticated;

create trigger item_places_owner
  before insert or update of saved_item_id on public.item_places
  for each row execute function public.item_places_set_owner();

-- ---------------------------------------------------------------------------
-- saved_items keeps a copy of the first place, plus every place's name for search.
-- ---------------------------------------------------------------------------
alter table public.saved_items add column if not exists place_names text;

create function public.sync_item_first_place(item uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.item_places;
  names text;
begin
  select * into p from public.item_places where saved_item_id = item order by position, created_at limit 1;
  select string_agg(concat_ws(' ', ip.name, ip.activity), ' · ' order by ip.position, ip.created_at)
    into names from public.item_places ip where ip.saved_item_id = item;
  if p.id is null then
    update public.saved_items
    set place_name = null, place_names = null, google_place_id = null, latitude = null, longitude = null,
        place_fetched_at = null, location_confirmed = false
    where id = item;
  else
    update public.saved_items
    set place_name = p.name, place_names = names, google_place_id = p.google_place_id,
        latitude = p.latitude, longitude = p.longitude, place_fetched_at = p.place_fetched_at,
        place_lookup_at = p.place_lookup_at, location_confirmed = p.location_confirmed
    where id = item;
  end if;
end;
$$;
revoke execute on function public.sync_item_first_place(uuid) from public, anon, authenticated;

create function public.item_places_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.sync_item_first_place(old.saved_item_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.saved_item_id <> old.saved_item_id) then
    perform public.sync_item_first_place(new.saved_item_id);
  end if;
  return null;
end;
$$;
revoke execute on function public.item_places_sync() from public, anon, authenticated;

create trigger item_places_sync
  after insert or update or delete on public.item_places
  for each row execute function public.item_places_sync();

-- ---------------------------------------------------------------------------
-- Existing saves: their one place becomes the first item_places row.
-- ---------------------------------------------------------------------------
insert into public.item_places (
  saved_item_id, user_id, position, name, location_hint, added_by,
  google_place_id, latitude, longitude, place_fetched_at, place_lookup_at, location_confirmed
)
select
  s.id, s.user_id, 0, left(coalesce(nullif(trim(s.place_name), ''), 'Saved place'), 200), left(s.location_hint, 200),
  case when coalesce(s.location_confirmed, false) then 'member' else 'ai' end,
  s.google_place_id, s.latitude, s.longitude, s.place_fetched_at, s.place_lookup_at, coalesce(s.location_confirmed, false)
from public.saved_items s
where nullif(trim(s.place_name), '') is not null or s.google_place_id is not null;

-- ---------------------------------------------------------------------------
-- RLS: owner only. Rows are added by the server (the AI, or a place the member
-- picked from Google, checked by the server). A member may edit the text
-- (name, activity, time) and delete a row. Location fields: server only.
-- ---------------------------------------------------------------------------
alter table public.item_places enable row level security;

create policy "item_places: select own" on public.item_places
  for select to authenticated using (user_id = (select auth.uid()));
create policy "item_places: update own" on public.item_places
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "item_places: delete own" on public.item_places
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.item_places from anon;
revoke insert, update on public.item_places from authenticated;
grant update (name, activity, when_text) on public.item_places to authenticated;

-- place_name/place_names are copies of item_places now (a direct edit would be overwritten).
revoke update (place_name) on public.saved_items from authenticated;

-- ---------------------------------------------------------------------------
-- Daily job: clear coordinates older than 30 days on every place.
-- ---------------------------------------------------------------------------
create or replace function public.clear_expired_place_coordinates()
returns integer
language sql
security definer
set search_path = ''
as $$
  with cleared as (
    update public.item_places
    set latitude = null, longitude = null, place_fetched_at = null
    where place_fetched_at < now() - interval '30 days'
    returning 1
  ),
  legacy as (
    -- saves whose copy is stale but have no item_places row (should not happen)
    update public.saved_items s
    set latitude = null, longitude = null, place_fetched_at = null
    where s.place_fetched_at < now() - interval '30 days'
      and not exists (select 1 from public.item_places ip where ip.saved_item_id = s.id)
    returning 1
  )
  select ((select count(*) from cleared) + (select count(*) from legacy))::integer;
$$;
revoke execute on function public.clear_expired_place_coordinates() from public, anon, authenticated;
grant execute on function public.clear_expired_place_coordinates() to service_role;

-- ---------------------------------------------------------------------------
-- Search covers every place's name; the view gains place_count and a
-- needs_location that looks at every place.
-- ---------------------------------------------------------------------------
drop view if exists public.saved_items_view cascade;  -- also drops search_saved_items
drop index if exists public.saved_items_search_idx;
alter table public.saved_items drop column search_tsv;
alter table public.saved_items add column search_tsv tsvector generated always as (
  setweight(to_tsvector('simple'::regconfig, coalesce(title, '')), 'A') ||
  setweight(to_tsvector('simple'::regconfig, coalesce(place_name, '')), 'A') ||
  setweight(to_tsvector('simple'::regconfig, coalesce(place_names, '')), 'A') ||
  setweight(to_tsvector('simple'::regconfig, coalesce(topic, '')), 'A') ||
  setweight(to_tsvector('simple'::regconfig, coalesce(summary, '')), 'B') ||
  setweight(to_tsvector('simple'::regconfig, coalesce(user_note, '')), 'B') ||
  setweight(to_tsvector('simple'::regconfig, public.keywords_to_text(search_keywords)), 'B') ||
  setweight(to_tsvector('simple'::regconfig, coalesce(caption, '')), 'C')
) stored;
create index saved_items_search_idx on public.saved_items using gin (search_tsv);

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
  (
    s.category = 'place' and (
      not exists (select 1 from public.item_places ip where ip.saved_item_id = s.id)
      or exists (select 1 from public.item_places ip where ip.saved_item_id = s.id and (ip.latitude is null or ip.longitude is null))
    )
  ) as needs_location,
  (select count(*)::integer from public.item_places ip where ip.saved_item_id = s.id) as place_count
from public.saved_items s;

revoke all on public.saved_items_view from anon;
grant select on public.saved_items_view to authenticated;

create or replace function public.search_saved_items(q text)
returns setof public.saved_items_view
language sql
stable
set search_path = ''
as $$
  select v.*
  from public.saved_items_view v
  where v.search_tsv @@ public.prefix_tsquery(q)
  order by pg_catalog.ts_rank(v.search_tsv, public.prefix_tsquery(q)) desc, v.saved_at desc
  limit 50;
$$;

revoke execute on function public.search_saved_items(text) from public, anon;
grant execute on function public.search_saved_items(text) to authenticated;
