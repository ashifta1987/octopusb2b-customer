set local lock_timeout='3s';
alter table public.dropship_stores
 add column original_id uuid not null default gen_random_uuid() unique,
 add column is_archived boolean not null default false,
 add constraint original_archive_offline check (not is_archived or published is null);

CREATE OR REPLACE FUNCTION public.ds_store_get()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_org uuid := public.ds_org_read();
  s public.dropship_stores;
  picks jsonb;
begin
  perform public.ds_assert_role(v_org, 'view');
  select * into s from public.dropship_stores where org_id = v_org;
  -- No caller-supplied organization, fallback search or SKU matching.
  with chosen as materialized (
    select distinct i.product_id from public.dropship_import_list i
      where i.org_id=v_org and i.division_id=public.division_id_of('DS')
  ), checked as materialized (
    select product_id,public.ds_store_offer(v_org,product_id) offer from chosen
  )
  select coalesce(jsonb_agg(offer || jsonb_build_object('id',c.product_id,'builder',jsonb_build_object(
      'product_id',p.id,'category',p.category,'images',jsonb_build_array(offer->'image'),
      'min_order_qty',p.min_order_qty,'processing_cents',fee.cents,'stock_status','in_stock',
      'only_for_you',p.visible_to_org_id is not null,
      'weight_g',coalesce(i.weight_g,p.weight_g),'has_battery',coalesce(i.has_battery,p.has_battery,false),
      'dimensions_cm',case when i.box_l_cm is not null and i.box_w_cm is not null and i.box_h_cm is not null
       then jsonb_build_object('l',i.box_l_cm,'w',i.box_w_cm,'h',i.box_h_cm) else p.dimensions_cm end,
      'restricted_flags',jsonb_build_object('liquid',coalesce(i.has_liquid,p.has_liquid,false),
        'magnet',coalesce(i.has_magnet,false),'powder',coalesce(i.has_powder,false)))) order by c.product_id),'[]'::jsonb)
  into picks from checked c
    join public.dropship_products p on p.id=c.product_id
    join lateral (
      select dv.item_id from public.dropship_variants dv where dv.product_id=c.product_id
        and dv.pool_kind='public' and dv.private_owner_id is null
        and exists (select from public.dropship_import_list sel where sel.org_id=v_org and sel.product_id=p.id
          and sel.division_id=p.division_id and (sel.variant_id is null or sel.variant_id=dv.id))
        and not exists (select from public.dropship_listings l join public.dropship_listing_variants lv
          on lv.org_id=l.org_id and lv.listing_id=l.id where l.org_id=v_org and l.product_id=p.id
          and lv.variant_id=dv.id and lv.include is not true)
        and public.ds_variant_sellable_qty(dv.id)>=greatest(1,p.min_order_qty)
      order by dv.sort,dv.model_no,dv.id limit 1
    ) picked on true
    left join public.item_master i on i.id=picked.item_id
    left join lateral (select pick_pack_first_cents+packaging_cents cents from public.fee_versions where status='active' limit 1) fee on true
    where offer is not null and (p.visible_to_org_id is null or
     (p.visible_to_org_id=v_org and exists(select from public.dropship_routes r join public.dropship_markets m
      on m.country=r.destination_country where r.product_id=p.id and r.is_active and m.org_id=v_org)));
  return jsonb_build_object('my_products',picks,'original_id',s.original_id,'is_archived',s.is_archived,'draft', s.draft, 'revision', coalesce(s.revision, 0), 'published', s.published,
    'published_at', s.published_at, 'can_edit', public.ds_role_allows(public.ds_team_role(v_org, auth.uid()), 'products'));
end $function$
;
create function store_studio.guard_original_archive() returns trigger language plpgsql set search_path='' as $$
begin
 if old.is_archived and (old.draft is distinct from new.draft or new.published is not null or new.is_archived) then
  raise exception 'STORE_CHANGED: Restore the archived store first.';
 end if;
 return new;
end $$;
create trigger archive_guard before update on public.dropship_stores for each row execute function store_studio.guard_original_archive();

create or replace function public.ds_original_action(p_id uuid,p_revision bigint,p_action text,p_code text)
returns jsonb language plpgsql security definer set search_path='' as $
declare o uuid:=public.ds_org_read(); s public.dropship_stores%rowtype;
begin
 perform public.ds_feature_guard('stores');
 if auth.uid() is null or o is null or public.ds_team_role(o,auth.uid()) is distinct from 'owner' then raise exception 'Owner required'; end if;
 perform public.ds_assert_role(o,'products');
 select * into s from public.dropship_stores where org_id=o and original_id=p_id for update;
 if not found or s.revision is distinct from p_revision then raise exception 'STORE_CHANGED'; end if;
 if p_action='unpublish' and s.published is not null and not s.is_archived then
  perform public.ds_store_unpublish();
 elsif s.published is not null then raise exception 'STORE_CHANGED';
 elsif p_action='erase' and s.is_archived and p_code=left(p_id::text,8) then
  with removed as (
    delete from public.dropship_stores
     where org_id=o and original_id=p_id and revision=p_revision and is_archived and published is null
     returning org_id
  ), snapshots as (
    delete from store_studio.builder_snapshots h using removed r where h.org=r.org_id
  ), versions as (
    delete from store_studio.history h using removed r where h.org=r.org_id
  ), traffic as (
    delete from store_studio.daily_traffic h using removed r where h.org=r.org_id
  )
  select org_id into o from removed;
  if not found then raise exception 'STORE_CHANGED'; end if;
  perform public.write_audit('ds_store.erased','dropship_stores',p_id::text,jsonb_build_object('revision',p_revision));
  return jsonb_build_object('deleted',true);
 elsif not ((p_action='archive' and not s.is_archived) or (p_action='restore' and s.is_archived)) or p_action is null then
  raise exception 'STORE_CHANGED';
 end if;
 update public.dropship_stores set is_archived=(p_action='archive'), revision=revision+1 where org_id=o and original_id=p_id returning * into s;
 return jsonb_build_object('revision',s.revision,'archived',s.is_archived,'published',s.published is not null);
end $;
revoke all on function public.ds_original_action(uuid,bigint,text,text) from public,anon,authenticated,service_role;
grant execute on function public.ds_original_action(uuid,bigint,text,text) to authenticated;
