-- Staging only. Resolve the pilot from the same verified session as Payment Settings.
-- DS-001924-01 is the private test twin of DS-000056-01. Never use a public
-- catalogue result, a sourcing request, or another merchant's selected variant.
create function public.ds_zayad_sandbox_units()
returns integer language plpgsql security definer set search_path='' as $$
declare
  company uuid := (public.ds_payment_sandbox()->>'merchant')::uuid;
  available integer;
begin
  if company is null then return null; end if;
  select public.ds_variant_sellable_qty(v.id) into available
  from public.dropship_products p
  join public.dropship_variants v on v.product_id=p.id
  where p.id='652ac5a5-272d-48ec-be57-e8c40b98fa54' and p.model_no='DS-001924'
    and v.id='619abf65-ac16-4e82-bebc-446634439488' and v.model_no='DS-001924-01'
    and p.is_test is true and p.visible_to_org_id=company and p.status='active'
    and p.source_type='own_warehouse' and p.fulfilment_type='fast_ship'
    and p.division_id=public.division_id_of('DS') and p.sourced_from_rfq_id is null
    and p.stock_status='in_stock' and v.stock_status='in_stock'
    and v.pool_kind='public' and v.private_owner_id is null
    and exists(select from public.dropship_import_list i where i.org_id=company
      and i.division_id=p.division_id and i.product_id=p.id and i.variant_id=v.id)
    and not exists(select from public.dropship_listings l join public.dropship_listing_variants lv
      on lv.listing_id=l.id and lv.org_id=l.org_id where l.org_id=company
      and l.product_id=p.id and lv.variant_id=v.id and lv.include is not true);
  if not found then return null; end if;
  return least(5,greatest(0,coalesce(available,0)));
end $$;
revoke all on function public.ds_zayad_sandbox_units() from public,anon;
grant execute on function public.ds_zayad_sandbox_units() to authenticated;
