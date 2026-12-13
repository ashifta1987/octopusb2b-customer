create table public.portal_ticket_clocks(
 ticket uuid primary key references public.tickets(id) on delete cascade,
 started timestamptz not null, response_due timestamptz not null, resolution_due timestamptz not null,
 replied timestamptz, paused timestamptz, pause_time interval not null default interval '0',
 escalated timestamptz, reason text, supervisor uuid, routed timestamptz,
 completed timestamptz, cycle int not null default 1
);
alter table public.portal_ticket_clocks enable row level security;
revoke all on public.portal_ticket_clocks from public,anon,authenticated;
create index portal_ticket_due on public.tickets(sla_due_at) where status not in ('closed','resolved') and not is_seed;

create function public.portal_sync_ticket() returns trigger language plpgsql security definer set search_path='' as $$
declare t public.tickets; c public.portal_ticket_clocks; policy public.sla_policies; due timestamptz; reopening boolean:=false;
begin
 if tg_table_name='ticket_messages' then
   select * into t from public.tickets where id=new.ticket_id for update;
 else
   t:=new;
   if tg_op='UPDATE' then reopening:=old.status in ('resolved','closed') and new.status not in ('resolved','closed');end if;
 end if;
 if t.id is null or t.is_seed then return new;end if;
 select * into policy from public.sla_policies where priority=t.priority;
 if not found then return new;end if;
 select * into c from public.portal_ticket_clocks where ticket=t.id for update;
 if not found then
   c.started:=t.created_at;c.cycle:=1;c.pause_time:=interval '0';
   select min(m.created_at) into c.replied from public.ticket_messages m where m.ticket_id=t.id and m.is_staff and not m.internal;
 end if;
 if reopening then
   c.started:=now();c.cycle:=c.cycle+1;c.pause_time:=interval '0';c.paused:=null;c.replied:=null;
   c.completed:=null;c.escalated:=null;c.reason:=null;c.supervisor:=null;c.routed:=null;
 end if;
 if tg_table_name='ticket_messages' and c.replied is null then c.replied:=new.created_at;end if;
 if t.status in ('resolved','closed') then c.completed:=coalesce(c.completed,now());end if;
 if c.paused is not null and t.status<>'waiting_customer' then
   c.pause_time:=c.pause_time+greatest(interval '0',now()-c.paused);c.paused:=null;
 elsif t.status='waiting_customer' and c.replied is not null and c.paused is null and c.completed is null then
   c.paused:=now();
 end if;
 c.response_due:=c.started+make_interval(hours=>policy.first_response_hours);
 c.resolution_due:=c.started+make_interval(hours=>policy.resolve_hours)+c.pause_time;
 due:=case when c.completed is not null or c.paused is not null then null when c.replied is null then c.response_due else c.resolution_due end;
 insert into public.portal_ticket_clocks values(t.id,c.started,c.response_due,c.resolution_due,c.replied,c.paused,c.pause_time,c.escalated,c.reason,c.supervisor,c.routed,c.completed,c.cycle)
 on conflict(ticket) do update set started=c.started,response_due=c.response_due,resolution_due=c.resolution_due,
 replied=c.replied,paused=c.paused,pause_time=c.pause_time,escalated=c.escalated,reason=c.reason,supervisor=c.supervisor,routed=c.routed,completed=c.completed,cycle=c.cycle;
 if due is distinct from t.sla_due_at then update public.tickets set sla_due_at=due where id=t.id; end if;
 return new;
end $$;
revoke all on function public.portal_sync_ticket() from public,anon,authenticated;
create trigger portal_ticket_status after insert or update of status,priority on public.tickets for each row execute function public.portal_sync_ticket();
create trigger portal_ticket_public_reply after insert on public.ticket_messages for each row when(new.is_staff and not new.internal) execute function public.portal_sync_ticket();

insert into public.portal_ticket_clocks(ticket,started,response_due,resolution_due,replied,paused)
select t.id,t.created_at,coalesce(t.sla_due_at,t.created_at+make_interval(hours=>p.first_response_hours)),
 t.created_at+make_interval(hours=>p.resolve_hours),m.first_reply,
 case when t.status='waiting_customer' and m.first_reply is not null then now() end
from public.tickets t join public.sla_policies p using(priority)
left join lateral(select min(created_at) first_reply from public.ticket_messages where ticket_id=t.id and is_staff and not internal)m on true
where not t.is_seed and t.status not in ('resolved','closed') on conflict do nothing;
update public.tickets t set sla_due_at=case when c.paused is not null then null when c.replied is null then c.response_due else c.resolution_due end
from public.portal_ticket_clocks c where c.ticket=t.id and t.sla_due_at is distinct from (case when c.paused is not null then null when c.replied is null then c.response_due else c.resolution_due end);

