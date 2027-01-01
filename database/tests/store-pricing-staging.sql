begin;

do $test$
declare u2 uuid; o uuid; u uuid; ids uuid[]; d jsonb; r bigint; oldd jsonb; res jsonb; pub jsonb; rem uuid[]; stamp timestamptz; previous uuid;
begin
 if (select value #>> '{}' from public.site_settings where key='app_environment') is distinct from 'staging' then raise exception 'wrong env'; end if;
 select m.org_id,m.user_id into strict o,u from public.org_members m join public.organizations a on a.id=m.org_id where a.name='TEST MCP B' and m.member_role='owner';
 if exists(select from public.dropship_stores where org_id=o) then raise exception 'fixture not empty';end if;
 select m.user_id into strict u2 from public.org_members m join public.organizations a on a.id=m.org_id where a.name='TEST MCP A' and m.member_role='owner';
 select array_agg(id order by id) into ids from public.dropship_products where is_test and source_type='own_warehouse' and status='active' and min_order_qty=1 and title like 'TEST%';
 if cardinality(ids)<>2 then raise exception 'need 2 fixtures'; end if;
 update public.dropship_products set is_test=false, images=array['https://ydbxqrizjxpduqbgnwxg.supabase.co/storage/v1/object/public/dropship-media/'||id::text||'.png'] where id=any(ids);
 insert into public.dropship_import_list(org_id,product_id,added_by) select o,i,u from unnest(ids)i on conflict do nothing;
 perform set_config('request.jwt.claims',json_build_object('role','authenticated','sub',u)::text,true);
 perform set_config('request.jwt.claim.sub',u::text,true);
 declare sid uuid:=gen_random_uuid(); link uuid:=gen_random_uuid(); data jsonb;
 begin
 insert into public.ds_sites(id,org_id,name,country,auto_include,key_hash,created_by,public_handle)
 values(sid,o,'Isolated staging test','GB',true,extensions.gen_random_bytes(32),u,link);
 data:=public.ds_site_feed(null,link);
 if data->'checkoutEnabled' is distinct from 'false'::jsonb or data->'products' is distinct from '[]'::jsonb then raise exception 'Hidden feed check failed';end if;
 begin
 insert into public.ds_site_items(site,product,visible,price) values(sid,ids[1],true,null);
 raise exception 'Missing price accepted';
 exception when others then if sqlerrm<>'REVIEW_PRICE' then raise; end if; end;
 insert into public.ds_site_items(site,product,visible,price) values(sid,ids[1],true,4200);
 data:=public.ds_site_feed(null,link);
 if data->'checkoutEnabled' is distinct from 'false'::jsonb or jsonb_array_length(data->'products') is distinct from 1 or data#>>'{products,0,priceCents}' is distinct from '4200' then raise exception 'Priced feed check failed';end if;
 update public.ds_sites set revoked_at=now() where id=sid;
 if public.ds_site_feed(null,link) is not null then raise exception 'Revocation failed';end if;
 end;
 set local role authenticated;
 if (select count(*) from jsonb_array_elements(public.ds_store_get()->'my_products') p where p->'builder'->>'product_id'=p->>'id')<>2 then raise exception 'parcel mismatch'; end if;
 if public.ds_website_manage('list') <> '{}' or public.ds_site_addresses() <> '{}' then raise exception 'unexpected existing sites';end if;
 if (public.ds_store_get()->>'can_edit') is distinct from 'true' then raise exception 'no access';end if;
 d:=jsonb_build_object('name','Sample Studio','email','qa@example.com','returns','Contact the shop for returns','country','GB','theme','sea','headline','Test collection','feeBp',300,'productIds',to_jsonb(ids),'prices',jsonb_build_object(ids[1]::text,4200,ids[2]::text,5600));

declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); first jsonb; second jsonb; payload jsonb;
begin
payload:=jsonb_build_object('name','Kitchen','country','GB','postcode','','ids',to_jsonb(ids),'prices',d->'prices','target',30,'headline','','preset','harbour','brief','');
first:=public.ds_projects(a,0,payload);
perform public.ds_projects(gen_random_uuid(),0,payload||'{"name":"Second UK website","ids":[],"prices":{}}');
if not (public.ds_projects() @> '[{"data":{"name":"Second UK website","country":"GB","ids":[],"prices":{}}}]'::jsonb) then raise exception 'same country draft missing';end if;
second:=public.ds_projects(b,0,payload||'{"country":"US","prices":{},"name":"West"}');
perform public.ds_projects(b,1,(second->'data')||jsonb_build_object('ids',to_jsonb(ids[1:1]),'prices',jsonb_build_object(ids[1],3400)));
if not (public.ds_projects() @> jsonb_build_array(first)) then raise exception 'cross-store write';end if;
begin perform public.ds_projects(a,1,second->'data');raise exception 'market changed';exception when others then if sqlerrm<>'STORE_CHANGED' then raise;end if;end;
begin perform public.ds_projects(b,1,payload||'{"country":"US"}');raise exception 'stale';exception when others then if sqlerrm<>'STORE_CHANGED' then raise;end if;end;
begin perform public.ds_projects(a,1,payload||'{"checkoutEnabled":true}');raise exception 'checkout';exception when others then if sqlerrm<>'Invalid private draft' then raise;end if;end;
begin perform public.ds_projects(a,1,payload||jsonb_build_object('ids',jsonb_build_array(gen_random_uuid()),'prices','{}'::jsonb));raise exception 'unowned';exception when others then if sqlerrm<>'Product unavailable' then raise;end if;end;
perform set_config('request.jwt.claims',json_build_object('role','authenticated','sub',u2)::text,true);
 perform set_config('request.jwt.claim.sub',u2::text,true);
 if public.ds_projects() @> jsonb_build_array(first) then raise exception 'foreign read'; end if;
 begin perform public.ds_projects(a,1,payload); raise exception 'foreign save'; exception when others then if sqlerrm<>'STORE_CHANGED' then raise;end if;end;
end;
end $test$;select 'passed' integration;rollback;
