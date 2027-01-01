begin;
-- Pending imports stay available for owner review, never in either public feed.
create or replace function public.ds_site_rows(s public.ds_sites)
returns table(pid uuid,item jsonb,shown boolean)
language sql stable security definer set search_path='' as $$
 with chosen as materialized (
   select distinct i.product_id from public.dropship_import_list i
   join public.dropship_products p on p.id=i.product_id and p.visible_to_org_id is null
   where i.org_id=s.org_id and i.division_id=public.division_id_of('DS')
 ), eligible as materialized (
   select product_id,public.ds_store_offer(s.org_id,product_id) offer from chosen
 )
 select e.product_id,jsonb_build_object(
   'id',md5(s.id::text||e.product_id::text),
   'title',e.offer->>'title','description',e.offer->>'description',
   'category',e.offer->>'category','image',e.offer->>'image',
   'priceCents',x.price,'available',true),
   coalesce(x.visible,false) and x.price is not null
 from eligible e left join public.ds_site_items x on x.site=s.id and x.product=e.product_id
 where e.offer is not null and (e.offer->>'minQty')::int=1
$$;

-- The authenticated owner can map site-specific ids to their own offer/parcel records.
create function public.ds_site_pricing(site_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.ds_sites%rowtype;
begin
 perform public.ds_site_manage('items',site_id,'{}');
 select * into strict s from public.ds_sites where id=site_id and org_id=public.ds_org_read() and revoked_at is null;
 return jsonb_build_object('country',s.country,'rows',coalesce((select jsonb_agg(jsonb_build_object(
  'id',q.item->>'id','product',q.pid,'pending',s.auto_include and x.site is null))
  from public.ds_site_rows(s) q left join public.ds_site_items x on x.site=s.id and x.product=q.pid),'[]'));
end $$;
revoke all on function public.ds_site_pricing(uuid) from public,anon;
grant execute on function public.ds_site_pricing(uuid) to authenticated;
create function store_studio.require_site_price() returns trigger language plpgsql set search_path='' as $$
begin
 if new.visible and new.price is null then raise exception 'REVIEW_PRICE'; end if;
 return new;
end $$;
create trigger require_site_price before insert or update on public.ds_site_items
for each row execute function store_studio.require_site_price();
commit;
