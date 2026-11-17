-- Metrics (/admin/metrics, docs/metrics.md).

-- When a save first became ready (set by processItem). Speed = ready_at - saved_at.
-- Rows that were ready before this migration keep ready_at null and are left out of speed.
alter table public.saved_items add column if not exists ready_at timestamptz;

-- Bug reports stay "open" until an admin marks them resolved.
alter table public.bug_reports add column if not exists resolved_at timestamptz;

-- saved_items_view selects s.*; recreate it so it includes ready_at.
drop view if exists public.saved_items_view cascade;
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

-- search_saved_items returns saved_items_view rows; the cascade above dropped it.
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
