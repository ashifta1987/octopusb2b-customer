-- Recipes contain no product, asset or publication references.
set local lock_timeout='4s';
create table store_studio.brand_kits(
  org uuid not null references public.organizations(id) on delete cascade,
  slot integer not null check (slot between 1 and 6),
  version integer not null default 1 check(version>0),
  recipe jsonb not null check(jsonb_typeof(recipe)='object' and octet_length(recipe::text)<=2300),
  primary key (org,slot)
);
alter table store_studio.brand_kits enable row level security;
revoke all on store_studio.brand_kits from public,anon,authenticated;
create function store_studio.brand_kit(op text,position_ integer,expected integer,kit jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o uuid; ids jsonb; key_ text; new_version integer;
begin
 if auth.uid() is null then raise exception 'ROLE_FORBIDDEN';end if;
 o:=public.ds_org_read();
 perform public.ds_assert_role(o,'products');
 perform public.ds_feature_guard('stores');
 perform public.assert_dropship_new_activity(o);
 select draft->'productIds' into ids from public.dropship_stores where org_id=o;
 if coalesce(jsonb_array_length(ids),0) not between 1 and 20 or exists(
  select from jsonb_array_elements_text(ids) a(id) where public.ds_store_offer(o,a.id::uuid) is null
 ) then raise exception 'NO_PRODUCTS';end if;
 if op='list' then
  return (select coalesce(jsonb_agg(jsonb_build_object('slot',slot,'version',version,'recipe',recipe) order by slot),'[]'::jsonb) from store_studio.brand_kits where org=o);
 end if;
 if op is distinct from 'save' or position_ is null or position_ not between 1 and 6 or expected is null or expected<0
 or jsonb_typeof(kit) is distinct from 'object' or octet_length(kit::text)>2300 then raise exception 'INVALID_INPUT';end if;
 if not (kit ?& array['name','symbol','detail','accent','highlight','paper','font'])
 or (select count(*) from jsonb_object_keys(kit))<>7
 or exists(select from jsonb_each(kit) where jsonb_typeof(value)<>'string')
 or length(btrim(kit->>'name')) not between 1 and 48 or kit->>'name' ~ '[<>[:cntrl:]]'
 or kit->>'font' not in ('sans','serif','display','mono') then raise exception 'INVALID_INPUT';end if;
 foreach key_ in array array['accent','highlight','paper'] loop
 if kit->>key_ !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'INVALID_INPUT';end if;
 end loop;
 foreach key_ in array array['symbol','detail'] loop
 if length(kit->>key_) not between 10 and 700 or kit->>key_ !~ '^M[MLCQZ0-9,. ]+Z$' then raise exception 'INVALID_INPUT';end if;
 end loop;
 if expected=0 then
  insert into store_studio.brand_kits(org,slot,recipe) values(o,position_,kit) on conflict do nothing returning version into new_version;
 else
  update store_studio.brand_kits set recipe=kit,version=version+1 where org=o and slot=position_ and version=expected returning version into new_version;
 end if;
 if new_version is null then raise exception 'KIT_CHANGED';end if;
 return jsonb_build_object('version',new_version);
end $$;
revoke all on function store_studio.brand_kit(text,integer,integer,jsonb) from public,anon;
grant execute on function store_studio.brand_kit(text,integer,integer,jsonb) to authenticated;
create function public.ds_studio_brand_kit(p_op text,p_slot integer,p_version integer,p_kit jsonb)
returns jsonb language sql security invoker set search_path=''
begin atomic
 select store_studio.brand_kit(p_op,p_slot,p_version,p_kit);
end;
revoke all on function public.ds_studio_brand_kit(text,integer,integer,jsonb) from public,anon;
grant execute on function public.ds_studio_brand_kit(text,integer,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
