-- Apply only to the isolated demo project. No store_orders, wallet, carrier or PSP writes.
do $$ begin
 if public.wh_env_is_staging() is not true or
   not exists(select from merchant_sandbox.pilots where merchant='22271e3c-7c87-4bd4-a259-c06aaccfc283')
   then raise exception 'Wrong environment'; end if;
end $$;
create table merchant_sandbox.zayad_orders(
 ref text primary key default 'ZYT-'||upper(left(replace(gen_random_uuid()::text,'-',''),12)),
 merchant uuid not null references merchant_sandbox.pilots(merchant) check(merchant='22271e3c-7c87-4bd4-a259-c06aaccfc283'),
 request_key uuid not null unique,
 created_at timestamptz not null default clock_timestamp(),
 sku text not null default 'DS-000056-01' check(sku='DS-000056-01'),
 cents integer not null default 2599 check(cents=2599),
 stage text not null default 'awaiting_approval' check(stage in
 ('awaiting_approval','queued','verified','picked','packed','dispatched','delivered','cancelled')),
 tracking text unique, movement uuid unique references public.warehouse_stock_movements(id),
 events jsonb not null default jsonb_build_array(jsonb_build_object('stage','awaiting_approval','at',clock_timestamp())),
 check((tracking is not null)=(stage in ('dispatched','delivered')) and (movement is null)=(tracking is null))
);
alter table merchant_sandbox.zayad_orders enable row level security;
revoke all on merchant_sandbox.zayad_orders from public,anon,authenticated,service_role;
create function merchant_sandbox.held() returns integer language sql stable set search_path='' as $$
 select count(*)::integer from merchant_sandbox.zayad_orders where stage not in ('cancelled','dispatched','delivered')
$$;
revoke all on function merchant_sandbox.held() from public,anon,authenticated,service_role;

-- Staging only. Resolve the pilot from the same verified session as Payment Settings.
-- DS-001924-01 is the private test twin of DS-000056-01. Never use a public
-- catalogue result, a sourcing request, or another merchant's selected variant.
create or replace function public.ds_zayad_sandbox_units()
returns integer language plpgsql security definer set search_path='' as $$
declare
  company uuid := (public.ds_payment_sandbox()->>'merchant')::uuid;
  available integer;
begin
  if public.wh_env_is_staging() is not true or company is distinct from '22271e3c-7c87-4bd4-a259-c06aaccfc283'::uuid then return null; end if;
  select public.ds_variant_sellable_qty(v.id) into available
  from public.dropship_products p
  join public.dropship_variants v on v.product_id=p.id
  where p.id='652ac5a5-272d-48ec-be57-e8c40b98fa54' and p.model_no='DS-001924'
    and v.id='619abf65-ac16-4e82-bebc-446634439488' and v.model_no='DS-001924-01'
    and p.is_test is true and p.visible_to_org_id=company and p.status='active'
    and p.source_type='own_warehouse' and p.fulfilment_type='fast_ship'
    and p.division_id=public.division_id_of('DS') and p.sourced_from_rfq_id is null
    and p.stock_status='in_stock' and v.stock_status='in_stock'
    and v.item_id='7556d571-f7ee-4efe-a70c-28a4a35f5f70'
    and v.pool_kind='public' and v.private_owner_id is null
    and exists(select from public.dropship_import_list i where i.org_id=company
      and i.division_id=p.division_id and i.product_id=p.id and i.variant_id=v.id)
    and not exists(select from public.dropship_listings l join public.dropship_listing_variants lv
      on lv.listing_id=l.id and lv.org_id=l.org_id where l.org_id=company
      and l.product_id=p.id and lv.variant_id=v.id and lv.include is not true);
  if not found then return null; end if;
  return greatest(0,least(5,coalesce(available,0),coalesce((
    select bs.qty from public.wh_bin_stock bs join public.wh_lots l on l.id=bs.lot_id
    join public.wh_bins b on b.id=bs.bin_id where bs.id='17cb51fc-432f-40f7-8d29-e744370d1085'
    and bs.warehouse_code='FS-01' and bs.item_id='7556d571-f7ee-4efe-a70c-28a4a35f5f70'
    and b.code='ZAY-06-01' and b.status='active' and l.lot_code='TEST-ZAYAD-6C-01'
    and l.status='released' and l.owner_id=public.stock_owner_octopus()),0))-merchant_sandbox.held());
