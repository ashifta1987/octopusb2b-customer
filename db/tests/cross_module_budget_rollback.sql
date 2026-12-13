begin;
do $$declare o uuid;u uuid;b uuid;q uuid;args jsonb; chk jsonb;res jsonb;begin
select r.org_id into strict o from public.quotes a join public.rfqs r on r.id=a.rfq_id limit 1;
select user_id into u from org_members where member_role='owner' limit 1;
select user_id into b from org_members where member_role='buyer' and user_id<>u limit 1;
insert into org_members(org_id,user_id,member_role) values(o,u,'owner'),(o,b,'buyer');
insert into quotes(code,rfq_id,supplier_id,unit_price_cents,quantity,shipping_cents,incoterm,status,valid_until,currency,created_by,lead_time_days)
select 'QA-'||gen_random_uuid(),rfq_id,supplier_id,unit_price_cents,quantity,shipping_cents,incoterm,'sent',now()+interval '2 days',currency,created_by,lead_time_days from quotes limit 1 returning id into q;
args:=jsonb_build_object('org',o,'quote',q,'employee',b,'currency','USD','cents',1);
perform set_config('request.jwt.claim.sub',u::text,true);
args:=args||jsonb_build_object('cap',200000,'threshold',100,'reviewer',b,'kind','sourcing','ref',q);
perform portal_budget('save',args);
res:=portal_budget('dashboard',args);
begin perform approve_quote(q);raise exception 'bypass';exception when others then if sqlerrm<>'Two approvals required' then raise;end if;end;
perform portal_budget('request',args||portal_budget('check',args));
perform set_config('request.jwt.claim.sub',b::text,true);
perform portal_budget('first',args||portal_budget('check',args));
begin perform portal_budget('final',args||portal_budget('check',args));raise exception 'self';exception when others then if sqlerrm<>'Invalid decision' then raise;end if;end;
perform set_config('request.jwt.claim.sub',u::text,true);
perform portal_budget('final',args||portal_budget('check',args));
res:=approve_quote(q);
if (portal_budget('dashboard',args)#>>'{rules,0,spent}')::bigint is distinct from (res->>'total_cents')::bigint then raise exception 'mismatch';end if;
end$$;select 'pass' as budget;rollback;
begin;
do $$declare o uuid;u uuid;b uuid;q uuid;args jsonb; chk jsonb;res jsonb;begin
select r.org_id into strict o from public.quotes a join public.rfqs r on r.id=a.rfq_id limit 1;
select user_id into u from org_members where member_role='owner' limit 1;
select user_id into b from org_members where member_role='buyer' and user_id<>u limit 1;
insert into org_members(org_id,user_id,member_role) values(o,u,'owner'),(o,b,'buyer');
insert into quotes(code,rfq_id,supplier_id,unit_price_cents,quantity,shipping_cents,incoterm,status,valid_until,currency,created_by,lead_time_days)
select 'QA-'||gen_random_uuid(),rfq_id,supplier_id,unit_price_cents,quantity,shipping_cents,incoterm,'sent',now()+interval '2 days',currency,created_by,lead_time_days from quotes limit 1 returning id into q;
args:=jsonb_build_object('org',o,'quote',q,'employee',b,'currency','USD','cents',1);
perform set_config('request.jwt.claim.sub',u::text,true);
update brand_projects set org_id=o,status='quoted';
insert into brand_project_offers(project_id,rev,stage_at,units,currency,total,terms,valid_until,sent_by) select id,1,now(),1,'USD',900,'test',current_date+1,b from brand_projects limit 1 returning id into q;
perform portal_budget('save',jsonb_build_object('org',o,'currency','USD','cap',90000));
update brand_project_offers set decision='accepted',decided_by=u,decided_at=now() where id=q;
if (portal_budget('dashboard',args)#>>'{rules,0,spent}')::bigint is distinct from 90000 then raise exception 'missing brand spend';end if;
insert into tk_client_projects(org_id,title) values(o,'Rollback project') returning id into q;
insert into tk_client_quotes(project_id,version,created_by,sent_by,sent_at,status,total_cents,deposit_pct,deposit_cents) values(q,1,u,u,now(),'sent',10000,30,3000) returning id into q;
begin update tk_client_quotes set status='accepted' where id=q;raise exception 'turnkey missed';exception when others then if sqlerrm<>'Monthly budget exceeded' then raise;end if;end;
select store_order_id into strict q from dropship_order_intake where charged_at is null limit 1;
update store_orders set org_id=o where id=q;
begin update dropship_order_intake set org_id=o,charged_at=now(),charged_cents=(select total_cents from store_orders where id=q) where store_order_id=q;raise exception 'ds missed';exception when others then if sqlerrm<>'Monthly budget exceeded' then raise;end if;end;
end$$;select 'pass' as shared_cap;rollback;