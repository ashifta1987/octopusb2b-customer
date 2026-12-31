-- Extend individual stores without rewriting existing drafts or published snapshots.
create table store_studio.project_history (
 project uuid references store_studio.projects(id) on delete cascade,
 revision int, saved_at timestamptz not null, data jsonb not null, primary key(project,revision)
);
create table store_studio.project_views (
 project uuid references store_studio.projects(id) on delete cascade,
 day_ date, page_ text, views bigint default 0, engaged bigint default 0, primary key(project,day_,page_)
);
revoke all on store_studio.project_history,store_studio.project_views from public,anon,authenticated;
alter table store_studio.project_history enable row level security;
alter table store_studio.project_views enable row level security;

-- Apply the existing reviewed dropship-photo rules to every gallery slot.
create function store_studio.gallery(p_product uuid) returns jsonb language sql stable set search_path='' as $gallery$
select coalesce(jsonb_agg(url),'[]'::jsonb) from (
 select u as url from public.dropship_products p cross join lateral unnest(p.images) with ordinality x(u,n)
 where p.id=p_product and u ~ '^https://(qrawnqpxvtjmgncxmffu|ydbxqrizjxpduqbgnwxg)\.supabase\.co/storage/v1/object/public/dropship-media/([a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-]+\.(jpg|jpeg|webp|png|avif)$'
       and not u = any(coalesce(p.flagged_images, '{}'))
       and (not exists (select from public.dropship_image_objects obj where obj.public_url=u)
         or exists (select from public.dropship_image_objects obj join public.dropship_image_copies c
           on c.storage_key=obj.storage_key and c.content_hash=obj.content_hash and c.public_url=obj.public_url
           where obj.public_url=u and c.product_id=p.id and c.removed_at is null
           and c.needs_brand_review is false and c.review_cleared_by is not null and c.review_cleared_at >= c.copied_at)) order by exists (select from public.dropship_image_objects existing where existing.public_url=u), n limit 12
) q
$gallery$;
revoke all on function store_studio.gallery(uuid) from public,anon,authenticated;

-- Storefront options are labels only. No inventory, owner or supplier identifiers.
create function store_studio.option_labels(p_product uuid) returns jsonb language sql stable set search_path='' as $labels$
 select coalesce(jsonb_agg(label order by label),'[]') from (
 select distinct concat_ws(' · ',nullif(btrim(dv.options->>'Colour'),''),nullif(btrim(dv.options->>'Size'),'')) as label
 from public.dropship_variants dv where dv.product_id=p_product and dv.private_owner_id is null and dv.pool_kind is distinct from 'private'
 and coalesce(dv.price_adjust_cents,0)=0
 ) q where length(label) between 1 and 80 and label !~ '[<>[:cntrl:]]'
 and public.ds_text_problems(p_product,jsonb_build_object('option',label))='[]'::jsonb
$labels$;
revoke all on function store_studio.option_labels(uuid) from public,anon,authenticated;
create function public.ds_project_tools(p_project uuid default null,p_ids uuid[] default null) returns jsonb
language plpgsql security definer set search_path='' as $tools$
declare o uuid:=public.ds_org_read();
begin
 perform public.ds_feature_guard('stores');
 if auth.uid() is null or public.ds_team_role(o,auth.uid()) is distinct from 'owner' or (public.ds_store_get()->>'can_edit') is distinct from 'true' then raise exception 'Owner required';end if;
 if p_ids is not null and cardinality(p_ids)<=100 and p_project is not null then
 if not exists(select from store_studio.projects where id=p_project and org=o) then raise exception 'Owner required';end if;
 return coalesce((select jsonb_object_agg(id,store_studio.option_labels(id)) from unnest(p_ids) as req(id)
 where exists(select from public.dropship_import_list i where i.org_id=o and i.product_id=req.id)
 and public.ds_store_offer(o,id)->>'minQty'='1'),'{}');
 end if;
 if p_ids is not null and cardinality(p_ids)<=100 then
 return coalesce((select jsonb_object_agg(id,store_studio.gallery(id)) from unnest(p_ids) as req(id)
 where exists(select from public.dropship_import_list i where i.org_id=o and i.product_id=req.id)
 and public.ds_store_offer(o,id)->>'minQty'='1'),'{}');
 end if;
 if not exists(select from store_studio.projects where id=p_project and org=o) then raise exception 'Owner required';end if;
 return jsonb_build_object(
 'history',coalesce((select jsonb_agg(jsonb_build_object('revision',revision,'updated',saved_at,'data',data) order by revision desc) from store_studio.project_history where project=p_project),'[]'),
 'traffic',coalesce((select jsonb_agg(t) from (select page_,sum(views) views,sum(engaged) engaged from store_studio.project_views where project=p_project and day_>=(now() at time zone 'UTC')::date-29 group by page_) t),'[]'));