end $$;
revoke all on function public.ds_zayad_sandbox_units() from public,anon;
grant execute on function public.ds_zayad_sandbox_units() to authenticated;

-- Serialized with the merchant RPC. The same routine handles an HQ-reviewed step
-- and a DB-owner sandbox replay. No client can execute this function directly.
create function merchant_sandbox.zayad_step(k text,prev text,nxt text) returns void
language plpgsql set search_path='' as $$
declare
 item constant uuid:='7556d571-f7ee-4efe-a70c-28a4a35f5f70';
 v constant uuid:='619abf65-ac16-4e82-bebc-446634439488';
 binrow constant uuid:='17cb51fc-432f-40f7-8d29-e744370d1085';
 units integer; delta uuid; before_qty integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('zayad-sandbox-stock',0));
 if public.wh_env_is_staging() is not true or nxt is null or prev is null or not (
   (prev,nxt) in (('awaiting_approval','queued'),('queued','verified'),('verified','picked'),
     ('picked','packed'),('packed','dispatched'),('dispatched','delivered'))
   or (nxt='cancelled' and prev in ('awaiting_approval','queued','verified','picked','packed'))
 ) then raise exception 'INVALID_STEP'; end if;
 perform from merchant_sandbox.zayad_orders where ref=k and stage=prev for update;
 if not found then raise exception 'STALE_ORDER'; end if;
 if nxt='dispatched' then
   select bs.qty into units from public.wh_bin_stock bs join public.wh_lots l on l.id=bs.lot_id
   join public.wh_bins b on b.id=bs.bin_id join public.dropship_variants dv on dv.item_id=bs.item_id
   join public.dropship_products dp on dp.id=dv.product_id
   where bs.id=binrow and bs.item_id=item and bs.warehouse_code='FS-01'
     and bs.lot_id='8727bd71-8974-464d-b7f3-f217092e211e' and l.item_id=item
     and l.status='released' and l.lot_code='TEST-ZAYAD-6C-01' and l.owner_id=public.stock_owner_octopus()
     and b.code='ZAY-06-01' and b.status='active' and dv.id=v and dp.is_test and dp.sourced_from_rfq_id is null
     and dp.visible_to_org_id='22271e3c-7c87-4bd4-a259-c06aaccfc283' and dp.id='652ac5a5-272d-48ec-be57-e8c40b98fa54'
     and exists(select from public.dropship_import_list i where i.org_id=dp.visible_to_org_id and i.product_id=dp.id and i.variant_id=v)
     for update of bs,l,b;
   before_qty:=public.ds_variant_sellable_qty(v,'FS-01');
   if units is null or before_qty is null or least(before_qty,units)<merchant_sandbox.held() then raise exception 'NO_UNITS'; end if;
   if units=1 then delete from public.wh_bin_stock where id=binrow;
   else update public.wh_bin_stock set qty=qty-1,updated_at=clock_timestamp() where id=binrow; end if;
   delta:=public.wh_post_movement(item,'adjust_out',1,'Zayad sandbox dispatch '||k,'FS-01');
   if delta is null or public.ds_variant_sellable_qty(v,'FS-01') is distinct from before_qty-1 then raise exception 'MOVEMENT_FAILED'; end if;
 end if;
 update merchant_sandbox.zayad_orders set stage=nxt, movement=coalesce(delta,movement),
   tracking=case when delta is null then tracking else 'TEST-GB-'||k end,
   events=events||jsonb_build_array(jsonb_build_object('stage',nxt,'at',clock_timestamp())) where ref=k;
end $$;
revoke all on function merchant_sandbox.zayad_step(text,text,text) from public,anon,authenticated,service_role;

