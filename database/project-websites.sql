-- Public catalogue copies are separate from drafts. A handle survives unpublishing.
create table store_studio.websites (
 project uuid primary key references store_studio.projects(id) on delete cascade,
 handle uuid not null unique default gen_random_uuid(),
 revision integer, site jsonb, changed_at timestamptz not null default now(),
 check ((revision is null) = (site is null))
);
alter table store_studio.websites enable row level security;
revoke all on store_studio.websites from public,anon,authenticated;

create function public.ds_website_manage(p_action text,p_project uuid default null,p_revision integer default null,p_expected integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 o uuid:=public.ds_org_read(); p store_studio.projects%rowtype; current_revision integer;
 d jsonb; product text; offer jsonb; items jsonb:='[]'; price bigint; handling bigint;
begin
 if auth.uid() is null or public.ds_team_role(o,auth.uid()) is distinct from 'owner' then raise exception 'Owner required';end if;
 if p_action in ('publish','unpublish') then
  select * into p from store_studio.projects where id=p_project and org=o for update;
  if not found or p.revision is distinct from p_revision then raise exception 'STORE_CHANGED';end if;
  select revision into current_revision from store_studio.websites where project=p.id;
  if current_revision is distinct from p_expected then raise exception 'STORE_CHANGED';end if;
  if p_action='unpublish' then
   update store_studio.websites set site=null,revision=null,changed_at=now() where project=p.id;
  else
   perform public.ds_feature_guard('stores');
   perform public.assert_dropship_new_activity(o);
   if (public.ds_store_get()->>'can_edit') is distinct from 'true' then raise exception 'Owner required';end if;
   d:=p.data;
   if jsonb_array_length(d->'ids') not between 1 and 20 or d->>'name' !~ '[[:alnum:]]'
    or public.ds_text_problems(null,jsonb_build_object('name',d->'name','headline',d->'headline')) is distinct from '[]'::jsonb
    then raise exception 'CHECK_BRAND';end if;
   select pick_pack_first_cents+packaging_cents into handling from public.fee_versions where status='active' limit 1;
   for product in select jsonb_array_elements_text(d->'ids') loop
    offer:=public.ds_store_offer(o,product::uuid);
    if (offer->>'minQty')::int is distinct from 1 or not exists(select from public.dropship_import_list where org_id=o and product_id=product::uuid)
     or public.ds_text_problems(product::uuid,jsonb_build_object('title',offer->'title','description',offer->'description')) is distinct from '[]'::jsonb
     then raise exception 'CHECK_PRODUCT';end if;
    price:=(d->'prices'->>product)::bigint;
    if price is null or handling is null or offer->>'goods' is null or price-ceil(price*0.03)-(offer->>'goods')::bigint-handling < price*0.15 then raise exception 'CHECK_PRICE';end if;
    items:=items||jsonb_build_array(jsonb_build_object('id',product,'title',offer->'title','description',offer->'description','category',offer->'category','image',offer->'image','priceCents',price));
   end loop;
   insert into store_studio.websites(project,revision,site) values(p.id,p.revision,jsonb_build_object(
    'name',d->'name','country',d->'country','headline',coalesce(nullif(d->>'headline',''),d->>'name'),'preset',d->'preset','products',items))
    on conflict(project) do update set revision=excluded.revision,site=excluded.site,changed_at=now();
  end if;
 elsif p_action is distinct from 'list' then raise exception 'Unknown action';end if;
 return coalesce((select jsonb_object_agg(x.id,jsonb_build_object('handle',w.handle,'revision',w.revision))
   from store_studio.websites w join store_studio.projects x on x.id=w.project where x.org=o and w.site is not null),'{}');
end$$;
revoke all on function public.ds_website_manage(text,uuid,integer,integer) from public,anon;
grant execute on function public.ds_website_manage(text,uuid,integer,integer) to authenticated;

create function public.ds_website_public(p_handle uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o uuid; d jsonb; items jsonb:='[]'; product jsonb; offer jsonb;
begin
 if p_handle is null or public.dropship_feature_on('stores') is not true then return null;end if;
 select p.org,w.site into o,d from store_studio.websites w join store_studio.projects p on p.id=w.project
 join public.organizations a on a.id=p.org and a.archived_at is null and a.kyc_status='verified' and (a.kyc_valid_until is null or a.kyc_valid_until>=current_date)
 join public.company_services cs on cs.org_id=p.org and cs.service='dropship' and cs.status='on'
 where w.handle=p_handle and w.site is not null;
 if not found then return null;end if;
 for product in select jsonb_array_elements(d->'products') loop
  offer:=public.ds_store_offer(o,(product->>'id')::uuid);
  if offer->>'minQty'='1' and offer->>'image'=product->>'image' and offer->>'title'=product->>'title'
   and offer->>'description'=product->>'description' and exists(select from public.dropship_import_list where org_id=o and product_id=(product->>'id')::uuid) then
   items:=items||jsonb_build_array((product-'id')||jsonb_build_object('index',jsonb_array_length(items)+1,'available',true));
  end if;
 end loop;
 if items='[]'::jsonb then return null;end if;
 return jsonb_build_object('name',d->'name','headline',d->'headline','country',d->'country','preset',d->'preset','theme','sea','checkoutEnabled',false,'products',items);
end$$;
revoke all on function public.ds_website_public(uuid) from public;
grant execute on function public.ds_website_public(uuid) to anon,authenticated;
