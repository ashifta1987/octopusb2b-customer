create table public.customer_purchase_limits (
 org_id uuid not null, employee uuid not null, currency text not null check(currency ~ '^[A-Z]{3}$'),
 cents bigint not null check(cents between 0 and 9007199254740991),
 primary key(org_id,employee), foreign key(org_id,employee) references public.org_members(org_id,user_id) on delete cascade
);
create table public.customer_purchase_requests (
 id uuid primary key default gen_random_uuid(), org_id uuid not null references public.organizations(id),
 quote_id uuid not null references public.quotes(id), employee uuid not null,
 amount bigint not null, currency text not null, fingerprint jsonb not null,
 status text not null check(status in ('pending','approved','declined','authorized','superseded')),
 created_at timestamptz not null default now(), decided_by uuid, decided_at timestamptz, note text, order_code text
);
create unique index customer_purchase_pending on public.customer_purchase_requests(quote_id) where status='pending';
create index customer_purchase_queue on public.customer_purchase_requests(org_id,created_at desc);
alter table public.customer_purchase_limits enable row level security;
alter table public.customer_purchase_requests enable row level security;
revoke all on public.customer_purchase_limits, public.customer_purchase_requests from public,anon,authenticated;

create function public.customer_purchase(p_action text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); o uuid; role_name text; employee_id uuid; cap public.customer_purchase_limits%rowtype;
 q public.quotes%rowtype; req public.customer_purchase_requests%rowtype; t uuid; entity uuid;
 total bigint; tax bigint; pct int; stamp jsonb; direct boolean; result jsonb; request_id uuid;
