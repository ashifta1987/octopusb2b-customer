-- Run only in a transaction ending with ROLLBACK. Never create staff logins.
begin;
do $test$
declare
 hq uuid:=gen_random_uuid(); subj uuid:=gen_random_uuid(); e uuid:=gen_random_uuid();
 author uuid; employer uuid; branch uuid; rev text; k text; card jsonb; h jsonb; s jsonb;
 stage_in text; target text; team_in text; args jsonb; n integer;
 v constant uuid:='619abf65-ac16-4e82-bebc-446634439488';
begin
 if public.wh_env_is_staging() is not true then raise exception 'Wrong environment'; end if;
 if public.ds_zayad_orders() is not null or has_function_privilege('authenticated','merchant_sandbox.zayad_step(text,text,text)','EXECUTE')
   or has_function_privilege('authenticated','public.backoffice_request_review(uuid,jsonb)','EXECUTE')
   or has_function_privilege('anon','public.ds_zayad_orders(text,uuid,text,text)','EXECUTE')
   then raise exception 'access'; end if;
 select p.id into strict author from public.profiles p join auth.users u on u.id=p.id where u.email='octopus-mcp-b@example.com';
 select n1.legal_entity_id,n1.branch_id into strict employer,branch from ops_workflow.branch_network n1
 join public.branches b on b.id=n1.branch_id join public.legal_entities le on le.id=n1.legal_entity_id where b.active and le.status='active' limit 1;
 insert into ops_workflow.employees(id,code,employer,full_name,started,created_by,request_key)
 values(e,'TEST-'||left(e::text,8),employer,'Rollback sandbox fixture',current_date-1,author,gen_random_uuid());
 insert into ops_workflow.jobs(employee,employer,effective,division,branch,department,location,"position",employment_type,status,centre,responsibilities,cadence,zone,reason,actor)
 values(e,employer,current_date-1,public.division_id_of('DS'),branch,'Operations','Test','Sandbox','Test','active','dropshipping','Demo only','daily','UTC','Rollback test',author);
 insert into ops_workflow.staff_links(employee,subject,authorized_by) values(e,subj,author);
 select revision into strict rev from ops_workflow.staff_cards where subject=subj and enabled;
 if public.staff_requests_v1(subj,'stale','{"teams":"Warehouse"}')->>'denied' is distinct from 'true' then raise exception 'revision'; end if;
 n:=public.ds_variant_sellable_qty(v,'FS-01');
 insert into merchant_sandbox.zayad_orders(merchant,request_key) values('22271e3c-7c87-4bd4-a259-c06aaccfc283',gen_random_uuid()) returning ref into k;
 perform merchant_sandbox.zayad_step(k,'awaiting_approval','queued');
 for stage_in,team_in,target in values ('queued','Finance','verified'),('verified','Warehouse','picked'),
 ('picked','Warehouse','packed'),('packed','Warehouse','dispatched'),('dispatched','Operations','delivered') loop
   args:=jsonb_build_object('teams',team_in);
   s:=public.staff_requests_v1(subj,rev,args);
   select x into strict card from jsonb_array_elements(s#>'{board,rows}') x where x->>'ref'=k and x->>'status'=stage_in;
   if card->>'team' is distinct from team_in or card#>>'{steps,0}' is distinct from target then raise exception 'scope'; end if;
   args:=args||jsonb_build_object('action','claim','item',card->>'item','version',card->>'version');
   s:=public.staff_requests_v1(subj,rev,args);
   select x into strict card from jsonb_array_elements(s#>'{board,rows}') x where x->>'ref'=k and x->>'state'='Working';
   args:=args||jsonb_build_object('action','submit','version',card->>'version','note','Sandbox only','step',target);
   perform public.staff_requests_v1(subj,rev,args);
   h:=public.backoffice_request_review(hq,'{}');
   select x into strict card from jsonb_array_elements(h#>'{board,rows}') x where x->>'item'=args->>'item' and x->>'state'='HQ review' and x->>'step'=target;
   args:=jsonb_build_object('action','review','item',card->>'item','version',card->>'version','note','Sandbox test review');
   h:=public.backoffice_request_review(hq,args);
   if (select count(*) from jsonb_array_elements(h#>'{board,rows}') x where x->>'ref'=k and x->>'status'=target)<>3 then raise exception 'board %',target; end if;
   begin perform public.backoffice_request_review(hq,args); raise exception 'repeat accepted';
   exception when others then if sqlerrm<>'QUEUE_CHANGED' then raise; end if; end;
 end loop;
 if (select count(*) from ops_workflow.request_history where item like 'Zayad/'||k||'/%')<>15
 or public.ds_variant_sellable_qty(v,'FS-01')<>n-1 or not exists(select from merchant_sandbox.zayad_orders
 where ref=k and stage='delivered' and tracking='TEST-GB-'||k and jsonb_array_length(events)=7 and movement is not null)
 then raise exception 'delivery'; end if;
 begin perform merchant_sandbox.zayad_step(k,'delivered','cancelled'); raise exception 'cancel accepted';
 exception when others then if sqlerrm<>'INVALID_STEP' then raise; end if; end;
 insert into merchant_sandbox.zayad_orders(merchant,request_key) values('22271e3c-7c87-4bd4-a259-c06aaccfc283',gen_random_uuid()) returning ref into k;
 perform merchant_sandbox.zayad_step(k,'awaiting_approval','queued');
 perform merchant_sandbox.zayad_step(k,'queued','cancelled');
 begin perform merchant_sandbox.zayad_step(k,'queued','cancelled'); raise exception 'double cancel';
 exception when others then if sqlerrm<>'STALE_ORDER' then raise; end if; end;
 if public.ds_variant_sellable_qty(v,'FS-01')<>n-1 or
 (select count(*) from jsonb_array_elements(public.staff_requests_v1(subj,rev,'{"teams":"Warehouse,Operations,Finance"}')#>'{board,rows}') x
   where x->>'ref'=k and x->>'status'='cancelled' and x->>'summary' like '%hold released%')<>3 then raise exception 'cancel'; end if;
end $test$;
select 'PASS' as board_test, count(*) as test_staff_in_transaction from ops_workflow.staff_cards;
rollback;
