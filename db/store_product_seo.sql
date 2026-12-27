-- Product metadata is keyed privately by selected product. Public responses expose only the two reviewed strings.
set local lock_timeout='4s';
CREATE OR REPLACE FUNCTION store_studio.checked(o uuid, x jsonb, ids jsonb, for_publish boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare seo_ jsonb:='{}'; promo_ jsonb:=x->'promo'; promoted_ jsonb:='{}'; k text; g jsonb; chosen jsonb; groups_ jsonb:='[]'; body jsonb:='{}'; pair record; allowed jsonb; pages_ jsonb:='[]'; seen_ jsonb:='[]'; page_ jsonb;
begin
 if jsonb_typeof(x) is distinct from 'object' or pg_column_size(x)>48000 or not coalesce((
   jsonb_typeof(x->'order')='array' and jsonb_array_length(x->'order')=5 and x->'order' @> '["hero","banner","story","collections","products"]'
   and jsonb_typeof(x->'searchable')='boolean' and jsonb_typeof(x->'groups')='array' and jsonb_array_length(x->'groups')<=8
   and jsonb_typeof(x->'copy')='object' and jsonb_typeof(x->'story')='string' and length(x->>'story')<=500
   and jsonb_typeof(x->'seoTitle')='string' and length(x->>'seoTitle')<=65
   and jsonb_typeof(x->'summary')='string' and length(x->>'summary')<=160
   and concat(x->>'story',x->>'seoTitle',x->>'summary') !~ '[<>[:cntrl:]]'
 ),false) then raise exception 'INVALID_INPUT: Check website content.';end if;
 foreach k in array array['logo','banner'] loop
   if jsonb_typeof(x->k) is distinct from 'string' or (x->>k<>'' and not exists(
     select from store_studio.assets a where a.org=o and a.id::text=x->>k and a.kind=k))
     then raise exception 'INVALID_INPUT: Upload the image again.';end if;
 end loop;
 select coalesce(jsonb_agg(distinct pid),'[]') into allowed from jsonb_array_elements_text(ids) a(pid)
  where case when pg_input_is_valid(pid,'uuid') then public.ds_store_offer(o,pid::uuid) is not null else false end;
 if x ? 'productSeo' then
   if jsonb_typeof(x->'productSeo') is distinct from 'object' then raise exception 'INVALID_INPUT: Check product search text.'; end if;
   for pair in select * from jsonb_each(x->'productSeo') loop
     if not (allowed ? pair.key) then continue;end if;
     if jsonb_typeof(pair.value) is distinct from 'object'
       or jsonb_typeof(pair.value->'title') is distinct from 'string'
       or jsonb_typeof(pair.value->'description') is distinct from 'string'
       or length(pair.value->>'title')>65 or length(pair.value->>'description')>160
       or concat(pair.value->>'title',pair.value->>'description') ~ '[<>[:cntrl:]]'
     then raise exception 'INVALID_INPUT: Check product search text.'; end if;
     if btrim(concat(pair.value->>'title',pair.value->>'description'))='' then continue;end if;
     if for_publish and public.ds_text_problems(pair.key::uuid,jsonb_build_object('title',pair.value->'title','description',pair.value->'description'))<>'[]'::jsonb
     then raise exception 'PRODUCT_TEXT: Review the product search text.';end if;
     seo_:=seo_||jsonb_build_object(pair.key,jsonb_build_object('title',pair.value->'title','description',pair.value->'description'));
   end loop;
   if (select count(*) from jsonb_object_keys(seo_))>20 then raise exception 'INVALID_INPUT: Select up to twenty products.';end if;
 end if;
 for pair in select * from jsonb_each(x->'copy') loop
  if not (allowed ? pair.key) then continue;end if;
  if jsonb_typeof(pair.value)<>'string' or length(pair.value#>>'{}')>800 or pair.value#>>'{}' ~ '[<>[:cntrl:]]' then raise exception 'INVALID_INPUT: Check product description.';end if;
  if btrim(pair.value#>>'{}')='' then continue;end if;
  if for_publish and public.ds_text_problems(pair.key::uuid,jsonb_build_object('description',pair.value))<>'[]'::jsonb then raise exception 'PRODUCT_TEXT: Review your product description.';end if;
  body:=body||jsonb_build_object(pair.key,pair.value);
 end loop;
 if (select count(*) from jsonb_object_keys(body))>20 then raise exception 'INVALID_INPUT';end if;
 for g in select value from jsonb_array_elements(x->'groups') loop
  if jsonb_typeof(g->'title') is distinct from 'string' or length(btrim(g->>'title')) not between 1 and 48 or g->>'title' ~ '[<>[:cntrl:]]' or jsonb_typeof(g->'ids') is distinct from 'array' or jsonb_array_length(g->'ids')>20 then raise exception 'INVALID_INPUT: Check collection names.';end if;
  select coalesce(jsonb_agg(pid order by pos),'[]') into chosen from
    (select pid,min(n) pos from jsonb_array_elements_text(g->'ids') with ordinality a(pid,n) where allowed ? pid group by pid) a;
  if for_publish and public.ds_text_problems(null,jsonb_build_object('title',g->'title'))<>'[]'::jsonb then raise exception 'TEXT_CHECK: Review the collection name.';end if;
  groups_:=groups_||jsonb_build_array(jsonb_build_object('title',g->'title','ids',chosen));
 end loop;
 if for_publish and public.ds_text_problems(null,jsonb_build_object('title',x->'seoTitle','description',x->'summary','story',x->'story'))<>'[]'::jsonb then raise exception 'TEXT_CHECK: Review your search and story text.';end if;
 if x ? 'pages' then
  if jsonb_typeof(x->'pages') is distinct from 'array' or jsonb_array_length(x->'pages')>4 then raise exception 'INVALID_INPUT: Check website pages.'; end if;
  for page_ in select value from jsonb_array_elements(x->'pages') loop
    k:=page_->>'slug';
    if k is null or k not in ('about','faq','shipping','contact') or seen_ ? k
       or jsonb_typeof(page_->'enabled') is distinct from 'boolean'
       or jsonb_typeof(page_->'label') is distinct from 'string'
       or length(btrim(page_->>'label')) not between 1 and 32 or length(page_->>'label')>32
       or jsonb_typeof(page_->'body') is distinct from 'string' or length(page_->>'body')>2200
       or (page_->>'label') ~ '[<>[:cntrl:]]'
       or replace(page_->>'body',chr(10),'') ~ '[<>[:cntrl:]]'
       or ((page_->>'enabled')::boolean and btrim(page_->>'body', ' '||chr(10))='')
       then raise exception 'INVALID_INPUT: Check page names and content.'; end if;
    seen_:=seen_||jsonb_build_array(k);
    if for_publish and not (page_->>'enabled')::boolean then continue; end if;
    if for_publish and public.ds_text_problems(null,jsonb_build_object('title',page_->'label','description',page_->'body'))<>'[]'::jsonb
       then raise exception 'TEXT_CHECK: Check your website pages before publishing.';end if;
    pages_:=pages_||jsonb_build_array(jsonb_build_object('slug',k,'enabled',page_->'enabled','label',page_->'label','body',page_->'body'));
  end loop;
 end if;
 if x ? 'promo' then
   if jsonb_typeof(promo_) is distinct from 'object' or jsonb_typeof(promo_->'product') is distinct from 'string'
     or jsonb_typeof(promo_->'heading') is distinct from 'string' or length(promo_->>'heading')>80 or btrim(promo_->>'heading')=''
     or jsonb_typeof(promo_->'label') is distinct from 'string' or length(promo_->>'label')>36
     or concat(promo_->>'heading',promo_->>'label') ~ '[<>[:cntrl:]]'
     or coalesce(promo_->>'style','') not in ('spotlight','editorial','ribbon') then
       raise exception 'INVALID_INPUT: Check your promotion.';end if;
   if allowed ? (promo_->>'product') then
     if for_publish and public.ds_text_problems((promo_->>'product')::uuid,jsonb_build_object('title',promo_->'heading','description',promo_->'label'))<>'[]'::jsonb
       then raise exception 'TEXT_CHECK: Review your promotion before publishing.';end if;
     promoted_:=jsonb_build_object('promo',jsonb_build_object('product',promo_->'product','style',promo_->'style','heading',promo_->'heading','label',promo_->'label'));
   elsif for_publish then raise exception 'INVALID_INPUT: The featured product is no longer selected or available.';
   end if;
 end if;
 return (case when seo_='{}' then '{}'::jsonb else jsonb_build_object('productSeo',seo_) end) || promoted_ || (case when x ? 'pages' then jsonb_build_object('pages',pages_) else '{}'::jsonb end) || jsonb_build_object('order',x->'order','searchable',x->'searchable','logo',x->'logo','banner',x->'banner',
   'story',x->'story','seoTitle',x->'seoTitle','summary',x->'summary','groups',groups_,'copy',body);
end $function$
;
CREATE OR REPLACE FUNCTION public.ds_hosted_store_public(p_handle uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org uuid; v_store jsonb; v_items jsonb; v_slot bigint;
begin
  if p_handle is null or not public.dropship_feature_on('stores') then return null; end if;
  select s.org_id,s.published into v_org,v_store
  from public.hosted_store_links h
  join public.dropship_stores s on s.org_id=h.org_id
  join public.organizations o on o.id=s.org_id and o.archived_at is null and o.kyc_status='verified' and (o.kyc_valid_until is null or o.kyc_valid_until>=current_date)
  join public.company_services cs on cs.org_id=s.org_id and cs.service='dropship' and cs.status='on'
  where h.handle=p_handle and s.published is not null;
  if not found or jsonb_typeof(v_store->'products') is distinct from 'array' then return null; end if;
  -- Whitelist fields; never return internal product IDs, org IDs, draft, costs, variant data or inventory quantities.
  with current_offers as materialized (
    select p,n,case when pg_input_is_valid(p->>'id','uuid') then public.ds_store_offer(v_org,(p->>'id')::uuid) end offer
    from jsonb_array_elements(v_store->'products') with ordinality x(p,n)
  ), eligible as (
    select p,n,row_number() over(order by n) as idx from current_offers
     where offer is not null and offer->>'image'=p->>'image'
       and offer->>'title'=p->>'title' and offer->>'description'=p->>'description'
  )
  select coalesce(jsonb_agg(jsonb_build_object('index',idx,'title',p->'title','description',coalesce(v_store->'studio'->'copy'->(p->>'id'),p->'description'),
    'collections',array(select g->>'title' from jsonb_array_elements(v_store#>'{studio,groups}') g where (g->'ids') ? (p->>'id')),
    'category',p->'category','image',p->'image','priceCents',p->'priceCents','available',true)
    || case when (v_store#>'{studio,productSeo}') ? (p->>'id') then
       jsonb_build_object('seo',jsonb_build_object(
         'title',v_store#>array['studio','productSeo',p->>'id','title'],
         'description',v_store#>array['studio','productSeo',p->>'id','description']))
       else '{}'::jsonb end
    order by n),'[]'::jsonb) , max(idx) filter(where p->>'id'=v_store#>>'{studio,promo,product}') into v_items,v_slot from eligible;
  return (case when v_store ? 'studio' then jsonb_build_object('studio',jsonb_build_object(
    'order',v_store#>'{studio,order}','logo',v_store#>'{studio,logo}','banner',v_store#>'{studio,banner}',
    'story',v_store#>'{studio,story}','seoTitle',v_store#>'{studio,seoTitle}','summary',v_store#>'{studio,summary}',
     'searchable',v_store#>'{studio,searchable}') ||
    case when v_slot is not null then jsonb_build_object('promo',jsonb_build_object(
      'slot',v_slot,'style',v_store#>'{studio,promo,style}','heading',v_store#>'{studio,promo,heading}','label',v_store#>'{studio,promo,label}'))
      else '{}'::jsonb end ||
    case when v_store#>'{studio,pages}' is not null then jsonb_build_object('pages',(
     select coalesce(jsonb_agg(jsonb_build_object('slug',pg->'slug','label',pg->'label','body',pg->'body','enabled',true) order by pos),'[]'::jsonb)
     from jsonb_array_elements(v_store#>'{studio,pages}') with ordinality pgs(pg,pos)
     where pg->'enabled'='true'::jsonb and pg->>'slug' in ('about','faq','shipping','contact')))
    else '{}'::jsonb end) else '{}'::jsonb end) ||
    jsonb_build_object('name',v_store->'name','headline',v_store->'headline','theme',v_store->'theme',
    'country',v_store->'country','email',v_store->'email','returns',v_store->'returns','products',v_items,'checkoutEnabled',false)
    || case when v_store ? 'design' then jsonb_build_object('design',public.ds_checked_design(v_store->'design')) else '{}'::jsonb end;
end $function$
;
