create table public.portal_budgets(
 org uuid not null references public.organizations(id), currency text not null check(currency ~ '^[A-Z]{3}$'),
 cap bigint not null check(cap between 0 and 9007199254740991), threshold bigint check(threshold between 0 and cap),
 reviewer uuid, revision uuid not null default gen_random_uuid(),primary key(org,currency),
 check((threshold is null)=(reviewer is null)));
create table public.portal_commitments(
 org uuid not null, currency text not null, period date not null, kind text not null, ref uuid not null,
 amount bigint not null check(amount>=0),actor uuid,created_at timestamptz default now(),primary key(kind,ref));
create index portal_month_spent on public.portal_commitments(org,currency,period);
create table public.portal_reviews(
 id uuid primary key default gen_random_uuid(), org uuid not null,currency text not null,period date not null,
 kind text not null,ref uuid not null,amount bigint not null,revision uuid not null,stamp text not null,
 label text not null, link text not null, requester uuid not null, first_by uuid, final_by uuid,
 state text not null check(state in ('review','owner','cleared','declined','used','obsolete')),
 created_at timestamptz default now(),note text);
create unique index portal_one_review on public.portal_reviews(kind,ref) where state in ('review','owner','cleared');
create index portal_reviews_company on public.portal_reviews(org,period);
alter table public.portal_budgets enable row level security;
alter table public.portal_commitments enable row level security;
alter table public.portal_reviews enable row level security;
revoke all on public.portal_budgets,public.portal_commitments,public.portal_reviews from public,anon,authenticated;

