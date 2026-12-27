-- Anonymous daily counters. No raw event log, referrer, IP or browser identifiers.
set local lock_timeout='4s';
create table store_studio.daily_traffic(
 org uuid not null references public.organizations(id) on delete cascade,
 day_ date not null, page_ text not null,
 source_ text not null check(source_ in ('direct','social','search','referral','internal')),
 views bigint not null check(views>0),
 engaged bigint not null check(engaged between 0 and views),
 primary key(org,day_,page_,source_)
);
alter table store_studio.daily_traffic enable row level security;
revoke all on store_studio.daily_traffic from public,anon,authenticated,service_role;

-- Reconcile the public slot and original photo after stock or selection changes.
-- Ambiguous matches must never be attributed to another product.
create function store_studio.traffic_items(o uuid, shop jsonb)
returns table(pid text,idx int,title_ text,image_ text)
language sql stable set search_path='' as $$
 with eligible as materialized (
 select p->>'id' pid_,p->>'title' title_,p->>'image' photo
 from public.dropship_stores s cross join lateral jsonb_array_elements(s.published->'products') p
 where s.org_id=o and pg_input_is_valid(p->>'id','uuid')
 and public.ds_store_offer(o,(p->>'id')::uuid) is not null
 ), paired as (
 select e.pid_,(v->>'index')::int pos,e.title_,e.photo,
 count(*) over(partition by v->>'index') matches,count(*) over(partition by e.pid_) copies
 from jsonb_array_elements(shop->'products') v join eligible e on v->>'image'=e.photo and v->>'title'=e.title_
 where v->'available'='true'::jsonb
 )
 select pid_,pos,title_,photo from paired where matches=1 and copies=1
$$;
revoke all on function store_studio.traffic_items(uuid,jsonb) from public,anon,authenticated,service_role;

create function store_studio.count_view(p_handle uuid,p_page text,p_slot integer,p_photo text,p_source text,p_engaged boolean)
returns void language plpgsql security definer set search_path='' as $$
declare o uuid;shop jsonb;k text;utc_day date:=(now() at time zone 'UTC')::date;
begin
 if p_handle is null or p_engaged is null or p_source is null or p_source not in ('direct','social','search','referral','internal')
 or p_page is null or p_page not in ('home','product','about','faq','shipping','contact') or p_slot is null then return; end if;
 select org_id into o from public.hosted_store_links where handle=p_handle;
 if o is null then return;end if;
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
end $$;
revoke all on function store_studio.count_view(uuid,text,integer,text,text,boolean) from public,anon,authenticated;
grant execute on function store_studio.count_view(uuid,text,integer,text,text,boolean) to service_role;
create function public.ds_studio_count_view(p_handle uuid,p_page text,p_slot integer,p_photo text,p_source text,p_engaged boolean)
returns void language sql security invoker set search_path=''
begin atomic
 select store_studio.count_view(p_handle,p_page,p_slot,p_photo,p_source,p_engaged);
end;
revoke all on function public.ds_studio_count_view(uuid,text,integer,text,text,boolean) from public,anon,authenticated;
grant execute on function public.ds_studio_count_view(uuid,text,integer,text,text,boolean) to service_role;

create function store_studio.insights(span_ integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare o uuid;h uuid; shop jsonb;utc_day date:=(now() at time zone 'UTC')::date;report jsonb;
begin
 if auth.uid() is null then raise exception 'ROLE_FORBIDDEN';end if;
 if span_ is null or span_ not in (7,30,90) then raise exception 'INVALID_INPUT';end if;
 o:=public.ds_org_read();
 perform public.ds_assert_role(o,'products');
 perform public.ds_feature_guard('stores');
 perform public.assert_dropship_new_activity(o);
 select handle into h from public.hosted_store_links where org_id=o;
 if h is null then return jsonb_build_object('status','unpublished');end if;
 shop:=public.ds_hosted_store_public(h);
 if shop is null or shop->'checkoutEnabled' is distinct from 'false'::jsonb or coalesce(jsonb_array_length(shop->'products'),0) not between 1 and 20 then return jsonb_build_object('status','unavailable');end if;
 with items as materialized (select * from store_studio.traffic_items(o,shop)),
 events as materialized (
 select t.*,i.idx from store_studio.daily_traffic t left join items i on i.pid=t.page_
 where t.org=o and t.day_ between utc_day-(span_-1) and utc_day
 and (i.idx is not null or t.page_ in ('home','about','shipping','contact','faq'))
 ),
 days as (select day_,sum(views) v,sum(engaged) e,coalesce(sum(views) filter(where source_<>'internal'),0) visits,
 coalesce(sum(views) filter(where idx is not null),0) details from events group by day_),
 channels as (select source_,sum(views) n from events where source_<>'internal' group by source_),
 products as (select i.title_,i.idx,coalesce(sum(e.views),0) n,coalesce(sum(e.engaged),0) a from items i left join events e on e.page_=i.pid group by i.title_,i.idx)
 select jsonb_build_object('status','ready','end',utc_day,'days',span_,
 'series',coalesce((select jsonb_agg(jsonb_build_object('day',day_,'visits',visits,'views',v,'engaged',e,'details',details) order by day_) from days),'[]'::jsonb),
 'sources',coalesce((select jsonb_object_agg(source_,n) from channels),'{}'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('title',title_,'views',n,'engaged',a) order by n desc,idx) from products),'[]'::jsonb)) into report;
 return report;
end $$;
revoke all on function store_studio.insights(integer) from public,anon;
grant execute on function store_studio.insights(integer) to authenticated;
create function public.ds_studio_insights(p_days integer) returns jsonb language sql security invoker set search_path=''
begin atomic
 select store_studio.insights(p_days);
end;
revoke all on function public.ds_studio_insights(integer) from public,anon;
grant execute on function public.ds_studio_insights(integer) to authenticated;
notify pgrst,'reload schema';
