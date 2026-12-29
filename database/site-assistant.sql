-- Separate from the original read-only store_mcp pilot. One grant per site and session.
begin;
create table public.ds_site_grants (
 id uuid primary key default gen_random_uuid(),
 site uuid not null references public.ds_sites(id) on delete cascade,
 actor uuid not null,
 sid uuid not null,
 client text not null check(client in ('ChatGPT','Claude')),
 challenge text not null,
 code_hash bytea unique,
 token_hash bytea unique,
 expires timestamptz not null,
 check ((code_hash is null) <> (token_hash is null))
);
create index ds_site_grants_actor on public.ds_site_grants(actor,site);
create table public.ds_site_proposals (
 id uuid primary key default gen_random_uuid(),
 grant_id uuid not null references public.ds_site_grants(id) on delete cascade,
 previous jsonb not null,
 proposed jsonb not null,
 expires timestamptz not null
);
create index ds_site_proposals_grant on public.ds_site_proposals(grant_id);
alter table public.ds_site_grants enable row level security;
alter table public.ds_site_proposals enable row level security;
revoke all on public.ds_site_grants, public.ds_site_proposals from public,anon,authenticated;

create function public.ds_site_allowed(target uuid, actor uuid, sid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select public.dropship_feature_on('stores') is true and exists (
   select from public.ds_sites a join public.organizations o on o.id=a.org_id
   join public.org_members m on m.org_id=o.id and m.user_id=actor and m.member_role='owner'
   join public.company_services c on c.org_id=o.id and c.service='dropship' and c.status='on'
   join auth.users u on u.id=m.user_id and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
   join auth.sessions s on s.user_id=u.id and s.id=sid and (s.not_after is null or s.not_after>now())
   where a.id=target and a.revoked_at is null and o.kyc_status='verified'
     and o.archived_at is null and (o.kyc_valid_until is null or o.kyc_valid_until>=current_date)
     and public.ds_team_role(o.id,u.id)='owner' and not public.user_is_staff(u.id)
     and not exists(select from public.user_roles where user_id=u.id and role_code='supplier')
     and not exists(select from public.suppliers where user_id=u.id)
     and (s.aal='aal2' or not exists(select from auth.mfa_factors where user_id=u.id and status='verified'))
 );
$$;
revoke all on function public.ds_site_allowed(uuid,uuid,uuid) from public,anon,authenticated;

-- Only the signed-in owner can authorize, inspect, approve, dismiss or revoke.
create function public.ds_site_owner(op text, target uuid, payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); session_key uuid:=(auth.jwt()->>'session_id')::uuid;
 s public.ds_sites; g public.ds_site_grants; d public.ds_site_proposals;
 secret text; current_item jsonb;
begin
 select * into s from public.ds_sites where id=target and org_id=public.ds_org_read()
   and revoked_at is null for update;
 if not found or uid is null or public.ds_team_role(s.org_id,uid) is distinct from 'owner'
 then return null; end if;
 if op='disconnect' then
   delete from public.ds_site_grants where site=target and actor=uid;
   perform public.write_audit('ds_site.disconnect_ai','ds_sites',target::text,null);
   return jsonb_build_object('disconnected',true);
 end if;
 if not public.ds_site_allowed(target,uid,session_key) then return null; end if;
 if op='authorize' then
   if (payload->>'client' in ('ChatGPT','Claude') and payload->>'challenge' ~ '^[A-Za-z0-9_-]{43}$') is not true
     then return null; end if;
   delete from public.ds_site_grants where actor=uid and expires<=now();
   if (select count(*) from public.ds_site_grants where actor=uid and site=target)>=10 then return null; end if;
   secret:=encode(extensions.gen_random_bytes(32),'hex');
   insert into public.ds_site_grants(site,actor,sid,client,challenge,code_hash,expires)
   values(target,uid,session_key,payload->>'client',payload->>'challenge',sha256(convert_to(secret,'UTF8')),now()+interval '90 seconds');
   perform public.write_audit('ds_site.authorize_ai','ds_sites',target::text,jsonb_build_object('client',payload->>'client'));
   return jsonb_build_object('code',secret);
 end if;
 select * into d from public.ds_site_proposals where id=(payload->>'id')::uuid and expires>now() for update;
 if not found then return null; end if;
 select * into g from public.ds_site_grants where id=d.grant_id and site=target and actor=uid and expires>now();
 if not found or not public.ds_site_allowed(target,uid,g.sid) then return null; end if;
 if op='dismiss' then
   delete from public.ds_site_proposals where id=d.id;
   return jsonb_build_object('dismissed',true);
 end if;
 select item||jsonb_build_object('visible',shown) into current_item from public.ds_site_rows(s)
 where item->>'id'=d.proposed->>'id';
 if current_item is distinct from d.previous then return null; end if;
 if op='review' then
   return jsonb_build_object('site',s.name,'country',s.country,'client',g.client,
     'before',current_item,'after',d.proposed,'expires',d.expires);
 elsif op='approve' then
   perform public.ds_site_manage('item',target,d.proposed);
   delete from public.ds_site_proposals where id=d.id;
   perform public.write_audit('ds_site.approve_ai','ds_sites',target::text,
     jsonb_build_object('client',g.client,'change',d.proposed,'proposal',d.id));
   return jsonb_build_object('approved',true);
 end if;
 return null;
end $$;
revoke all on function public.ds_site_owner(text,uuid,jsonb) from public,anon;
grant execute on function public.ds_site_owner(text,uuid,jsonb) to authenticated;

create function public.ds_site_exchange(code text, verifier text, app text)
returns text language plpgsql security definer set search_path='' as $$
declare secret text:=encode(extensions.gen_random_bytes(32),'hex');
begin
 if (code ~ '^[a-f0-9]{64}$' and verifier ~ '^[a-zA-Z0-9._~-]{43,128}$') is not true then return null; end if;
 update public.ds_site_grants g set token_hash=sha256(convert_to(secret,'UTF8')),code_hash=null,expires=now()+interval '1 hour'
  where g.code_hash=sha256(convert_to(code,'UTF8')) and g.expires>now() and g.client=app
    and g.challenge=translate(encode(sha256(convert_to(verifier,'UTF8')),'base64'),'+/=','-_')
    and public.ds_site_allowed(g.site,g.actor,g.sid);
 if found then return secret; end if;
 return null;
end $$;
revoke all on function public.ds_site_exchange(text,text,text) from public;
grant execute on function public.ds_site_exchange(text,text,text) to anon,authenticated;

-- No access to site credentials, other stores, publication, payments or approval.
create function public.ds_site_assist(bearer text, op text, payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 g public.ds_site_grants; s public.ds_sites; current_item jsonb; change jsonb; proposal uuid;
 info jsonb; until_time timestamptz;
begin
 if (bearer ~ '^[0-9a-f]{64}$') is not true then return null; end if;
 select * into g from public.ds_site_grants where token_hash=sha256(convert_to(bearer,'UTF8')) and expires>now();
 if not found or not public.ds_site_allowed(g.site,g.actor,g.sid) then return null; end if;
 select * into s from public.ds_sites where id=g.site and revoked_at is null;
 if not found then return null; end if;
 info:=jsonb_build_object('site',s.name,'country',s.country,'currency','USD','checkoutEnabled',false);
 if op='whoami' then return info; end if;
 if op='list_products' then
   return info||jsonb_build_object('products',coalesce((select jsonb_agg(item||jsonb_build_object('visible',shown) order by pid)
    from public.ds_site_rows(s)),'[]'::jsonb));
 end if;
 if op is distinct from 'propose_product_change' or jsonb_typeof(payload) is distinct from 'object'
 then return null; end if;
 if payload - array['id','visible','priceCents'] <> '{}'::jsonb
   or (payload->>'id' ~ '^[a-f0-9]{32}$') is not true
   or not (payload ? 'visible' or payload ? 'priceCents')
   or (payload ? 'visible' and jsonb_typeof(payload->'visible')<>'boolean')
   or (payload ? 'priceCents' and (jsonb_typeof(payload->'priceCents')<>'number' or payload->>'priceCents' !~ '^[1-9][0-9]{0,7}$'))
 then return null; end if;
 perform 1 from public.ds_site_grants where id=g.id for update;
 if not found then return null; end if;
 select item||jsonb_build_object('visible',shown) into current_item from public.ds_site_rows(s)
 where item->>'id'=payload->>'id';
 if not found then return null; end if;
 change:=jsonb_build_object('id',current_item->'id','visible',current_item->'visible','priceCents',current_item->'priceCents')||payload;
 if current_item @> change then return null; end if;
 delete from public.ds_site_proposals where grant_id=g.id and expires<=now();
 if (select count(*) from public.ds_site_proposals where grant_id=g.id)>=25 then return null; end if;
 until_time:=least(g.expires,now()+interval '15 minutes');
 insert into public.ds_site_proposals(grant_id,previous,proposed,expires) values(g.id,current_item,change,until_time) returning id into proposal;
 return info||jsonb_build_object('proposal',proposal,'target',g.site,'before',current_item,'after',change,'expires',until_time);
end $$;
revoke all on function public.ds_site_assist(text,text,jsonb) from public;
grant execute on function public.ds_site_assist(text,text,jsonb) to anon,authenticated;
commit;
