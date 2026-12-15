-- Staging only. All carrier scans are synthetic.
begin;
do $$
declare u uuid; sid uuid; t text:=gen_random_uuid()::text; scans jsonb;
begin
insert into public.shipments(code,org_id,order_id,carrier_code,tracking_no,status,division_id)
select t,o.org_id,o.id,'yunexpress',t,'in_transit',o.division_id from orders o join org_members m using(org_id) where o.status <> 'shipped' limit 1 returning id into strict sid;
select m.user_id into strict u from org_members m join shipments s using(org_id) where s.id=sid limit 1;
perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
if my_shipment_tracking(sid) <> '[]'::jsonb then raise exception 'empty';end if;
perform system_record_tracking(t,t,'delivered','PRIVATE','PRIVATE',now());
if system_record_tracking(t,t,'delivered','PRIVATE') then raise exception 'duplicate'; end if;
perform system_record_tracking(t,t||'-late','in_transit','PRIVATE','PRIVATE',now()-interval '1 day');
scans:=my_shipment_tracking(sid);
if jsonb_array_length(scans)<>2 or scans::text like '%PRIVATE%' or scans#>>'{0,status}' is distinct from 'delivered' or (select status from shipments where id=sid)<>'delivered' then raise exception 'timeline %',scans;end if;
perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
begin perform my_shipment_tracking(sid); raise exception 'unrelated user';exception when sqlstate 'P0002' then null;end;
end $$;
select 'pass' as tracking;
rollback;