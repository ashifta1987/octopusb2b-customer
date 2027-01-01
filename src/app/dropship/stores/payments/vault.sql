-- Test methods only. Substitute the SHA-256 digest of the independent RPC proof.
create table store_studio.test_gateway (
  owner_id uuid not null, org_id uuid not null,
  store_id text not null,
  project_link uuid generated always as (nullif(store_id,'original')::uuid) stored references store_studio.projects(id) on delete cascade,
  original_link uuid generated always as (case when store_id='original' then org_id end) stored references public.dropship_stores(org_id) on delete cascade,
  provider text not null check(provider in ('stripe','airwallex','paypal','razorpay','bank','cod')),
  sealed text, pending text, expires_at timestamptz,
  primary key(owner_id,org_id,store_id,provider)
);
alter table store_studio.test_gateway enable row level security;
revoke all on store_studio.test_gateway from public,anon,authenticated;
create function public.ds_test_gateway(proof text, op text, site text, gateway text, nonce text, payload text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid(); o uuid; projects jsonb; s text:=site; result jsonb;
begin
  if u is null or encode(sha256(convert_to(proof,'UTF8')),'hex') is distinct from '__PROOF_HASH__'
    then raise exception 'Access denied'; end if;
  projects:=public.ds_projects();
  o:=public.ds_org_read();
  if op='lookup' then
    select store_id into s from store_studio.test_gateway where owner_id=u and org_id=o
      and provider=gateway and pending=nonce and expires_at>now();
  end if;
  if s='original' then
    if not exists(select 1 from public.dropship_stores d where d.org_id=o and d.revision>0) then return null; end if;
  elsif not exists(select 1 from jsonb_array_elements(projects) x where x->>'id'=s::text
    and coalesce(x#>>'{data,workspace,archived}','false')='false') then return null; end if;
  if op='lookup' then return to_jsonb(s); end if;
  if op='list' then
    select coalesce(jsonb_agg(jsonb_build_object('provider',provider,'sealed',sealed)),'[]'::jsonb)
      into result from store_studio.test_gateway where owner_id=u and org_id=o and store_id=s and sealed is not null;
    return result;
  elsif op='remove' then
    delete from store_studio.test_gateway where owner_id=u and org_id=o and store_id=s and provider=gateway;
    return 'true';
  elsif op='manual' and gateway in ('bank','cod') and payload is not null then
    insert into store_studio.test_gateway(owner_id,org_id,store_id,provider,sealed) values(u,o,s,gateway,payload)
      on conflict(owner_id,org_id,store_id,provider) do update set sealed=excluded.sealed;
  elsif op='begin' and nonce ~ '^[a-f0-9]{48}$' then
    insert into store_studio.test_gateway(owner_id,org_id,store_id,provider,pending,expires_at)
      values(u,o,s,gateway,nonce,now()+interval '10 minutes')
      on conflict(owner_id,org_id,store_id,provider) do update set pending=excluded.pending,expires_at=excluded.expires_at;
  elsif op='consume' and payload ~ '^[a-f0-9]{48}$' then
    update store_studio.test_gateway set pending=payload where owner_id=u and org_id=o and store_id=s
      and provider=gateway and pending=nonce and expires_at>now();
  elsif op='save' and payload is not null then
    update store_studio.test_gateway set pending=null,expires_at=null,sealed=payload
      where owner_id=u and org_id=o and store_id=s and provider=gateway and pending=nonce and expires_at>now();
  else raise exception 'Unknown operation';
  end if;
  return to_jsonb(found);
end $$;
revoke all on function public.ds_test_gateway(text,text,text,text,text,text) from public,anon;
grant execute on function public.ds_test_gateway(text,text,text,text,text,text) to authenticated;