begin
 if u is null then raise exception 'Sign in required'; end if;
 if p_action in ('queue','limit') then
   o:=(p_input->>'org')::uuid;
 else
   select * into strict q from public.quotes where id=(p_input->>'quote')::uuid for update;
   select org_id into strict o from public.rfqs where id=q.rfq_id for update;
 end if;
 select member_role into strict role_name from public.org_members where org_id=o and user_id=u for share;
 if p_action='queue' then
   return jsonb_build_object('role',role_name,'members',(
    select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(p.full_name,''),p.email,'Buyer'),'currency',l.currency,'cents',l.cents)),'[]')
    from public.org_members m left join public.profiles p on p.id=m.user_id
    left join public.customer_purchase_limits l on l.org_id=o and l.employee=m.user_id
    where m.org_id=o and m.member_role='buyer' and (role_name='owner' or m.user_id=u)),
    'items',(select coalesce(jsonb_agg(x order by x.pending desc,x.created_at desc),'[]') from (
      select r.id,r.quote_id,r.created_at,r.currency,r.amount,r.note,r.order_code,b.code,
       coalesce(nullif(p.full_name,''),p.email,'Member') as person,
       case when r.status='pending' and (b.status not in ('viewed','sent') or b.valid_until<=now()) then 'inactive' else r.status end as status,
       (r.status='pending' and b.status in ('viewed','sent') and b.valid_until>now()) as pending
      from public.customer_purchase_requests r join public.quotes b on b.id=r.quote_id left join public.profiles p on p.id=r.employee
      where r.org_id=o and (role_name='owner' or r.employee=u)
      order by pending desc,r.created_at desc limit 100)x));
 end if;
 if p_action='limit' then
   employee_id:=(p_input->>'employee')::uuid;
   if role_name<>'owner' or employee_id=u then raise exception 'Owner required'; end if;
   perform 1 from public.org_members where org_id=o and user_id=employee_id and member_role='buyer' for update;
   if not found then raise exception 'Buyer required'; end if;
   insert into public.customer_purchase_limits values(o,employee_id,p_input->>'currency',(p_input->>'cents')::bigint)
   on conflict(org_id,employee) do update set currency=excluded.currency,cents=excluded.cents;
   perform public.write_audit('customer.purchase_limit','org_members',employee_id::text,jsonb_build_object('org_id',o,'currency',p_input->>'currency','cents',p_input->>'cents'));
   return '{"ok":true}';
 end if;
 select * into req from public.customer_purchase_requests where quote_id=q.id and status='pending' for update;
 if p_action='decline' then
   if role_name<>'owner' or req.id is null or req.employee=u or req.id is distinct from (p_input->>'request')::uuid or nullif(trim(p_input->>'note'),'') is null then raise exception 'Invalid decision'; end if;
   update public.customer_purchase_requests set status='declined',decided_at=now(),decided_by=u,note=left(trim(p_input->>'note'),500) where id=req.id;
   insert into public.notifications(user_id,title,body,link) values(req.employee,'Purchase request declined',q.code,'/orders/approvals');
   return '{"ok":true}';
 end if;
 if q.status not in ('sent','viewed') or q.valid_until is null or q.valid_until<=now() or q.shipping_cents is null then raise exception 'Quote unavailable'; end if;
 select id into strict t from public.terms_versions where status='published' and kind='general' order by published_at desc limit 1;
 entity:=public.current_legal_entity_id(now());
 pct:=coalesce(public.setting('deposit_pct')::text::int,30);
 select total_cents,vat_cents into strict total,tax from public.compute_uae_vat(entity,o,q.unit_price_cents*q.quantity+q.shipping_cents);
 if total is null or total<0 or q.currency is null then raise exception 'Amount unavailable'; end if;
 stamp:=jsonb_build_object('total',total,'vat',tax,'currency',q.currency,'terms',t,'entity',entity,'rate',pct,'qty',q.quantity,'unit',q.unit_price_cents,'shipping',q.shipping_cents,'incoterm',q.incoterm,'supplier',q.supplier_id,'valid',q.valid_until,'lead',q.lead_time_days);
 select * into cap from public.customer_purchase_limits where org_id=o and employee=u for share;
 direct:=role_name='owner' or (role_name='buyer' and coalesce(cap.cents>0 and cap.currency=q.currency and total<=cap.cents,false) and req.id is null);
 if p_action='check' then
   return jsonb_build_object('role',role_name,'direct',direct,'pending',req.id,'stamp',md5(stamp::text),'total',total,'terms',t,'currency',q.currency,'rate',pct,'vat',tax);
 end if;
 if p_action<>'legacy' and (p_input->>'stamp' is distinct from md5(stamp::text) or (p_input->>'pending')::uuid is distinct from req.id) then raise exception 'Review changed'; end if;
 if p_action='request' then
   if direct or req.id is not null or not exists(select from public.org_members where org_id=o and member_role='owner' and user_id<>u) then raise exception 'Owner review unavailable'; end if;
   insert into public.customer_purchase_requests(org_id,quote_id,employee,amount,currency,fingerprint,status) values(o,q.id,u,total,q.currency,stamp,'pending');
   insert into public.notifications(user_id,title,body,link) select user_id,'Purchase approval requested',q.code,'/orders/approvals' from public.org_members where org_id=o and member_role='owner';
   return '{"ok":true}';
 end if;
 if p_action is null or p_action not in ('order','legacy') or not direct or (p_input->>'terms')::uuid is distinct from t then raise exception 'Authorization required'; end if;
 if req.id is not null and (p_action='legacy' or req.employee=u or req.fingerprint is distinct from stamp or not exists(select from public.org_members where org_id=o and user_id=req.employee)) then raise exception 'Decline the stale request before ordering'; end if;
 result:=public.core_approve_quote(o,q.id,t,null);
 if (result->>'total_cents')::bigint is distinct from total or result->>'currency' is distinct from q.currency then raise exception 'Amount changed'; end if;
 if req.id is not null then
   update public.customer_purchase_requests set status='approved',decided_by=u,decided_at=now(),order_code=result->>'order_code' where id=req.id;
   insert into public.notifications(user_id,title,body,link) values(req.employee,'Purchase approved',q.code,'/orders/approvals');
 else
   insert into public.customer_purchase_requests(org_id,quote_id,employee,amount,currency,fingerprint,status,decided_by,decided_at,order_code) values(o,q.id,u,total,q.currency,stamp,'authorized',u,now(),result->>'order_code');
 end if;
 return result;
end $$;
revoke all on function public.customer_purchase(text,jsonb) from public,anon;
grant execute on function public.customer_purchase(text,jsonb) to authenticated;
create or replace function public.approve_quote(p_quote uuid,p_terms_version uuid default null)
returns jsonb language sql security definer set search_path='' as $$
 select public.customer_purchase('legacy',jsonb_build_object('quote',p_quote,'terms',coalesce(p_terms_version,(select id from public.terms_versions where status='published' and kind='general' order by published_at desc limit 1))));
$$;