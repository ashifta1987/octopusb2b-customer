alter table public.portal_alert_preferences
 add column deadline_email boolean not null default false,
 add column review_email boolean not null default false,
 add column escalation_email boolean not null default false;

create table public.portal_mail_jobs(
 event_id uuid primary key default gen_random_uuid(), kind text not null, ref uuid not null,
 org uuid not null, recipient uuid, dedupe text not null unique, queued timestamptz not null default now()
);
alter table public.portal_mail_jobs enable row level security;
revoke all on public.portal_mail_jobs from public,anon,authenticated;
create index portal_mail_recent on public.portal_mail_jobs(org,queued);

create function public.portal_invite_email(p_email text,p_role text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o uuid:=public.ds12_settings_org(true); res jsonb; i uuid; e uuid;
begin
 if auth.uid() is null or public.user_is_staff(auth.uid()) or not exists(select from public.org_members where org_id=o and user_id=auth.uid() and public.ds_team_role(o,auth.uid())='owner') then raise exception 'Owner required'; end if;
 if p_email is null or p_email ~ '[,;<>]' or p_role is null then raise exception 'Invalid invite';end if;
 perform pg_advisory_xact_lock(hashtextextended(o::text,172));
 if (select count(*) from public.portal_mail_jobs where org=o and kind='invitation' and queued>now()-interval '1 hour')>=20 then raise exception 'Invitation rate limit';end if;
 res:=public.ds_team_invite(p_email,p_role);
 i:=(res->>'invite_id')::uuid;
 insert into public.portal_mail_jobs(kind,ref,org,dedupe) values('invitation',i,o,'invite:'||i) returning event_id into e;
 insert into public.outbox_events(id,event_type,aggregate_type,aggregate_id,payload) values(e,'customer.mail','portal_mail',i,'{}');
 return res;
end $$;
revoke all on function public.portal_invite_email(text,text) from public,anon;
grant execute on function public.portal_invite_email(text,text) to authenticated;

create view public.portal_mail_due with(security_invoker=true) as
with due as (
 select 'quote'::text kind,q.id ref,r.org_id org,q.valid_until::text rev,null::uuid assignee
 from public.quotes q join public.rfqs r on r.id=q.rfq_id
 where q.status in ('sent','viewed') and q.valid_until>now() and q.valid_until<=now()+interval '48 hours'
 union all
 select case when e.eta<(now() at time zone 'UTC')::date then 'overdue' else 'production' end,b.id,b.org_id,e.eta::text,null::uuid
 from public.brand_projects b join public.private_pools p on p.brand_project_id=b.id and p.merchant_id=b.org_id
 cross join lateral (select * from public.brand_run_events where pool_id=p.id order by seq desc limit 1)e
 where b.status='production' and p.status in ('in_production','stocked') and e.completed<p.agreed_qty
 and e.eta between (now() at time zone 'UTC')::date-7 and (now() at time zone 'UTC')::date+3
 union all
 select case when a.created_at<=now()-interval '48 hours' then 'escalation' else 'review' end,
 a.id,a.org_id,'sourcing',null::uuid from public.customer_purchase_requests a join public.quotes q on q.id=a.quote_id
 where a.status='pending' and q.status in ('sent','viewed') and q.valid_until>now() and a.created_at<=now()-interval '24 hours'
 union all
 select case when a.created_at<=now()-interval '48 hours' then 'escalation' else 'review' end,
 a.id,a.org,a.state,case when a.state='review' and a.created_at>now()-interval '48 hours' then z.reviewer end
 from public.portal_reviews a join public.portal_budgets z on z.org=a.org and z.currency=a.currency and z.revision=a.revision
 cross join lateral public.portal_purchase_item(a.kind,a.ref) item
 where a.period=date_trunc('month',now() at time zone 'UTC')::date and a.state in ('review','owner')
 and item.available and item.stamp=a.stamp and item.a=a.amount and a.created_at<=now()-interval '24 hours'
)
select d.kind,d.ref,d.org,m.user_id recipient,d.kind||':'||d.ref||':'||d.rev||':'||m.user_id dedupe
from due d join public.org_members m on m.org_id=d.org
join public.portal_alert_preferences p on p.user_id=m.user_id
where (case when d.assignee is null then m.member_role='owner' else m.user_id=d.assignee and m.member_role in ('buyer','owner') end)
and (case when d.kind='escalation' then p.escalation_email when d.kind='review' then p.review_email else p.deadline_email end);
revoke all on public.portal_mail_due from public,anon,authenticated;

create function public.portal_mail_schedule() returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 with added as (
 insert into public.portal_mail_jobs(kind,ref,org,recipient,dedupe)
 select d.kind,d.ref,d.org,d.recipient,d.dedupe from public.portal_mail_due d
 where not exists(select from public.portal_mail_jobs j where j.dedupe=d.dedupe)
 order by d.dedupe limit 100 on conflict(dedupe) do nothing returning event_id,ref
 ) insert into public.outbox_events(id,event_type,aggregate_type,aggregate_id,payload)
 select event_id,'customer.mail','portal_mail',ref,'{}'::jsonb from added;
 get diagnostics n=row_count;return n;
end $$;
revoke all on function public.portal_mail_schedule() from public,anon,authenticated;

create function public.portal_mail_resolve(p_event uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare job public.portal_mail_jobs; address text;
begin
 select * into job from public.portal_mail_jobs where event_id=p_event and queued>now()-interval '23 hours';
 if not found then return null;end if;
 if job.kind='invitation' then
 select i.email into address from public.dropship_team_invites i
 join public.org_members m on m.org_id=i.org_id and m.user_id=i.sent_by
 where i.id=job.ref and i.org_id=job.org and i.status='pending' and i.expires_at>now() and public.ds_team_role(i.org_id,i.sent_by)='owner';
 else
 select a.email into address from public.portal_mail_due d join auth.users a on a.id=d.recipient
 join public.profiles p on p.id=a.id and p.active is true
 where d.dedupe=job.dedupe and d.org=job.org and a.email_confirmed_at is not null and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now());
 end if;
 if address is null then return null;end if;
 return jsonb_build_object('kind',job.kind,'recipient',address);
end $$;
revoke all on function public.portal_mail_resolve(uuid) from public,anon,authenticated;
grant execute on function public.portal_mail_resolve(uuid) to service_role;
select cron.schedule('customer-portal-mail','7,37 * * * *','select public.portal_mail_schedule()');