-- Editorial calendar only. Never enqueue, publish, or edit a merchant's store.
set local lock_timeout='4s';
create table store_studio.promotion_calendars(
 org uuid not null references public.organizations(id) on delete cascade,
 product uuid not null, season text not null,
 version integer not null default 1 check(version>0),
 posts jsonb not null check(jsonb_typeof(posts)='array' and jsonb_array_length(posts)=4 and octet_length(posts::text)<=9600),
 primary key(org,product,season)
);
alter table store_studio.promotion_calendars enable row level security;
revoke all on store_studio.promotion_calendars from public,anon,authenticated;
create function store_studio.promotion_calendar(item uuid,occasion text,expected integer,content_ jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o uuid; ids jsonb; v integer; row_ jsonb; prev_ date; day_ date; data_ jsonb;
begin
 if auth.uid() is null then raise exception 'ROLE_FORBIDDEN'; end if;
 o:=public.ds_org_read();
 perform public.ds_assert_role(o,'products');
 perform public.ds_feature_guard('stores');
 perform public.assert_dropship_new_activity(o);
 if item is null or occasion is null or occasion not in ('New Year','Spring refresh','Ramadan','Eid','Summer','Back to school','Autumn','Diwali','Winter','Christmas','Year end','Everyday') then raise exception 'INVALID_INPUT';end if;
 select draft->'productIds' into ids from public.dropship_stores where org_id=o;
 if jsonb_typeof(ids) is distinct from 'array' or jsonb_array_length(ids) not between 1 and 20
 or not (ids ? item::text) or public.ds_store_offer(o,item) is null then raise exception 'NO_PRODUCTS';end if;
 if content_ is null then
 select version,posts into v,data_ from store_studio.promotion_calendars where org=o and product=item and season=occasion;
 return jsonb_build_object('version',coalesce(v,0),'posts',data_);
 end if;
 if expected is null or expected<0 or jsonb_typeof(content_) is distinct from 'array' or jsonb_array_length(content_)<>4 or octet_length(content_::text)>9600 then raise exception 'INVALID_INPUT';end if;
 for row_ in select value from jsonb_array_elements(content_) loop
 if jsonb_typeof(row_) is distinct from 'object' or not(row_ ?& array['date','channel','heading','label','caption','motif','style'])
 or (select count(*) from jsonb_object_keys(row_))<>7 or exists(select from jsonb_each(row_) where jsonb_typeof(value)<>'string')
 or row_->>'channel' not in ('homepage','instagram','facebook','story')
 or row_->>'motif' not in ('halo','arch','rays') or row_->>'style' not in ('spotlight','ribbon','editorial')
 or length(btrim(row_->>'heading')) not between 1 and 64 or length(btrim(row_->>'label')) not between 1 and 30
 or length(btrim(row_->>'caption')) not between 1 and 220 or (row_->>'date') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'
 or exists(select from jsonb_each_text(row_) where key in ('heading','caption','label') and value ~* '[<>[:cntrl:]0-9%$£€¥@]|https?:|www[.]')
 then raise exception 'INVALID_INPUT';end if;
 day_:=(row_->>'date')::date;
 if day_<=prev_ then raise exception 'INVALID_DATE';end if;
 prev_:=day_;
 end loop;
 if expected=0 then
 insert into store_studio.promotion_calendars(org,product,season,posts) values(o,item,occasion,content_) on conflict do nothing returning version into v;
 else
 update store_studio.promotion_calendars set posts=content_,version=version+1 where org=o and product=item and season=occasion and version=expected returning version into v;
 end if;
 if v is null then raise exception 'CALENDAR_CHANGED';end if;
 return jsonb_build_object('version',v);
end $$;
revoke all on function store_studio.promotion_calendar(uuid,text,integer,jsonb) from public,anon;
grant execute on function store_studio.promotion_calendar(uuid,text,integer,jsonb) to authenticated;
create function public.ds_studio_calendar(p_product uuid,p_season text,p_version integer,p_posts jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic
 select store_studio.promotion_calendar(p_product,p_season,p_version,p_posts);
end;
revoke all on function public.ds_studio_calendar(uuid,text,integer,jsonb) from public,anon;
grant execute on function public.ds_studio_calendar(uuid,text,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
