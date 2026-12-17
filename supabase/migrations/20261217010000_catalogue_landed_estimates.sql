-- Batch freight estimate for the dropship catalogue list.
--
-- catalogue_shipping_estimates() prices one product per call and spends one
-- rate-limit hit each time, so a 24-card page to an estimate-only market would
-- burn 24 hits and throttle after five page loads. This function prices a
-- whole page in one call: same eligibility rules, same octopus_pricing.freight
-- rate card, one rate-limit hit, and it returns only the cheapest service per
-- product because that is all a catalogue card shows.
create or replace function public.catalogue_landed_estimates(p_country text, p_products uuid[])
returns table(product_id uuid, shipping_cents integer, service text, carrier text, fx_date date)
language plpgsql security definer set search_path=public,pg_temp as $fn$
declare
  o uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  o := public.dropship_merchant_org();
  if o is null or p_country is null or p_country !~ '^[A-Z]{2}$' or p_products is null then return; end if;
  if cardinality(p_products) > 48 then raise exception 'At most 48 products per call'; end if;
  if not coalesce((public.auth_rate_hit('dropship-cat-batch:'||auth.uid()::text,60,60)->>'allowed')::boolean,false) then return; end if;

  return query
  with eligible as (
    select p.id,
           p.weight_g as grams,
           round((p.dimensions_cm->>'l')::numeric*10)::int as l_mm,
           round((p.dimensions_cm->>'w')::numeric*10)::int as w_mm,
           round((p.dimensions_cm->>'h')::numeric*10)::int as h_mm
    from public.dropship_products p
    where p.id = any(p_products)
      and p.status = 'active'
      and (p.visible_to_org_id is null or p.visible_to_org_id = o)
      and public.dropship_product_supplier_eligible(p)
      and not coalesce(p.has_liquid,false) and not coalesce(p.has_battery,false)
      and exists (select 1 from public.dropship_routes r
                  join public.dropship_markets m on m.country = r.destination_country and m.org_id = o
                  where r.product_id = p.id and r.is_active)
  ), quotes as (
    select e.id, q
    from eligible e
    cross join lateral jsonb_array_elements(octopus_pricing.freight(p_country, e.grams, e.l_mm, e.w_mm, e.h_mm)) q
    where e.grams between 1 and 30000 and e.l_mm between 1 and 3000 and e.w_mm between 1 and 3000 and e.h_mm between 1 and 3000
      and (q->>'usdCents') is not null
  ), best as (
    select distinct on (id) id,
           (q->>'usdCents')::int as cents,
           q->>'service' as svc,
           q->>'carrier' as car,
           (q->>'fxDate')::date as fxd
    from quotes
    order by id, (q->>'usdCents')::int, q->>'carrier', q->>'service'
  )
  select b.id, b.cents, b.svc, b.car, b.fxd from best b;
end;
$fn$;
revoke all on function public.catalogue_landed_estimates(text, uuid[]) from public, anon;
grant execute on function public.catalogue_landed_estimates(text, uuid[]) to authenticated;
