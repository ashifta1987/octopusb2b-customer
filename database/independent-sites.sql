-- Apply once. Independent of dropship_stores, hosted links and checkout.
begin;
create table public.ds_sites (
 id uuid primary key default gen_random_uuid(),
 org_id uuid not null references public.organizations(id),
 name text not null check(length(trim(name)) between 1 and 60),
 country text not null check(country ~ '^[A-Z]{2}$'),
 auto_include boolean not null,
 key_hash bytea unique not null,
 public_handle uuid unique,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 revoked_at timestamptz
);
create index ds_sites_org on public.ds_sites(org_id);
create table public.ds_site_items (
 site uuid references public.ds_sites(id) on delete cascade,
 product uuid not null,
 visible boolean not null,
 price integer check(price between 1 and 99999999),
 primary key(site,product)
);
alter table public.ds_sites enable row level security;
alter table public.ds_site_items enable row level security;
revoke all on public.ds_sites,public.ds_site_items from public,anon,authenticated;

-- Always rebuild from current eligible public imports. No fallback to sourcing or drafts.
create function public.ds_site_rows(s public.ds_sites)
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
   coalesce(x.visible,s.auto_include)
 from eligible e left join public.ds_site_items x on x.site=s.id and x.product=e.product_id
 where e.offer is not null and (e.offer->>'minQty')::int=1
$$;
revoke all on function public.ds_site_rows(public.ds_sites) from public,anon,authenticated;

create function public.ds_site_feed(p_key text default null,p_handle uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.ds_sites;
begin
 if public.dropship_feature_on('stores') is not true or
   (p_key is null)=(p_handle is null) then return null; end if;
 select a.* into s from public.ds_sites a
 join public.organizations o on o.id=a.org_id and o.archived_at is null and o.kyc_status='verified'
   and (o.kyc_valid_until is null or o.kyc_valid_until>=current_date)
 join public.company_services c on c.org_id=a.org_id and c.service='dropship' and c.status='on'
 where a.revoked_at is null and (a.public_handle=p_handle or
   (p_key ~ '^[0-9a-f]{64}$' and a.key_hash=extensions.digest(p_key,'sha256')));
 if not found then return null; end if;
 return jsonb_build_object('name',s.name,'country',s.country,'currency','USD',
   'checkoutEnabled',false,'products',coalesce((select jsonb_agg(item order by pid)
   from public.ds_site_rows(s) where shown),'[]'::jsonb));
end $$;
revoke all on function public.ds_site_feed(text,uuid) from public;
grant execute on function public.ds_site_feed(text,uuid) to anon,authenticated;

create function public.ds_site_manage(op text,site_id uuid default null,params jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare org uuid:=public.ds_org_read(); s public.ds_sites; secret text; target uuid;
begin
 if auth.uid() is null or public.ds_team_role(org,auth.uid()) is distinct from 'owner'
    or not exists(select from public.org_members m where m.org_id=org and m.user_id=auth.uid() and m.member_role='owner')
    or not exists(select from auth.sessions a join auth.users u on u.id=a.user_id
       where a.user_id=auth.uid() and a.id=(auth.jwt()->>'session_id')::uuid
         and (a.not_after is null or a.not_after>now()) and u.deleted_at is null
         and (u.banned_until is null or u.banned_until<=now())
         and (a.aal='aal2' or not exists(select from auth.mfa_factors f where f.user_id=u.id and f.status='verified')))
 then raise exception 'OWNER_REQUIRED'; end if;
 if op='list' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'country',country,
    'auto',auto_include,'handle',public_handle) order by created_at)
    from public.ds_sites where org_id=org and revoked_at is null),'[]'::jsonb);
 end if;
 if op not in ('revoke','private') then
   if not exists(select from public.organizations o where o.id=org and o.archived_at is null
     and o.kyc_status='verified' and (o.kyc_valid_until is null or o.kyc_valid_until>=current_date))
   then raise exception 'KYC_REQUIRED'; end if;
   perform public.assert_dropship_new_activity(org);
   perform public.ds_feature_guard('stores');
 end if;
 if op in ('create','rotate') then secret:=encode(extensions.gen_random_bytes(32),'hex'); end if;
 if op='create' then
   if not ((params->>'country')=any(string_to_array('AW AF AO AI AX AL AD AE AR AM AS AQ TF AG AU AT AZ BI BE BJ BQ BF BD BG BH BS BA BL BY BZ BM BO BR BB BN BT BV BW CF CA CC CH CL CN CI CM CD CG CK CO KM CV CR CU CW CX KY CY CZ DE DJ DM DK DO DZ EC EG ER EH ES EE ET FI FJ FK FR FO FM GA GB GE GG GH GI GN GP GM GW GQ GR GD GL GT GF GU GY HK HM HN HR HT HU ID IM IN IO IE IR IQ IS IL IT JM JE JO JP KZ KE KG KH KI KN KR KW LA LB LR LY LC LI LK LS LT LU LV MO MF MA MC MD MG MV MX MH MK ML MT MM ME MN MP MZ MR MS MQ MU MW MY YT NA NC NE NF NG NI NU NL NO NP NR NZ OM PK PA PN PE PH PW PG PL PR KP PT PY PS PF QA RE RO RU RW SA SD SN SG GS SH SJ SB SL SV SM SO PM RS SS ST SR SK SI SE SZ SX SC SY TC TD TG TH TJ TK TM TL TO TT TN TR TV TW TZ UG UA UM UY US UZ VA VC VE VG VI VN VU WF WS YE ZA ZM ZW',' '))) then raise exception 'COUNTRY'; end if;
   insert into public.ds_sites(org_id,name,country,auto_include,key_hash,created_by)
   values(org,trim(params->>'name'),params->>'country',(params->>'auto')::boolean,
    extensions.digest(secret,'sha256'),auth.uid()) returning * into s;
 else
   select * into s from public.ds_sites where id=site_id and org_id=org and revoked_at is null for update;
   if not found then raise exception 'SITE_UNAVAILABLE'; end if;
   case op
    when 'items' then return coalesce((select jsonb_agg(item||jsonb_build_object('visible',shown) order by pid)
       from public.ds_site_rows(s)),'[]'::jsonb);
    when 'item' then
      select pid into target from public.ds_site_rows(s) where item->>'id'=params->>'id';
      if target is null then raise exception 'ITEM_UNAVAILABLE'; end if;
      insert into public.ds_site_items(site,product,visible,price)
      values(s.id,target,(params->>'visible')::boolean,(params->>'priceCents')::int)
      on conflict(site,product) do update set visible=excluded.visible,price=excluded.price;
    when 'rotate' then update public.ds_sites set key_hash=extensions.digest(secret,'sha256') where id=s.id;
    when 'public' then update public.ds_sites set public_handle=gen_random_uuid() where id=s.id;
    when 'private' then update public.ds_sites set public_handle=null where id=s.id;
    when 'revoke' then update public.ds_sites set revoked_at=now(),public_handle=null where id=s.id;
    else raise exception 'INVALID_OPERATION';
   end case;
 end if;
 perform public.write_audit('ds_site.'||op,'ds_sites',s.id::text,null);
 return jsonb_build_object('id',s.id,'key',secret);
end $$;
revoke all on function public.ds_site_manage(text,uuid,jsonb) from public,anon;
grant execute on function public.ds_site_manage(text,uuid,jsonb) to authenticated;
commit;
