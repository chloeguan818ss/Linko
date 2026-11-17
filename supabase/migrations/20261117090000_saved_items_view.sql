-- Items stuck in 'processing' for more than 2 minutes show as needs_input.
-- The clock is updated_at, so a reprocess (which touches the row) restarts it.
-- security_invoker: the view runs with the caller's rights, so RLS still applies.
create or replace view public.saved_items_view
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
