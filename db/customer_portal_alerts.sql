create table public.portal_alert_reads (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 item text not null check(length(item)<=40),
 read_at timestamptz not null default now(), primary key(user_id,item)
);
create table public.portal_alert_preferences (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 personal boolean not null default true, company boolean not null default true, support boolean not null default true
);
alter table public.portal_alert_reads enable row level security;
alter table public.portal_alert_preferences enable row level security;
revoke all on public.portal_alert_reads, public.portal_alert_preferences from anon,authenticated,public;
grant select,insert on public.portal_alert_reads to authenticated;
grant select,insert,update on public.portal_alert_preferences to authenticated;
create policy own_reads on public.portal_alert_reads for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy own_preferences on public.portal_alert_preferences for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create view public.portal_alerts with(security_invoker=true) as
select 'n:'||n.id as item,case when n.user_id is null then 'company' else 'personal' end as kind,
 n.title,n.body,n.link,n.created_at,n.service::text,coalesce(n.read_at,r.read_at) as read_at
from public.notifications n left join public.portal_alert_reads r on r.item='n:'||n.id and r.user_id=(select auth.uid())
where n.user_id=(select auth.uid()) or (n.user_id is null and n.org_id in (select public.my_org_ids()))
union all
select 'm:'||m.id,'support','Support replied · '||t.code,t.subject,'/support/'||t.id,m.created_at,'support',r.read_at
from public.ticket_messages m join public.tickets t on t.id=m.ticket_id and t.org_id=m.org_id
left join public.portal_alert_reads r on r.item='m:'||m.id and r.user_id=(select auth.uid())
where m.is_staff and not m.internal and m.org_id in (select public.my_org_ids());
revoke all on public.portal_alerts from anon,public;
grant select on public.portal_alerts to authenticated;
create function public.portal_read_alerts(items text[]) returns void language plpgsql security invoker set search_path='' as $$
begin
 if cardinality(items)>100 then raise exception 'Too many alerts'; end if;
 update public.notifications set read_at=now() where user_id=(select auth.uid()) and read_at is null and ('n:'||id)=any(items);
 insert into public.portal_alert_reads(item) select a.item from public.portal_alerts a where a.item=any(items) and a.read_at is null and a.kind <> 'personal' on conflict do nothing;
end $$;
revoke all on function public.portal_read_alerts(text[]) from public,anon;
grant execute on function public.portal_read_alerts(text[]) to authenticated;
alter publication supabase_realtime add table public.portal_alert_reads,public.portal_alert_preferences;