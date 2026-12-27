-- Apply only to the test database. No live inventory, wallet, order or payment access.
create schema merchant_sandbox;
revoke all on schema merchant_sandbox from public,anon,authenticated;
-- This preview is explicitly opt-in. No signup or grant through the Data API.
create table merchant_sandbox.pilots (merchant uuid primary key references public.organizations(id) on delete cascade);
alter table merchant_sandbox.pilots enable row level security;
revoke all on merchant_sandbox.pilots from public,anon,authenticated;
create table merchant_sandbox.connections (
  merchant uuid primary key references public.organizations(id) on delete cascade,
  revision integer not null check(revision>0),
  sealed text not null check(length(sealed) between 40 and 65536),
  changed_at timestamptz not null default now()
);
alter table merchant_sandbox.connections enable row level security;
revoke all on merchant_sandbox.connections from public,anon,authenticated;

-- The company is derived from the session. Only encrypted, revision-bound envelopes
-- cross this boundary. No raw tokens, client credentials or gateway URLs in SQL.
create function public.ds_payment_sandbox(p_revision integer default null,p_sealed text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  company uuid;
  v_sid uuid:=(auth.jwt()->>'session_id')::uuid;
  row_data merchant_sandbox.connections;
begin
  if actor is null or v_sid is null or (select count(*) from public.my_org_ids())<>1 then return null; end if;
  company:=public.ds_org_read();
  if not exists (
    select 1 from public.organizations o
    join merchant_sandbox.pilots pilot on pilot.merchant=o.id
    join public.org_members m on m.org_id=o.id and m.user_id=actor and m.member_role='owner'
    join public.company_services c on c.org_id=o.id and c.service='dropship' and c.status='on'
    join auth.sessions s on s.user_id=actor and s.id=v_sid and (s.not_after is null or s.not_after>now())
    join auth.users u on u.id=actor and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
    where o.id=company and o.kyc_status='verified' and o.archived_at is null
      and (o.kyc_valid_until is null or o.kyc_valid_until>=current_date)
      and public.ds_team_role(company,actor)='owner' and not public.user_is_staff(actor)
      and not exists(select from public.suppliers where user_id=actor)
      and not exists(select from public.user_roles where user_id=actor and role_code='supplier')
      and (not exists(select from auth.mfa_factors where user_id=actor and status='verified')
        or (s.aal='aal2' and auth.jwt()->>'aal'='aal2'))
  ) then return null; end if;
  if p_revision is null and p_sealed is null then
    select * into row_data from merchant_sandbox.connections where merchant=company;
  elsif p_revision=0 and p_sealed is not null then
    insert into merchant_sandbox.connections(merchant,revision,sealed)
      values(company,1,p_sealed) on conflict do nothing returning * into row_data;
    if not found then return null; end if;
  elsif p_revision>0 and p_sealed is not null then
    update merchant_sandbox.connections set sealed=p_sealed,revision=revision+1,changed_at=now()
    where merchant=company and revision=p_revision returning * into row_data;
    if not found then return null; end if;
  else return null;
  end if;
  return jsonb_build_object('merchant',company,'revision',coalesce(row_data.revision,0),'sealed',row_data.sealed);
end $$;
revoke all on function public.ds_payment_sandbox(integer,text) from public,anon;
grant execute on function public.ds_payment_sandbox(integer,text) to authenticated;
