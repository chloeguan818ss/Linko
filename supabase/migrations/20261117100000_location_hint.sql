-- City or neighborhood the AI found in the post (e.g. "Sawtelle, LA").
-- Written by the classify step, read by the place lookup step (prompt 6).
alter table public.saved_items add column if not exists location_hint text;

-- Signed-in users may correct it like the other place fields.
grant update (location_hint) on public.saved_items to authenticated;

-- saved_items_view selects s.*; drop and recreate it so it includes the new column.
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
  end as effective_error
from public.saved_items s;

revoke all on public.saved_items_view from anon;
grant select on public.saved_items_view to authenticated;
