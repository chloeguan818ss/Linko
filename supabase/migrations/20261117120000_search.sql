-- Search for Recent Saves: full-text plus prefix match, so "cream pu" finds
-- "cream puffs". Each word becomes word:* and all words must match.
-- Uses the same 'simple' configuration as saved_items.search_tsv (title,
-- place_name, topic, summary, user_note, search_keywords, caption).

create or replace function public.prefix_tsquery(q text)
returns tsquery
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case when count(*) = 0 then null
              else pg_catalog.to_tsquery('simple', string_agg(pg_catalog.quote_literal(t) || ':*', ' & ')) end
  from (
    select t
    from pg_catalog.regexp_split_to_table(pg_catalog.lower(coalesce(q, '')), '[^[:alnum:]]+') as t
    where t <> ''
    limit 10
  ) words;
$$;

-- security invoker (the default): runs as the signed-in member, so RLS on
-- saved_items (through the security_invoker view) returns only their rows.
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
