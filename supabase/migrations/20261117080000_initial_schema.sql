-- Linko v1 initial schema: profiles, saved_items, item_opens, bug_reports.
--
-- Draft tables created by hand in the hosted project are replaced by this
-- migration. The DROP statements below delete those drafts AND THEIR DATA.
-- Back up first (see supabase/README.md). On an empty database they do nothing.

drop trigger if exists on_auth_user_created on auth.users;
drop table if exists public.bug_reports cascade;
drop table if exists public.item_opens cascade;
drop table if exists public.saved_items cascade;
drop table if exists public.profiles cascade;
drop function if exists public.handle_new_user() cascade;
drop function if exists public.set_updated_at() cascade;
drop function if exists public.keywords_to_text(text[]) cascade;

-- ---------------------------------------------------------------------------
-- profiles: one row per person; id equals auth.users.id
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  capture_code_hash text unique,
  capture_code_created_at timestamptz,
  timezone text default 'America/Los_Angeles',
  created_at timestamptz default now()
);

comment on column public.profiles.capture_code_hash is
  'sha256(CAPTURE_CODE_PEPPER + code), hex. Written only by the server (service role).';

-- Immutable wrapper so search_keywords can feed a generated column
-- (array_to_string itself is only marked stable).
create function public.keywords_to_text(text[])
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$ select coalesce(pg_catalog.array_to_string($1, ' '), '') $$;

-- ---------------------------------------------------------------------------
-- saved_items: one row per share
-- ---------------------------------------------------------------------------
create table public.saved_items (
  -- Capture
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  saved_at timestamptz default now(),
  source_app text check (source_app in ('instagram', 'tiktok', 'xiaohongshu', 'other')),
  source_url text not null,
  resolved_url text,
  post_id text,
  title text,
  caption text,
  image_url text,
  author_name text,
  author_handle text,
  user_note text,
  capture_status text not null default 'processing'
    check (capture_status in ('processing', 'ready', 'needs_input', 'failed')),
  capture_error text,

  -- Understanding
  category text check (category in ('place', 'learn', 'other')),
  subcategory text,
  topic text,
  summary text,
  search_keywords text[] default '{}',
  ai_confidence real,
  category_confirmed boolean default false,
  ai_category text, -- the AI's original answer; never changed by the user (accuracy metric)

  -- Place
  place_name text,
  google_place_id text,
  address text,
  latitude double precision,
  longitude double precision,
  price_level smallint,
  location_confirmed boolean default false,
  needs_others boolean,
  event_starts_at timestamptz,

  -- Action
  plan_status text default 'saved' check (plan_status in ('saved', 'scheduled', 'done', 'dismissed')),
  last_opened_at timestamptz,
  scheduled_at timestamptz,
  completed_at timestamptz,
  dismiss_reason text,
  updated_at timestamptz default now(),

  -- Search: one generated column covering the searchable text fields.
  -- 'simple' config: no stemming, works for captions in any language.
  search_tsv tsvector generated always as (
    setweight(to_tsvector('simple'::regconfig, coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(place_name, '')), 'A') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(topic, '')), 'A') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(summary, '')), 'B') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(user_note, '')), 'B') ||
    setweight(to_tsvector('simple'::regconfig, public.keywords_to_text(search_keywords)), 'B') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(caption, '')), 'C')
  ) stored
);

-- Sharing the same post twice does not create a duplicate.
create unique index saved_items_user_source_post_uidx
  on public.saved_items (user_id, source_app, post_id)
  where post_id is not null;

create index saved_items_search_idx on public.saved_items using gin (search_tsv);
-- Recent Saves list and the capture rate limit (rows per user in the last hour).
create index saved_items_user_saved_at_idx on public.saved_items (user_id, saved_at desc);

-- ---------------------------------------------------------------------------
-- item_opens: one row each time an item is opened (weekend retrieval metric)
-- ---------------------------------------------------------------------------
create table public.item_opens (
  id uuid primary key default gen_random_uuid(),
  saved_item_id uuid not null references public.saved_items (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  opened_at timestamptz default now()
);

create index item_opens_user_opened_at_idx on public.item_opens (user_id, opened_at desc);
create index item_opens_saved_item_idx on public.item_opens (saved_item_id);

-- ---------------------------------------------------------------------------
-- bug_reports
-- ---------------------------------------------------------------------------
create table public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz default now(),
  page text,
  message text not null
);

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger saved_items_set_updated_at
  before update on public.saved_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- New auth user -> profiles row (display_name from the Google name)
-- ---------------------------------------------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      split_part(new.email, '@', 1)
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security: every table. Signed-in users see and change only their
-- own rows. No policies for anon. The service role bypasses RLS (server only).
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.saved_items enable row level security;
alter table public.item_opens enable row level security;
alter table public.bug_reports enable row level security;

-- profiles
create policy "profiles: select own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles: insert own" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "profiles: delete own" on public.profiles
  for delete to authenticated using (id = (select auth.uid()));

-- saved_items
create policy "saved_items: select own" on public.saved_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy "saved_items: insert own" on public.saved_items
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "saved_items: update own" on public.saved_items
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "saved_items: delete own" on public.saved_items
  for delete to authenticated using (user_id = (select auth.uid()));

-- item_opens (insert also requires that the opened item is the user's own)
create policy "item_opens: select own" on public.item_opens
  for select to authenticated using (user_id = (select auth.uid()));
create policy "item_opens: insert own" on public.item_opens
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.saved_items s
      where s.id = saved_item_id and s.user_id = (select auth.uid())
    )
  );
create policy "item_opens: update own" on public.item_opens
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "item_opens: delete own" on public.item_opens
  for delete to authenticated using (user_id = (select auth.uid()));

-- bug_reports
create policy "bug_reports: select own" on public.bug_reports
  for select to authenticated using (user_id = (select auth.uid()));
create policy "bug_reports: insert own" on public.bug_reports
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "bug_reports: update own" on public.bug_reports
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "bug_reports: delete own" on public.bug_reports
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Column privileges. RLS limits rows; these limit columns a signed-in user may
-- write directly. The capture code hash is written only by the server, and
-- ai_category (the AI's original answer) is never changed by the user.
-- ---------------------------------------------------------------------------
revoke all on public.profiles, public.saved_items, public.item_opens, public.bug_reports from anon;

revoke insert, update on public.profiles from authenticated;
grant insert (id, display_name, timezone) on public.profiles to authenticated;
grant update (display_name, timezone) on public.profiles to authenticated;

revoke update on public.saved_items from authenticated;
grant update (
  title, caption, user_note,
  category, subcategory, topic, summary, search_keywords, category_confirmed,
  place_name, google_place_id, address, latitude, longitude, price_level,
  location_confirmed, needs_others, event_starts_at,
  plan_status, last_opened_at, scheduled_at, completed_at, dismiss_reason
) on public.saved_items to authenticated;
