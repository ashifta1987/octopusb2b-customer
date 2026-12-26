-- One-hour read-only ChatGPT pilot. No keys, JWTs, code verifiers or raw tokens at rest.
create schema store_mcp;
revoke all on schema store_mcp from public, anon, authenticated;
create table store_mcp.grants (
  id uuid primary key default gen_random_uuid(),
  merchant uuid not null references public.organizations(id) on delete cascade,
  actor uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  challenge text not null check (challenge ~ '^[A-Za-z0-9_-]{43}$'),
  code_hash bytea unique,
  token_hash bytea unique,
  expires timestamptz not null,
  check ((code_hash is null) <> (token_hash is null))
);
alter table store_mcp.grants enable row level security;
revoke all on store_mcp.grants from public, anon, authenticated;

-- Check current access even after authorization. No user-selected tenant or catalogue.
create function store_mcp.allowed(merchant uuid, actor uuid, sid uuid)
returns boolean language sql stable set search_path='' as $$
 select exists (
   select from public.organizations o
   join public.org_members m on m.org_id=o.id and m.user_id=actor and m.member_role='owner'
   join public.company_services c on c.org_id=o.id and c.service='dropship' and c.status='on'
   join auth.users u on u.id=m.user_id and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
   join auth.sessions s on s.user_id=u.id and s.id=sid and (s.not_after is null or s.not_after>now())
   where o.id=merchant and o.buyer_code='BUYER-1123' and o.kyc_status='verified'
     and o.archived_at is null and (o.kyc_valid_until is null or o.kyc_valid_until>=current_date)
     and public.ds_team_role(o.id,u.id)='owner' and not public.user_is_staff(u.id)
     and not exists(select from public.user_roles where user_id=u.id and role_code='supplier')
     and not exists(select from public.suppliers where user_id=u.id)
     and (s.aal='aal2' or not exists(select from auth.mfa_factors where user_id=u.id and status='verified'))
 );
$$;

create function store_mcp.product(merchant uuid)
returns jsonb language sql stable set search_path='' as $$
 with pick as materialized (
   select p.id, v.model_no, public.ds_variant_sellable_qty(v.id) qty,
     public.ds_store_offer(merchant,p.id) offer, s.draft
   from public.dropship_products p join public.dropship_variants v on v.product_id=p.id
   join public.dropship_stores s on s.org_id=merchant
   where p.id='652ac5a5-272d-48ec-be57-e8c40b98fa54' and p.model_no='DS-000056'
     and v.model_no='DS-000056-01' and v.pool_kind='public' and v.private_owner_id is null
     and p.stock_status='in_stock' and v.stock_status='in_stock'
     and p.source_type='own_warehouse' and p.fulfilment_type='fast_ship'
     and p.division_id=public.division_id_of('DS') and p.sourced_from_rfq_id is null
     and p.visible_to_org_id is null and p.status='active' and p.is_test is false
     and exists(select from public.dropship_import_list i where i.org_id=merchant
       and i.division_id=p.division_id and i.product_id=p.id and (i.variant_id is null or i.variant_id=v.id))
     and not exists(select from public.dropship_listings l join public.dropship_listing_variants lv
       on lv.listing_id=l.id and lv.org_id=l.org_id where l.org_id=merchant and l.product_id=p.id
       and lv.variant_id=v.id and lv.include is not true)
 )
 select jsonb_build_object('sku',model_no,'title',offer->>'title','description',offer->>'description',
   'category',offer->>'category','image',offer->>'image','sellable',qty,'checked_at',statement_timestamp(),
   'currency','USD','market','GB','retail_cents',(draft->'prices'->>id::text)::integer)
 from pick where qty>0 and offer->>'minQty'='1'
   and offer->>'image' like 'https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/%'
   and draft->>'country'='GB' and draft->'productIds' ? id::text
   and draft->'prices'->>id::text ~ '^[1-9][0-9]{0,7}$';
$$;

create function public.store_mcp_consent(p_action text, p_challenge text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid := auth.uid();
  sid uuid := (auth.jwt()->>'session_id')::uuid;
  company uuid;
  item jsonb;
  code text;
begin
  if actor_id is null then return null; end if;
  if p_action='revoke' then
    delete from store_mcp.grants where actor=actor_id;
    return jsonb_build_object('revoked',true);
  end if;
  if (select count(*) from public.my_org_ids())<>1 then return null; end if;
  company:=public.assert_dropship_new_activity();
  if not store_mcp.allowed(company,actor_id,sid) then return null; end if;
  item:=store_mcp.product(company);
  if item is null then return null; end if;
  if p_action='review' then return jsonb_build_object('merchant','BUYER-1123','product',item); end if;
  if p_action='approve' and p_challenge ~ '^[A-Za-z0-9_-]{43}$' then
    delete from store_mcp.grants where actor=actor_id and expires<=now();
    if (select count(*) from store_mcp.grants where actor=actor_id)>=10 then return null; end if;
    code:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
    insert into store_mcp.grants(merchant,actor,session_id,challenge,code_hash,expires)
      values(company,actor_id,sid,p_challenge,sha256(convert_to(code,'UTF8')),now()+interval '90 seconds');
    return jsonb_build_object('code',code);
  end if;
  return null;
end $$;

-- One pinned public client, resource, callback and scope. Prove possession inside
-- the database so direct PostgREST calls cannot skip verification or replay codes.
create function public.store_mcp_exchange(p_code text,p_verifier text)
returns text language plpgsql security definer set search_path='' as $$
declare token text := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
  if p_code !~ '^[a-f0-9]{64}$' or p_verifier !~ '^[A-Za-z0-9._~-]{43,128}$' then return null; end if;
  update store_mcp.grants g set token_hash=sha256(convert_to(token,'UTF8')),code_hash=null,expires=now()+interval '1 hour'
    where g.code_hash=sha256(convert_to(p_code,'UTF8')) and g.expires>now()
    and g.challenge=translate(encode(sha256(convert_to(p_verifier,'UTF8')),'base64'),'+/=','-_')
    and store_mcp.allowed(g.merchant,g.actor,g.session_id);
  if found then return token; end if;
  return null;
end $$;

create function public.store_mcp_read(p_token text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('merchant','BUYER-1123','product',store_mcp.product(g.merchant))
    from store_mcp.grants g where p_token ~ '^[a-f0-9]{64}$' and g.token_hash=sha256(convert_to(p_token,'UTF8'))
      and g.expires>now() and store_mcp.allowed(g.merchant,g.actor,g.session_id);
$$;
revoke all on all functions in schema store_mcp from public, anon, authenticated;
revoke all on function public.store_mcp_consent(text,text), public.store_mcp_exchange(text,text),
  public.store_mcp_read(text) from public, anon, authenticated;
grant execute on function public.store_mcp_consent(text,text) to authenticated;
grant execute on function public.store_mcp_exchange(text,text), public.store_mcp_read(text) to anon;
