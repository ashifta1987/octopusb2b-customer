begin;
do $$declare u uuid;o uuid;v uuid;begin
select m.user_id,m.org_id into strict u,o from company_services c join org_members m using(org_id) where c.service='dropship' and c.status='on' and ds_team_role(m.org_id,m.user_id)='owner' and not user_is_staff(m.user_id) and (select count(*) from org_members where user_id=m.user_id)=1 limit 1;
perform set_config('request.jwt.claim.sub',u::text,true);
perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
end$$;
set local role authenticated;
do $$declare i uuid;begin
i:=(portal_invite_email('mail-test@example.invalid','support')->>'invite_id')::uuid;
perform set_config('test.invite',i::text,true);
end$$;
reset role;
do $$declare i uuid:=current_setting('test.invite')::uuid;e uuid;begin
select event_id into strict e from portal_mail_jobs where ref=i;
if portal_mail_resolve(e)->>'recipient' is distinct from 'mail-test@example.invalid' then raise exception 'resolution';end if;
perform ds_team_invite_cancel(i);
if portal_mail_resolve(e) is not null then raise exception 'cancel';end if;
end$$;
do $$declare o uuid;u uuid;b uuid;q uuid;args jsonb; chk jsonb;res jsonb;begin
select r.org_id into strict o from public.quotes a join public.rfqs r on r.id=a.rfq_id limit 1;
select user_id into u from org_members join auth.users on users.id=user_id join profiles p on p.id=user_id where member_role='owner' and p.active and users.email_confirmed_at is not null limit 1;
select user_id into b from org_members where member_role='buyer' and user_id<>u limit 1;
insert into org_members(org_id,user_id,member_role) values(o,u,'owner'),(o,b,'buyer');
insert into quotes(code,rfq_id,supplier_id,unit_price_cents,quantity,shipping_cents,incoterm,status,valid_until,currency,created_by,lead_time_days)
select 'QA-'||gen_random_uuid(),rfq_id,supplier_id,unit_price_cents,quantity,shipping_cents,incoterm,'sent',now()+interval '1 day',currency,created_by,lead_time_days from quotes limit 1 returning id into q;
args:=jsonb_build_object('org',o,'quote',q,'employee',b,'currency','USD','cents',1);
insert into portal_alert_preferences(user_id,deadline_email,review_email,escalation_email) values(u,true,true,true) on conflict(user_id) do update set deadline_email=true,review_email=true,escalation_email=true;
insert into customer_purchase_requests(org_id,quote_id,employee,amount,currency,fingerprint,status,created_at)values(o,q,b,120000,'USD','{}','pending',now()-interval '25 hours');
perform portal_mail_schedule();
perform portal_mail_schedule();
if (select count(*) from portal_mail_jobs where org=o and portal_mail_resolve(event_id) is not null)<>2 then raise exception 'quote or reminder';end if;
update customer_purchase_requests set created_at=now()-interval '49 hours' where quote_id=q;
perform portal_mail_schedule();
if not exists(select from portal_mail_jobs where org=o and kind='escalation' and portal_mail_resolve(event_id) is not null) then raise exception 'escalation';end if;
insert into brand_projects(ref,org_id,division_id,status) select 'MB-99999341',o,division_id,'production' from brand_projects limit 1 returning id into q;
insert into private_pools(merchant_id,brand_project_id,exclusive,status,agreed_qty)values(o,q,true,'in_production',100) returning id into q;
insert into brand_run_events(pool_id,seq,kind,completed,note,actor,eta) values(q,1,'progress',5,'Rollback only',u,current_date+2);
perform portal_mail_schedule();
if not exists(select from portal_mail_jobs where org=o and kind='production' and portal_mail_resolve(event_id) is not null) then raise exception 'upcoming';end if;
insert into brand_run_events(pool_id,seq,kind,completed,note,actor,eta) values(q,2,'progress',10,'Rollback only',u,current_date-1);
perform portal_mail_schedule();
if not exists(select from portal_mail_jobs where org=o and kind='overdue' and portal_mail_resolve(event_id) is not null) or exists(select from portal_mail_jobs where org=o and kind='production' and portal_mail_resolve(event_id) is not null) then raise exception 'overdue';end if;
insert into brand_run_events(pool_id,seq,kind,completed,note,actor,eta) values(q,3,'progress',100,'Rollback only',u,current_date-1);
if exists(select from portal_mail_jobs where org=o and kind='overdue' and portal_mail_resolve(event_id) is not null) then raise exception 'completed';end if;
update portal_alert_preferences set deadline_email=false,review_email=false,escalation_email=false where user_id=u;
if exists(select from portal_mail_jobs where org=o and portal_mail_resolve(event_id) is not null) then raise exception 'opt out';end if;
end$$;select 'pass' as portal_mail;rollback;