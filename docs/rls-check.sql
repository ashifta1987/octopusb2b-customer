-- READ-ONLY check. Run in the Supabase SQL editor (it changes nothing).
-- For every table or view the customer app reads directly without a list
-- function: is RLS on, which policies exist, and is it scoped to the
-- organisation (or the user)?
--
-- Tables: relrowsecurity must be true and policies > 0.
-- Views:  RLS does not apply to a view itself. A view is safe only if it is
--         security_invoker (so the base tables' RLS applies) OR its definition
--         filters by auth.uid() / my_org_ids(). Both are shown below.

with targets(name) as (
  values
    ('store_orders'), ('store_order_items'), ('dropship_listings'), ('wh_asns'),
    ('wh_client_skus'), ('tk_client_projects'), ('tk_stages'), ('tk_client_quotes'),
    ('tk_client_quote_lines'), ('tk_trips'), ('tk_trip_travellers'), ('tk_trip_fees'),
    ('tk_services'), ('brand_projects'), ('assistant_messages'), ('tickets'),
    ('pool_pledge_mine_view'), ('pool_public_view'), ('pool_public_events'),
    ('assistant_session_mine_view')
)
select
  t.name,
  case c.relkind when 'r' then 'table' when 'v' then 'view' when 'm' then 'matview' else c.relkind::text end as kind,
  c.relrowsecurity                                                   as rls_enabled,
  coalesce(c.reloptions::text, '')                                   as options,       -- look for security_invoker=true on views
  (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t.name) as policies,
  (select string_agg(p.policyname || ' [' || p.cmd || ' ' || array_to_string(p.roles, ',') || ']: ' || coalesce(p.qual, '—'), E'\n')
     from pg_policies p where p.schemaname = 'public' and p.tablename = t.name)              as policy_using,
  case when c.relkind = 'v' then pg_get_viewdef(c.oid, true) end     as view_definition
from targets t
left join pg_class c on c.relname = t.name
left join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
order by kind, t.name;