create function public.ds_zayad_orders(p_action text default 'list',p_key uuid default null,p_ref text default null,p_stage text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare company uuid:=(public.ds_payment_sandbox()->>'merchant')::uuid; units integer; saved text;
begin
 if public.wh_env_is_staging() is not true or company is distinct from '22271e3c-7c87-4bd4-a259-c06aaccfc283'::uuid then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended('zayad-sandbox-stock',0));
 units:=public.ds_zayad_sandbox_units();
 if p_action='create' and p_key is not null then
   select ref into saved from merchant_sandbox.zayad_orders where request_key=p_key and merchant=company;
   if not found then
     if coalesce(units,0)<1 then raise exception 'NO_UNITS'; end if;
     insert into merchant_sandbox.zayad_orders(merchant,request_key) values(company,p_key) returning ref into saved;
   end if;
 elsif p_action in ('approve','cancel') and exists(select from merchant_sandbox.zayad_orders where ref=p_ref and merchant=company) then
   if p_action='approve' and (p_stage is distinct from 'awaiting_approval' or units is null) then raise exception 'INVALID_STEP'; end if;
   perform merchant_sandbox.zayad_step(p_ref,p_stage,case when p_action='approve' then 'queued' else 'cancelled' end);
   saved:=p_ref;
 elsif p_action is distinct from 'list' then raise exception 'INVALID_ACTION'; end if;
 return jsonb_build_object('available',public.ds_zayad_sandbox_units(),'reserved',merchant_sandbox.held(),'saved',saved,
  'orders',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from (
   select ref,created_at,sku,cents,stage,tracking,events from merchant_sandbox.zayad_orders where merchant=company
   order by created_at desc) r),'[]'::jsonb));
end $$;
revoke all on function public.ds_zayad_orders(text,uuid,text,text) from public,anon;
grant execute on function public.ds_zayad_orders(text,uuid,text,text) to authenticated;

-- Preserve the original request source and route only the preview board through the union.
create view merchant_sandbox.zayad_cards as
 select 'Zayad/'||o.ref||'/'||t.team as item, 'Zayad sandbox'::text as kind,o.ref,
 public.division_id_of('DS') as division,t.team,o.stage as status,
 'TEST ONLY · No shipment · '||o.sku||' × 1 · UK USD 25.99 · simulated payment · '||
 case when o.stage='cancelled' then 'hold released, review simulated refund'
 when o.tracking is not null then 'deducted · '||o.tracking else 'one held' end as summary,
 o.created_at as opened,null::timestamptz as due,md5(o.ref||o.stage||t.team) as fingerprint,
 case when t.team=a.team then array[a.step] else array[]::text[] end steps
 from merchant_sandbox.zayad_orders o cross join (values ('Finance'),('Operations'),('Warehouse')) t(team)
 left join (values ('queued','Finance','verified'),('verified','Warehouse','picked'),('picked','Warehouse','packed'),
 ('packed','Warehouse','dispatched'),('dispatched','Operations','delivered')) a(stage,team,step) on a.stage=o.stage;
create view merchant_sandbox.queue_sources as
 select * from ops_workflow.request_sources union all select * from merchant_sandbox.zayad_cards;
revoke all on merchant_sandbox.zayad_cards,merchant_sandbox.queue_sources from public,anon,authenticated,service_role;
do $$ declare f text:=pg_get_functiondef('ops_workflow.request_board(uuid,text,jsonb,boolean)'::regprocedure);
begin
 if regexp_count(f,'from ops_workflow[.]request_sources')<>2 then raise exception 'Unexpected request board version'; end if;
 execute replace(f,'from ops_workflow.request_sources','from merchant_sandbox.queue_sources');
end $$;
create function merchant_sandbox.zayad_review() returns trigger language plpgsql security definer set search_path='' as $$
declare card merchant_sandbox.zayad_cards;
begin
 select * into card from merchant_sandbox.zayad_cards where item=new.item;
 if not found or new.source_version is distinct from card.fingerprint or new.assignee is null or
    not coalesce(new.proposal=any(card.steps),false) then raise exception 'QUEUE_CHANGED'; end if;
 perform merchant_sandbox.zayad_step(card.ref,card.status,new.proposal);
 return new;
end $$;
revoke all on function merchant_sandbox.zayad_review() from public,anon,authenticated,service_role;
create trigger zayad_sandbox_review after update on ops_workflow.request_work
 for each row when (new.item like 'Zayad/%' and old.state='HQ review' and new.state='Reviewed')
 execute function merchant_sandbox.zayad_review();