create function public.portal_purchase_item(k text,i uuid) returns table(o uuid,c text,a bigint,label text,link text,stamp text,available boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if k='sourcing' then
 return query select r.org_id,q.currency::text,v.total_cents::bigint,q.code::text,'/quotes/'||q.code,
 md5(jsonb_build_array(q.rfq_id,q.quantity,q.unit_price_cents,q.shipping_cents,q.incoterm,q.supplier_id,q.valid_until,q.lead_time_days,q.notes,public.setting('deposit_pct'),(select id from public.terms_versions where status='published' and kind='general' order by published_at desc limit 1))::text),
 q.status in ('sent','viewed') and q.valid_until>now()
 from public.quotes q join public.rfqs r on r.id=q.rfq_id cross join lateral public.compute_uae_vat(public.current_legal_entity_id(now()),r.org_id,q.quantity*q.unit_price_cents+q.shipping_cents) v where q.id=i;
 elsif k='turnkey' then
 return query select p.org_id,q.currency::text,q.total_cents::bigint,p.code||' v'||q.version,'/turnkey-projects?project='||p.id,
 md5(jsonb_build_array(q.version,q.deposit_cents,q.deposit_pct,q.valid_until,q.message,(select jsonb_agg(to_jsonb(l) order by l.id) from public.tk_client_quote_lines l where l.quote_id=i))::text),
 q.status='sent' and p.status='open' and (q.valid_until is null or q.valid_until>=current_date)
 from public.tk_client_quotes q join public.tk_client_projects p on p.id=q.project_id where q.id=i;
 elsif k='brand' then
 return query select p.org_id,q.currency::text,ceil(q.total*100)::bigint,p.ref||' v'||q.rev,'/brand?project='||p.ref||'&tab=quotes',
 md5(jsonb_build_array(q.rev,q.stage_at,q.units,q.total,q.terms,q.valid_until,q.sent_by)::text),
 p.status='quoted' and q.decision is null and q.valid_until>=current_date and not exists(select from public.brand_project_offers z where z.project_id=p.id and z.rev>q.rev)
 from public.brand_project_offers q join public.brand_projects p on p.id=q.project_id where q.id=i;
 elsif k='dropship' then
 return query select s.org_id,'USD'::text,s.total_cents::bigint,s.order_number::text,'/dropship/orders/'||s.order_number,
 md5(jsonb_build_array(s.shipping_address,s.shipping_method,s.shipping_cents,s.product_cents,s.processing_cents,(select jsonb_agg(to_jsonb(l) order by l.id) from public.store_order_items l where l.store_order_id=i))::text),
 s.payment_state='unpaid' and s.cancelled_at is null from public.store_orders s where s.id=i;
 end if;
end $$;
revoke all on function public.portal_purchase_item(text,uuid) from public,anon,authenticated;

create function public.portal_budget_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare k text:=tg_argv[0]; i uuid; x record; b public.portal_budgets; r public.portal_reviews;
 m date:=date_trunc('month',now() at time zone 'UTC')::date; amt bigint; cur text; orgcheck uuid;
begin
 if k='sourcing' then i:=new.quote_id; amt:=new.total_cents; cur:=new.currency; orgcheck:=new.org_id;
 elsif k='turnkey' then i:=new.id; amt:=new.total_cents; cur:=new.currency;
 elsif k='brand' then i:=new.id; amt:=ceil(new.total*100);cur:=new.currency;
 else i:=new.store_order_id; amt:=new.charged_cents;cur:='USD';orgcheck:=new.org_id; end if;
 if k='turnkey' then select org_id into orgcheck from public.tk_client_projects where id=new.project_id;
 elsif k='brand' then select org_id into orgcheck from public.brand_projects where id=new.project_id; end if;
 if not exists(select from public.portal_budgets where org=orgcheck and currency=cur) then return new;end if;
 select * into strict x from public.portal_purchase_item(k,i);
 select * into b from public.portal_budgets where org=orgcheck and currency=cur for update;
 if not found then raise exception 'Budget unavailable'; end if;
 if amt is distinct from x.a or cur is distinct from x.c or (orgcheck is not null and x.o is distinct from orgcheck) then raise exception 'Purchase changed';end if;
 if (select coalesce(sum(amount),0) from public.portal_commitments where org=x.o and currency=x.c and period=m)+amt>b.cap then raise exception 'Monthly budget exceeded';end if;
 if b.threshold is not null and amt>=b.threshold then
 select * into r from public.portal_reviews where kind=k and ref=i and state='cleared' and period=m and org=x.o and currency=x.c and revision=b.revision and amount=amt and stamp=x.stamp for update;
 if r.id is null or r.first_by is not distinct from r.final_by
 or not exists(select from public.org_members where org_id=x.o and user_id=r.first_by and member_role in ('buyer','owner'))
 or not exists(select from public.org_members where org_id=x.o and user_id=r.final_by and member_role='owner') then raise exception 'Two approvals required';end if;
 update public.portal_reviews set state='used' where id=r.id;
 end if;
 insert into public.portal_commitments(org,currency,period,kind,ref,amount,actor) values(x.o,x.c,m,k,i,amt,auth.uid());
 return new;
end $$;
revoke all on function public.portal_budget_guard() from public,anon,authenticated;
create trigger portal_sourcing_budget before insert on public.orders for each row when(new.quote_id is not null) execute function public.portal_budget_guard('sourcing');
create trigger portal_brand_budget before update of decision on public.brand_project_offers for each row when(new.decision='accepted' and old.decision is distinct from new.decision) execute function public.portal_budget_guard('brand');
create trigger portal_turnkey_budget before update of status on public.tk_client_quotes for each row when(new.status='accepted' and old.status is distinct from new.status) execute function public.portal_budget_guard('turnkey');
create trigger portal_dropship_budget before update of charged_at on public.dropship_order_intake for each row when(new.charged_at is not null and old.charged_at is null) execute function public.portal_budget_guard('dropship');
create function public.portal_budget(action_name text,params jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare o uuid; u uuid:=auth.uid(); role_name text; k text:=params->>'kind'; i uuid:=(params->>'ref')::uuid;
 m date:=date_trunc('month',now() at time zone 'UTC')::date; x record; b public.portal_budgets; r public.portal_reviews;
 reviewer_id uuid; spent numeric; needed boolean; next_state text; target uuid; reason text; sig text;
begin
 if u is null then raise exception 'Login required'; end if;
 if action_name in ('dashboard','save') then o:=(params->>'org')::uuid;
 else select * into strict x from public.portal_purchase_item(k,i);o:=x.o; end if;
 select member_role into strict role_name from public.org_members where org_id=o and user_id=u for share;
 if action_name='dashboard' then
 return jsonb_build_object('period',m,'owner',role_name='owner',
 'reviewers',case when role_name='owner' then (select coalesce(jsonb_agg(jsonb_build_object('id',a.user_id,'name',coalesce(nullif(p.full_name,''),p.email,'Member'))),'[]') from public.org_members a left join public.profiles p on p.id=a.user_id where a.org_id=o and a.member_role in ('buyer','owner') and exists(select from public.org_members f where f.org_id=o and f.member_role='owner' and f.user_id<>a.user_id)) else '[]'::jsonb end,
 'rules',(select coalesce(jsonb_agg(jsonb_build_object('currency',z.currency,'cap',z.cap,'threshold',z.threshold,'reviewer',z.reviewer,'revision',z.revision,
 'spent',(select coalesce(sum(amount),0) from public.portal_commitments where org=o and period=m and currency=z.currency)) order by z.currency),'[]') from public.portal_budgets z where z.org=o),
 'items',(select coalesce(jsonb_agg(j order by j.created_at desc),'[]') from (select a.kind,a.label,a.link,a.state,a.amount,a.currency,a.created_at,a.note from public.portal_reviews a where a.org=o and a.period=m and (role_name='owner' or a.requester=u or exists(select from public.portal_budgets z where z.org=o and z.currency=a.currency and z.reviewer=u)) order by created_at desc limit 100)j));
 end if;
 if action_name='save' then
 if role_name<>'owner' then raise exception 'Owner only';end if;
 reviewer_id:=(params->>'reviewer')::uuid;
 if reviewer_id is not null and (not exists(select from public.org_members where org_id=o and user_id=reviewer_id and member_role in ('buyer','owner')) or not exists(select from public.org_members where org_id=o and user_id<>reviewer_id and member_role='owner')) then raise exception 'Separate reviewer required';end if;
 perform pg_advisory_xact_lock(hashtextextended(o::text,728));
 select * into b from public.portal_budgets where org=o and currency=params->>'currency' for update;
 if b.revision is distinct from (params->>'revision')::uuid then raise exception 'Refresh budget';end if;
 insert into public.portal_budgets(org,currency,cap,threshold,reviewer) values(o,params->>'currency',(params->>'cap')::bigint,(params->>'threshold')::bigint,reviewer_id)
 on conflict(org,currency) do update set cap=excluded.cap,threshold=excluded.threshold,reviewer=excluded.reviewer,revision=gen_random_uuid();
 update public.portal_reviews set state='obsolete' where org=o and currency=params->>'currency' and state in ('review','owner','cleared');
 perform public.write_audit('customer.budget','organization',o::text,jsonb_build_object('org',o,'currency',params->>'currency','cap',params->>'cap','threshold',params->>'threshold','reviewer',reviewer_id));
 return '{"ok":true}';
 end if;
 select * into b from public.portal_budgets where org=o and currency=x.c for update;
 if not found or x.available is not true then return '{"active":false}';end if;
 select coalesce(sum(amount),0) into spent from public.portal_commitments where org=o and currency=x.c and period=m;
 needed:=b.threshold is not null and x.a>=b.threshold;
 select * into r from public.portal_reviews where kind=k and ref=i and state in ('review','owner','cleared') for update;
 if r.id is not null and (r.stamp<>x.stamp or r.revision<>b.revision or r.period<>m or r.amount<>x.a or (r.final_by is not null and not exists(select from public.org_members where org_id=o and user_id=r.final_by and member_role='owner'))) then
 r.id:=null;r.state:=null;
 end if;
 sig:=md5(jsonb_build_array(b.revision,m,x.stamp,x.a,r.id,r.state)::text);
 if action_name='check' then return jsonb_build_object('active',true,'signature',sig,'amount',x.a,'currency',x.c,'remaining',b.cap-spent,'needed',needed,'stage',r.state,'reviewer',u=b.reviewer,'owner',role_name='owner' and u<>b.reviewer);end if;
 if needed is not true or sig is distinct from params->>'signature' then raise exception 'Refresh purchase';end if;
 if action_name='request' and r.id is null then
 update public.portal_reviews set state='obsolete' where kind=k and ref=i and state in ('review','owner','cleared');
 insert into public.portal_reviews(org,currency,period,kind,ref,amount,revision,stamp,label,link,requester,state)
 values(o,x.c,m,k,i,x.a,b.revision,x.stamp,x.label,x.link,u,'review') returning * into r;
 target:=b.reviewer;
 elsif action_name='first' and r.state='review' and b.reviewer=u and role_name in ('buyer','owner') then
 update public.portal_reviews set state='owner',first_by=u where id=r.id;
 insert into public.notifications(user_id,title,body,link) select user_id,'Final purchase review needed',x.label,x.link from public.org_members where org_id=o and member_role='owner' and user_id<>u;
 elsif action_name='final' and r.state='owner' and role_name='owner' and r.first_by<>u and exists(select from public.org_members where org_id=o and user_id=r.first_by and member_role in ('buyer','owner')) then
 update public.portal_reviews set state='cleared',final_by=u where id=r.id;
 target:=r.requester;
 elsif action_name='decline' and r.state in ('review','owner','cleared') and (role_name='owner' or (b.reviewer=u and r.state='review')) then
 reason:=nullif(trim(params->>'note'),'');if reason is null or length(reason)>500 then raise exception 'Reason required'; end if;
 update public.portal_reviews set state='declined',note=reason where id=r.id;
 target:=r.requester;
 else raise exception 'Invalid decision';end if;
 if action_name<>'decline' and x.a+spent>b.cap then raise exception 'Over budget';end if;
 if target is not null then insert into public.notifications(user_id,title,body,link) values(target,case action_name when 'request' then 'First purchase review needed' when 'final' then 'Purchase cleared' else 'Purchase declined' end,x.label,x.link);end if;
 perform public.write_audit('customer.review.'||action_name,'portal_reviews',r.id::text,jsonb_build_object('org',o,'kind',k,'ref',i));
 return '{"ok":true}';
end $$;
revoke all on function public.portal_budget(text,jsonb) from public,anon;
grant execute on function public.portal_budget(text,jsonb) to authenticated;