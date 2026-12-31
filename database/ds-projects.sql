-- Independent private workspaces only. No public handle or payment path.
begin;
do $$begin
 if coalesce((select value #>> '{}' from public.site_settings where key='app_environment'),'') not in ('staging','production') then raise exception 'Unknown environment';end if;
end$$;
create table store_studio.projects(
 id uuid primary key, org uuid not null references public.organizations(id) on delete cascade,
 revision integer not null default 1, data jsonb not null, updated timestamptz not null default now()
);
create index projects_by_owner on store_studio.projects(org,updated desc);
alter table store_studio.projects enable row level security;
revoke all on store_studio.projects from public,anon,authenticated;
create function public.ds_projects(p_id uuid default null,p_revision integer default null,p_data jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o uuid:=public.ds_org_read(); s store_studio.projects%rowtype; ids jsonb:=p_data->'ids'; prices jsonb:=p_data->'prices'; item text; nm text:=btrim(p_data->>'name'); country text:=p_data->>'country';
begin
 perform public.ds_feature_guard('stores');
 if auth.uid() is null or public.ds_team_role(o,auth.uid()) is distinct from 'owner' or (public.ds_store_get()->>'can_edit') is distinct from 'true' then raise exception 'Owner required'; end if;
 if p_id is null and p_data is null then
   return coalesce((select jsonb_agg(to_jsonb(x)-'org' order by updated desc) from store_studio.projects x where org=o),'[]');
 end if;
 if p_id is null or p_revision is null or p_revision<0 or p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>10000
 or not (p_data ?& array['name','country','postcode','ids','prices','target','brief','headline','preset'])
 or exists(select from jsonb_each(p_data - 'ids' - 'prices' - 'target') where jsonb_typeof(value)<>'string')
 or p_data - array['name','country','postcode','ids','prices','target','brief','headline','preset'] <> '{}'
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
   update store_studio.projects set data=p_data,revision=revision+1,updated=now() where id=p_id and org=o returning * into s;
 end if;
 return to_jsonb(s)-'org';
end$$;
revoke all on function public.ds_projects(uuid,integer,jsonb) from public,anon;
grant execute on function public.ds_projects(uuid,integer,jsonb) to authenticated;
commit;