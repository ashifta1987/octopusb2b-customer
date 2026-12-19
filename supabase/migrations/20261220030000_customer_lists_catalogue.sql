-- Keep one private row per user and exact organisation membership set.
create table public.customer_product_lists (
  owner_id uuid not null references auth.users(id) on delete cascade,
  memberships uuid[] not null,
  saved text[] not null default '{}' check (cardinality(saved)<=60),
  recent text[] not null default '{}' check (cardinality(recent)<=24),
  revision bigint not null default 0,
  primary key(owner_id,memberships)
);
alter table public.customer_product_lists enable row level security;
revoke all on public.customer_product_lists from public,anon,authenticated;

create function public.customer_lists_v1(p_op text default 'read', p_key text default null,
  p_saved text[] default '{}',p_recent text[] default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid_ uuid:=auth.uid();
  orgs_ uuid[]:=array(select x from public.my_org_ids() x order by x);
  row_ public.customer_product_lists;
  id_ text;
begin
  if uid_ is null then raise exception 'Sign in required'; end if;
  if p_op='read' then
    select * into row_ from public.customer_product_lists where owner_id=uid_ and memberships=orgs_;
  else
    if p_op is null or p_op not in ('add','remove','view','clear','merge') or
       (p_op in ('add','remove','view') and p_key is null) or
       cardinality(p_saved)>60 or cardinality(p_recent)>24 then raise exception 'Invalid operation'; end if;
    foreach id_ in array coalesce(p_saved,'{}')||coalesce(p_recent,'{}')||case when p_key is null then '{}'::text[] else array[p_key] end loop
      if id_ is null or id_ !~ '^[wd]:[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then raise exception 'Invalid product'; end if;
    end loop;
    insert into public.customer_product_lists(owner_id,memberships) values(uid_,orgs_) on conflict do nothing;
    select * into strict row_ from public.customer_product_lists where owner_id=uid_ and memberships=orgs_ for update;
    if p_op='merge' then
      foreach id_ in array coalesce(p_saved,'{}') loop
        if not id_=any(row_.saved) then row_.saved:=array_append(row_.saved,id_); end if;
      end loop;
      foreach id_ in array coalesce(p_recent,'{}') loop
        if not id_=any(row_.recent) then row_.recent:=array_append(row_.recent,id_); end if;
      end loop;
    elsif p_op='clear' then row_.recent:='{}';
    elsif p_op='view' then row_.recent:=array_prepend(p_key,array_remove(row_.recent,p_key));
    elsif p_op='remove' then row_.saved:=array_remove(row_.saved,p_key);
    elsif p_op='add' and not p_key=any(row_.saved) then row_.saved:=array_prepend(p_key,row_.saved);
    end if;
    if cardinality(row_.saved)>60 then raise exception 'WISHLIST_FULL'; end if;
    update public.customer_product_lists set saved=row_.saved,recent=row_.recent[1:24],revision=revision+1
      where owner_id=uid_ and memberships=orgs_ returning * into row_;
  end if;
  return jsonb_build_object('saved',coalesce(row_.saved,'{}'),'recent',coalesce(row_.recent,'{}'),'revision',coalesce(row_.revision,0));
end $$;
revoke all on function public.customer_lists_v1(text,text,text[],text[]) from public,anon;
grant execute on function public.customer_lists_v1(text,text,text[],text[]) to authenticated;
CREATE OR REPLACE FUNCTION public.customer_catalogue_v1(p_search text,p_category text,p_stock text,p_sort text,p_page integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  uid_ uuid := auth.uid();
  org_ uuid := public.dropship_merchant_org();
  search_ text := nullif(btrim(p_search),'');
  fee_ bigint;
begin
  if uid_ is null then raise exception 'Authentication required'; end if;
  if not coalesce((public.auth_rate_hit('dropship-cat:'||uid_,120,60)->>'allowed')::boolean,false)
    then raise exception 'RATE_LIMITED'; end if;
  select pick_pack_first_cents+packaging_cents into fee_ from public.fee_versions where status='active' limit 1;
  return (
  with items as (
    select p.*
    from public.dropship_products p
    where p.status='active' and p.is_test is false and p.archived_at is null
      and public.dropship_product_supplier_eligible(p)
      and (
        (p.visible_to_org_id is null and not exists (
          select from public.dropship_variants priv where priv.product_id=p.id and priv.pool_kind='private'))
        or (p.visible_to_org_id=org_ and exists (
          select from public.dropship_routes r join public.dropship_markets m on m.country=r.destination_country
          where r.product_id=p.id and r.is_active and m.org_id=org_))
      )
      and (search_ is null or concat_ws(' ',p.title,p.description,p.category,p.model_no) ilike '%'||search_||'%')
  ), cards as (
  select p.id,p.created_at,p.visible_to_org_id is not null as personal,coalesce(nullif(trim(p.category),''),'Other') as category,
    p.title, v.lowest,coalesce(v.stock,'out') as stock,jsonb_build_object(
    'product_id',p.id,'model_no',p.model_no,'title',p.title,
    'category',p.category,'images',p.images,'fulfilment_type',p.fulfilment_type,
    'min_order_qty',p.min_order_qty,'only_for_you',p.visible_to_org_id is not null,
    'weight_g',coalesce(i.weight_g,p.weight_g),'has_battery',coalesce(i.has_battery,p.has_battery,false),
    'dimensions_cm',case when i.box_l_cm is not null and i.box_w_cm is not null and i.box_h_cm is not null
      then jsonb_build_object('l',i.box_l_cm,'w',i.box_w_cm,'h',i.box_h_cm) else p.dimensions_cm end,
    'restricted_flags',flags.f,'shipping_customs',flags.f||jsonb_build_object('hs_code',i.hs_code,
      'origin_country',coalesce(btrim(i.origin_country::text),btrim(p.origin_country::text)),
      'weight_g',coalesce(i.weight_g,p.weight_g),'billed_weight_g',public.calc_billed_weight_g(i.id)),
    'stock_status',coalesce(v.stock,'out'),'variants',coalesce(v.rows_,'[]'::jsonb),
    'goods_cents',v.lowest,'processing_cents',fee_
  ) as card
  from items p
  left join lateral (select item_id from public.dropship_variants where product_id=p.id order by sort,model_no limit 1) first_ on true
  left join public.item_master i on i.id=first_.item_id
  cross join lateral (select jsonb_build_object('battery',coalesce(i.has_battery,p.has_battery,false),
    'liquid',coalesce(i.has_liquid,p.has_liquid,false),'magnet',coalesce(i.has_magnet,false),'powder',coalesce(i.has_powder,false),
    'has_battery',coalesce(i.has_battery,p.has_battery,false),'has_liquid',coalesce(i.has_liquid,p.has_liquid,false),
    'has_magnet',coalesce(i.has_magnet,false),'has_powder',coalesce(i.has_powder,false),'fragile',coalesce(i.is_fragile,false)) f) flags
  left join lateral (select coalesce((select t.unit_price_cents from public.dropship_price_tiers t
      where t.product_id=p.id and t.min_qty<=1 order by t.min_qty desc limit 1),p.product_price_cents) price) base on true
  left join lateral (
    select jsonb_agg(jsonb_build_object('id',x.id,'model_no',x.model_no,'options',x.options,
      'price_cents',x.price,'price_adjust_cents',x.price_adjust_cents,'stock_status',x.st,
      'stock_qty',x.qty,'sellable_qty',x.qty,'available_qty',x.qty) order by x.sort,x.model_no) rows_,
      min(x.price) lowest,
      case when bool_or(x.st='in_stock') then 'in_stock' when bool_or(x.st='extended') then 'extended'
           when bool_or(x.st='low') then 'low' else 'out' end stock
    from (
      select dv.*,case when dv.pool_kind='private' then 0 when base.price is not null
        then greatest(0,base.price+coalesce(dv.price_adjust_cents,0)) end price,
        case when p.fulfilment_type='extended_catalog' and not coalesce((s.st->>'stock_tracked')::boolean,false)
          then 'extended' else coalesce(s.st->>'stock_status','out') end st,
        (s.st->>'sellable_qty')::integer qty
      from public.dropship_variants dv
      cross join lateral (select public.get_dropship_variant_stock(dv.id) st offset 0) s
      where dv.product_id=p.id
    ) x
  ) v on true
  ), filtered as (
    select card,row_number() over(order by
      case when p_sort='goods' then lowest end nulls last,
      case when p_sort='name' then lower(title) end,
      personal desc,created_at desc,id) as pos
    from cards
    where (nullif(p_category,'') is null or category=p_category)
      and (p_stock='' or (p_stock='available' and stock in ('in_stock','low','low_stock')) or
           (p_stock='low' and stock in ('low','low_stock')))
  ), totals as (select count(*) as n from filtered),
  bounds as (select n,least(greatest(1,p_page),greatest(1,(n+23)/24)) as page from totals)
  select jsonb_build_object('total',n,'page',page,
    'categories',array(select distinct coalesce(nullif(trim(category),''),'Other') from items order by 1),
    'rows',coalesce((select jsonb_agg(card order by pos) from filtered where
       p_sort='landed' or pos between (page-1)*24+1 and page*24),'[]'::jsonb))
    from bounds);
end $function$;
revoke all on function public.customer_catalogue_v1(text,text,text,text,integer) from public,anon;
grant execute on function public.customer_catalogue_v1(text,text,text,text,integer) to authenticated;
notify pgrst,'reload schema';