create function public.portal_route_ticket(p_ticket uuid,manual boolean default false) returns boolean language plpgsql security definer set search_path='' as $$
declare t public.tickets;c public.portal_ticket_clocks;chosen uuid;why text;
begin
 select * into t from public.tickets where id=p_ticket for update;
 if t.id is null or t.status in ('resolved','closed') or t.is_seed then return false;end if;
 select * into c from public.portal_ticket_clocks where ticket=t.id for update;
 if not found then return false;end if;
 why:=coalesce(c.reason,case when manual then 'requested' when c.paused is null and c.resolution_due<=now() then 'resolution' when c.replied is null and c.response_due<=now() then 'response' end);
 if why is null then return false;end if;
 select a.id into chosen from auth.users a join public.profiles p on p.id=a.id
 join public.user_roles r on r.user_id=a.id
 where r.role_code in ('support_supervisor','support_manager','admin') and p.active and not coalesce(p.out_of_office,false)
 and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now())
 and public.has_permission(a.id,'support','edit') and public.has_permission(a.id,'support','view')
 order by (r.role_code='admin'),(a.id=c.supervisor) desc nulls last,
 (select count(*) from public.tickets z where z.assigned_to=a.id and z.status not in ('resolved','closed')),a.id limit 1;
 if c.escalated is not null and chosen is not distinct from c.supervisor then return false;end if;
 update public.portal_ticket_clocks set escalated=coalesce(escalated,now()),reason=why,supervisor=chosen,routed=case when chosen is not null then now() end where ticket=t.id;
 if chosen is not null and t.assigned_to is distinct from chosen then
   update public.tickets set assigned_to=chosen where id=t.id;
 end if;
 perform public.write_audit('support.escalated','ticket',t.id::text,jsonb_build_object('org_id',t.org_id,'cycle',c.cycle,'reason',why,'supervisor',chosen));
 return true;
end $$;
revoke all on function public.portal_route_ticket(uuid,boolean) from public,anon,authenticated;

create function public.portal_check_sla() returns int language plpgsql security definer set search_path='' as $$
declare i uuid;n int:=0;
begin
 for i in select t.id from public.tickets t join public.portal_ticket_clocks c on c.ticket=t.id
 where t.status not in ('closed','resolved') and not t.is_seed
 and ((c.escalated is null and t.sla_due_at<=now()) or (c.escalated is not null and
 (c.supervisor is null or not exists(select from public.profiles p join auth.users a on p.id=a.id join public.user_roles r on r.user_id=a.id
 where p.id=c.supervisor and p.active and not coalesce(p.out_of_office,false) and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now()) and r.role_code in ('admin','support_supervisor','support_manager') and public.has_permission(a.id,'support','edit') and public.has_permission(a.id,'support','view')))))
 order by c.escalated nulls first,t.sla_due_at limit 200 for update of t skip locked
 loop
 if public.portal_route_ticket(i) then n:=n+1;end if;
 end loop;
 return n;
end $$;
revoke all on function public.portal_check_sla() from public,anon,authenticated;

create function public.portal_escalate_reply(p_ticket uuid,p_body text,p_reopen boolean) returns void language plpgsql security definer set search_path='' as $$
declare t public.tickets;
begin
 select * into t from public.tickets where id=p_ticket for update;
 if auth.uid() is null or t.id is null or public.user_is_staff(auth.uid()) or t.is_seed or not exists(select from public.org_members where user_id=auth.uid() and org_id=t.org_id)
 or (t.status in ('closed','resolved')) is distinct from p_reopen or nullif(trim(p_body),'') is null or length(p_body)>4000 then raise exception 'Ticket unavailable';end if;
 perform public.reply_ticket(p_ticket,'Escalation requested — please review this issue.'||chr(10)||chr(10)||trim(p_body),false);
 perform public.portal_route_ticket(p_ticket,true);
end $$;
revoke all on function public.portal_escalate_reply(uuid,text,boolean) from public,anon;
grant execute on function public.portal_escalate_reply(uuid,text,boolean) to authenticated;

create function public.portal_ticket_progress(ids uuid[]) returns jsonb language sql stable security definer set search_path='' as $$
select coalesce(jsonb_object_agg(t.id,jsonb_build_object('response',c.response_due,'resolution',c.resolution_due,'answered',c.replied,'paused',c.paused,'completed',c.completed,'escalated',c.escalated,'reason',c.reason,'assigned',c.supervisor is not null and t.assigned_to is not distinct from c.supervisor,
'late',coalesce(t.sla_due_at<=now(),false),'cycle',c.cycle)),'{}'::jsonb)
from public.tickets t join public.portal_ticket_clocks c on c.ticket=t.id
where t.id=any(ids[1:25]) and exists(select from public.org_members where user_id=auth.uid() and org_id=t.org_id);
$$;
revoke all on function public.portal_ticket_progress(uuid[]) from public,anon;
grant execute on function public.portal_ticket_progress(uuid[]) to authenticated;
select cron.schedule('customer-support-sla','*/5 * * * *','select public.portal_check_sla()');