end $tools$;
revoke all on function public.ds_project_tools(uuid,uuid[]) from public,anon;
grant execute on function public.ds_project_tools(uuid,uuid[]) to authenticated;
CREATE OR REPLACE FUNCTION public.ds_projects(p_id uuid DEFAULT NULL::uuid, p_revision integer DEFAULT NULL::integer, p_data jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o uuid:=public.ds_org_read(); s store_studio.projects%rowtype; ids jsonb:=p_data->'ids'; prices jsonb:=p_data->'prices'; item text; nm text:=btrim(p_data->>'name'); country text:=p_data->>'country';
begin
 perform public.ds_feature_guard('stores');
 if auth.uid() is null or public.ds_team_role(o,auth.uid()) is distinct from 'owner' or (public.ds_store_get()->>'can_edit') is distinct from 'true' then raise exception 'Owner required'; end if;
 if p_id is null and p_data is null then
   return coalesce((select jsonb_agg(to_jsonb(x)-'org' order by updated desc) from store_studio.projects x where org=o),'[]');
 end if;
 if p_id is null or p_revision is null or p_revision<0 or p_data is null or jsonb_typeof(p_data)<>'object' or octet_length((p_data-'workspace')::text)>10000
 or octet_length(p_data::text)>131072
 or (p_data?'workspace' and jsonb_typeof(p_data->'workspace')<>'object')
 or exists(select from jsonb_each(p_data->'workspace') where key in ('profile','items','design','studio','quoted') and jsonb_typeof(value)<>'object')
 or exists(select from jsonb_each(p_data#>'{workspace,profile}') where jsonb_typeof(value)<>'string')
 or exists(select from jsonb_each(p_data#>'{workspace,items}') where jsonb_typeof(value)<>'object' or not (ids ? key))
 or not (p_data ?& array['name','country','postcode','ids','prices','target','brief','headline','preset'])
 or exists(select from jsonb_each(p_data - 'workspace' - 'ids' - 'prices' - 'target') where jsonb_typeof(value)<>'string')
 or p_data - 'workspace' - array['name','country','postcode','ids','prices','target','brief','headline','preset'] <> '{}'
 or length(nm) not between 1 and 60 or not(country=any(string_to_array('AW AF AO AI AX AL AD AE AR AM AS AQ TF AG AU AT AZ BI BE BJ BQ BF BD BG BH BS BA BL BY BZ BM BO BR BB BN BT BV BW CF CA CC CH CL CN CI CM CD CG CK CO KM CV CR CU CW CX KY CY CZ DE DJ DM DK DO DZ EC EG ER EH ES EE ET FI FJ FK FR FO FM GA GB GE GG GH GI GN GP GM GW GQ GR GD GL GT GF GU GY HK HM HN HR HT HU ID IM IN IO IE IR IQ IS IL IT JM JE JO JP KZ KE KG KH KI KN KR KW LA LB LR LY LC LI LK LS LT LU LV MO MF MA MC MD MG MV MX MH MK ML MT MM ME MN MP MZ MR MS MQ MU MW MY YT NA NC NE NF NG NI NU NL NO NP NR NZ OM PK PA PN PE PH PW PG PL PR KP PT PY PS PF QA RE RO RU RW SA SD SN SG GS SH SJ SB SL SV SM SO PM RS SS ST SR SK SI SE SZ SX SC SY TC TD TG TH TJ TK TM TL TO TT TN TR TV TW TZ UG UA UM UY US UZ VA VC VE VG VI VN VU WF WS YE ZA ZM ZW',' ')))
 or length(p_data->>'postcode')>20 or (country in ('AU','AR','MY','PH') and btrim(p_data->>'postcode')='')
 or length(p_data->>'brief')>300 or length(p_data->>'headline')>150 or length(p_data->>'preset')>70
 or jsonb_typeof(p_data->'target')<>'number' or (p_data->>'target')::int not between 15 and 70
 or jsonb_typeof(ids)<>'array' or jsonb_typeof(prices)<>'object'
 or jsonb_array_length(ids)>20 or jsonb_array_length(ids)<>(select count(distinct value) from jsonb_array_elements_text(ids))
 or exists(select from jsonb_each(prices) where not(ids ? key) or jsonb_typeof(value)<>'number' or value::text !~ '^[1-9][0-9]{0,8}$')
 then raise exception 'Invalid private draft';end if;
 if p_revision>0 then
   select * into s from store_studio.projects where org=o and id=p_id for update;
   if not found or s.revision<>p_revision or s.data->>'country'<>country or s.data->>'postcode'<>p_data->>'postcode' then raise exception 'STORE_CHANGED';end if;
 end if;
 for item in select jsonb_array_elements_text(ids) loop
   if item is null or item<>(item::uuid)::text or not exists(select from public.dropship_import_list where org_id=o and product_id=item::uuid)
    or coalesce((public.ds_store_offer(o,item::uuid)->>'minQty')::int,0)<>1 then raise exception 'Product unavailable';end if;
 end loop;
 if p_revision=0 then
   insert into store_studio.projects(id,org,data) values(p_id,o,p_data) returning * into s;
 else
   if s.data?'workspace' and not (p_data?'workspace') then raise exception 'STORE_CHANGED';end if;
   if p_data#>>'{workspace,archived}'='true' and exists(select from store_studio.websites where project=p_id and site is not null) then raise exception 'Unpublish before archiving';end if;
   insert into store_studio.project_history values(p_id,s.revision,s.updated,s.data);
   delete from store_studio.project_history where project=p_id and revision<=s.revision-12;
   update store_studio.projects set data=p_data,revision=revision+1,updated=now() where id=p_id and org=o returning * into s;
 end if;
 return to_jsonb(s)-'org';
end$function$
;
CREATE OR REPLACE FUNCTION public.ds_website_manage(p_action text, p_project uuid DEFAULT NULL::uuid, p_revision integer DEFAULT NULL::integer, p_expected integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 o uuid:=public.ds_org_read(); p store_studio.projects%rowtype; current_revision integer;
 extra jsonb; studio jsonb; info jsonb; options jsonb; gallery jsonb; d jsonb; product text; offer jsonb; items jsonb:='[]'; price bigint; handling bigint;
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
   extra:=d->'workspace'; studio:=extra->'studio'; info:=extra->'profile';
   if extra->>'archived'='true' then raise exception 'Restore before publishing';end if;
   if extra is not null then
     if public.ds_text_problems(null,coalesce(info,'{}')-array['category','audience','rate','currency']) is distinct from '[]'::jsonb then raise exception 'CHECK_BRAND';end if;
     if exists(select from jsonb_each_text(studio) where key in ('logo','banner') and value<>'' and not exists(select from store_studio.assets a where a.org=o and a.id=value::uuid)) then raise exception 'Invalid asset';end if;
     if public.ds_text_problems(null,jsonb_build_object('story',studio->'story','seo',studio->'summary','title',studio->'seoTitle','design',extra->'design','pages',studio->'pages','promo',studio#>'{promo,heading}')) is distinct from '[]'::jsonb then raise exception 'CHECK_BRAND';end if;
   end if;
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
    options:=extra->'items'->product;
    if options->>'hidden'='true' then continue;end if;
    if public.ds_text_problems(product::uuid,jsonb_build_object('title',options->'title','description',studio->'copy'->product,'seo',studio->'productSeo'->product)) is distinct from '[]'::jsonb then raise exception 'CHECK_PRODUCT';end if;
    gallery:=store_studio.gallery(product::uuid);
    if coalesce(options->>'cover','')<>'' and not (gallery ? (options->>'cover')) then raise exception 'Invalid cover';end if;
    items:=items||jsonb_build_array(jsonb_build_object('id',product,'title',offer->'title','description',offer->'description','category',offer->'category','image',offer->'image','priceCents',price,'options',coalesce((select jsonb_agg(opt) from jsonb_array_elements_text(store_studio.option_labels(product::uuid)) opt where not coalesce((options->'excluded') ? opt,false)),'[]'),'gallery',gallery,'cover',options->>'cover','customTitle',options->>'title','copy',studio->'copy'->product,'seo',studio->'productSeo'->product,'compareAt',options->'compareAt','collections',coalesce((select jsonb_agg(g->>'title') from jsonb_array_elements(studio->'groups') g where (g->'ids') ? product),'[]')));
   end loop;
   if items='[]'::jsonb then raise exception 'CHECK_PRODUCT';end if;
   insert into store_studio.websites(project,revision,site) values(p.id,p.revision,jsonb_build_object(
    'name',d->'name','country',d->'country','headline',coalesce(nullif(d->>'headline',''),d->>'name'),'preset',d->'preset','products',items,'workspace',jsonb_build_object('profile',info,'design',extra->'design','studio',studio)))
    on conflict(project) do update set revision=excluded.revision,site=excluded.site,changed_at=now();
  end if;
 elsif p_action is distinct from 'list' then raise exception 'Unknown action';end if;
 return coalesce((select jsonb_object_agg(x.id,jsonb_build_object('handle',w.handle,'revision',w.revision,'publishedAt',w.changed_at,'items',(select jsonb_agg(jsonb_build_object('id',x->'id','title',coalesce(nullif(x->>'customTitle',''),x->>'title'),'price',x->'priceCents','image',x->'image')) from jsonb_array_elements(w.site->'products') x)))
   from store_studio.websites w join store_studio.projects x on x.id=w.project where x.org=o and w.site is not null),'{}');
end$function$
;
CREATE OR REPLACE FUNCTION public.ds_website_public(p_handle uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare extra jsonb; studio jsonb; info jsonb; gallery jsonb; promo jsonb; o uuid; d jsonb; items jsonb:='[]'; product jsonb; offer jsonb;
begin
 if p_handle is null or public.dropship_feature_on('stores') is not true then return null;end if;
 select p.org,w.site into o,d from store_studio.websites w join store_studio.projects p on p.id=w.project
 join public.organizations a on a.id=p.org and a.archived_at is null and a.kyc_status='verified' and (a.kyc_valid_until is null or a.kyc_valid_until>=current_date)
 join public.company_services cs on cs.org_id=p.org and cs.service='dropship' and cs.status='on'
 where w.handle=p_handle and w.site is not null;
 if not found then return null;end if;
 extra:=d->'workspace'; studio:=extra->'studio'; info:=extra->'profile';
 for product in select jsonb_array_elements(d->'products') loop
  offer:=public.ds_store_offer(o,(product->>'id')::uuid);
  if offer->>'minQty'='1' and offer->>'image'=product->>'image' and offer->>'title'=product->>'title'
   and offer->>'description'=product->>'description' and exists(select from public.dropship_import_list where org_id=o and product_id=(product->>'id')::uuid) then
   if studio#>>'{promo,product}'=product->>'id' then
     promo:=jsonb_build_object('style',studio#>>'{promo,style}','heading',studio#>>'{promo,heading}','label',studio#>>'{promo,label}','slot',jsonb_array_length(items)+1);
   end if;
   gallery:=(select jsonb_agg(value order by n) from jsonb_array_elements_text(product->'gallery') with ordinality g(value,n) where store_studio.gallery((product->>'id')::uuid) ? value);
   items:=items||jsonb_build_array(jsonb_build_object(
     'index',jsonb_array_length(items)+1,'available',true,'title',coalesce(nullif(product->>'customTitle',''),product->>'title'),
     'description',coalesce(nullif(product->>'copy',''),product->>'description'),'category',product->>'category',
     'priceCents',product->'priceCents','compareAt',product->'compareAt','collections',product->'collections','seo',product->'seo',
     'options',(select jsonb_agg(opt) from jsonb_array_elements_text(product->'options') opt where store_studio.option_labels((product->>'id')::uuid) ? opt),
     'gallery',gallery,'image',case when gallery ? (product->>'cover') then product->>'cover' else product->>'image' end));
  end if;
 end loop;
 if items='[]'::jsonb then return null;end if;
 return jsonb_build_object('name',d->'name','headline',d->'headline','country',d->'country','preset',d->'preset','theme','sea','checkoutEnabled',false,'products',items,
 'email',info->>'email','returns',info->>'returns',
 'profile',(select jsonb_object_agg(key,value) from jsonb_each_text(nullif(info,'null'::jsonb)) where key=any(array['business','phone','whatsapp','address','hours','social','instagram','facebook','privacy','terms','shipping','announcement','language','customPage','customTitle','zone','description','currency','rate'])),
 'design',(select jsonb_object_agg(key,value) from jsonb_each(nullif(extra->'design','null'::jsonb)) where key=any(array['preset','paper','accent','font','frame','columns','mark','eyebrow','collection','intro','showHero','showCategories','showDetails'])),
 'studio',case when jsonb_typeof(studio)='object' then jsonb_build_object(
 'promo',promo,'order',studio->'order','logo',studio->>'logo','banner',studio->>'banner','story',studio->>'story','seoTitle',studio->>'seoTitle','summary',studio->>'summary','searchable',studio->'searchable',
 'pages',coalesce((select jsonb_agg(jsonb_build_object('slug',page->>'slug','enabled',true,'label',page->>'label','body',page->>'body')) from jsonb_array_elements(studio->'pages') page where page->'enabled'='true'),'[]')) end);
end$function$
;
CREATE OR REPLACE FUNCTION public.ds_studio_asset(p_id uuid, p_handle uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare owner_org uuid; shop jsonb;
begin
 if p_handle is null then
   if auth.uid() is null then return null;end if;
   owner_org:=public.ds_org_read();
   perform public.ds_assert_role(owner_org,'products');
 else
   shop:=public.ds_hosted_store_public(p_handle);
   if shop is null then
     shop:=public.ds_website_public(p_handle);
     if shop is null or not coalesce(p_id::text in (shop#>>'{studio,logo}',shop#>>'{studio,banner}'),false) then return null;end if;
     select p.org into owner_org from store_studio.websites w join store_studio.projects p on p.id=w.project where w.handle=p_handle;
   else
   if shop is null or coalesce(jsonb_array_length(shop->'products'),0)=0
    or not coalesce(p_id::text in (shop#>>'{studio,logo}',shop#>>'{studio,banner}'),false) then return null;end if;
   select org_id into owner_org from public.hosted_store_links where handle=p_handle;
   end if;
 end if;
 return (select encode(data,'base64') from store_studio.assets where id=p_id and org=owner_org);
end $function$
;
CREATE OR REPLACE FUNCTION store_studio.count_view(p_handle uuid, p_page text, p_slot integer, p_photo text, p_source text, p_engaged boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o uuid;shop jsonb;k text;utc_day date:=(now() at time zone 'UTC')::date;
begin
 if p_handle is null or p_engaged is null or p_source is null or p_source not in ('direct','social','search','referral','internal')
 or p_page is null or p_page not in ('home','product','about','faq','shipping','contact') or p_slot is null then return; end if;
 select org_id into o from public.hosted_store_links where handle=p_handle;
 if o is null then
  select project into o from store_studio.websites where handle=p_handle and site is not null;
  if o is null then return;end if;
  shop:=public.ds_website_public(p_handle);
  if shop is null then return; end if;
  if p_page='product' and (p_slot not between 1 and 20 or p_photo is null or shop->'products'->(p_slot-1)->>'image' is distinct from p_photo) then return;end if;
  if p_page not in ('home','product') and not exists(select from jsonb_array_elements(shop#>'{studio,pages}') x where x->>'slug'=p_page) then return;end if;
  insert into store_studio.project_views as v(project,day_,page_,views,engaged) values(o,utc_day,p_page,1,p_engaged::int)
  on conflict(project,day_,page_) do update set views=v.views+1,engaged=v.engaged+excluded.engaged;
  return;
 end if;
 shop:=public.ds_hosted_store_public(p_handle);
 if shop is null or shop->'checkoutEnabled' is distinct from 'false'::jsonb or coalesce(jsonb_array_length(shop->'products'),0) not between 1 and 20 then return;end if;
 if p_page='product' then
   if p_slot not between 1 and 20 or p_photo is null then return;end if;
   select pid into k from store_studio.traffic_items(o,shop) where idx=p_slot and image_=p_photo;
   if k is null then return;end if;
 else
   if p_slot<>0 or p_photo is not null then return;end if;
   if p_page<>'home' and (not (shop?'design') or not exists(select from jsonb_array_elements(shop#>'{studio,pages}') x where x->>'slug'=p_page and x->'enabled'='true')) then return;end if;
   k:=p_page;
 end if;
 insert into store_studio.daily_traffic as d(org,day_,page_,source_,views,engaged)
 values(o,utc_day,k,p_source,1,p_engaged::int)
 on conflict(org,day_,page_,source_) do update set views=d.views+1,engaged=d.engaged+excluded.engaged;
 delete from store_studio.daily_traffic where org=o and day_<utc_day-89;
end $function$
;

