-- Release review fixes (v1/09). RLS already limits members to their own rows;
-- these column privileges stop a member from forging the success numbers or
-- bypassing server-side checks through the public API.

-- saved_items: every save is inserted by the server (/api/capture, service role).
revoke insert on public.saved_items from authenticated;

-- Location fields come from Google through /api/items/[id]/confirm-location
-- (server, service role), which also sets place_fetched_at for the 30-day limit.
revoke update (google_place_id, latitude, longitude, location_confirmed) on public.saved_items from authenticated;

-- item_opens: a member may record an open of their own save, but not choose its
-- time (weekend retrieval) or change it afterwards.
revoke insert, update on public.item_opens from authenticated;
grant insert (saved_item_id) on public.item_opens to authenticated;

-- bug_reports: a member writes the page and message; resolving is for admins.
revoke insert, update on public.bug_reports from authenticated;
grant insert (page, message) on public.bug_reports to authenticated;
alter table public.bug_reports
  add constraint bug_reports_message_length check (char_length(message) <= 4000) not valid;
