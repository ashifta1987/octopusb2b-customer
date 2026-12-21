-- Staging only, in a transaction. Use seeded inventory and a staging wallet.
begin;
do $$
declare
  u uuid; o uuid; r uuid; q uuid; pool uuid; result jsonb; args jsonb; cost jsonb; wallet_before bigint;
  address jsonb:='{"name":"QA Buyer","phone":"+12125550123","line1":"1 Example Street","line2":"","city":"New York","region":"NY","country":"US","postalCode":"10282"}';
begin
  select m.user_id,m.org_id into strict u,o from public.org_members m
    where member_role='owner' and public.wallet_available(m.org_id,'USD')>500
    and (select count(*) from public.org_members where user_id=m.user_id)=1 limit 1;
  perform set_config('request.jwt.claim.sub',u::text,true);
  insert into public.rfqs(org_id,title,quantity,destination_country,destination_city,division_id,created_by,is_seed)
    select o,'Checkout QA',10,'US','New York',division_id,u,true from public.rfqs limit 1 returning id into r;
  insert into public.quotes(code,rfq_id,supplier_id,unit_price_cents,quantity,shipping_cents,incoterm,status,valid_until,currency,created_by,lead_time_days,division_id,is_seed)
    select 'QA-'||gen_random_uuid(),r,supplier_id,1000,10,1500,incoterm,'sent',now()+interval '2 days','USD',created_by,7,division_id,true from public.quotes limit 1 returning id into q;
  args:=jsonb_build_object('quote',q,'confirmed','yes','destination','US');
  args:=args||public.customer_purchase('check',args);
  begin
    perform public.checkout_with_delivery('order',args,address||'{"city":"Boston"}');
    raise exception 'Freight mismatch accepted';
  exception when others then if sqlerrm<>'Freight review required' then raise;end if;end;
  result:=public.checkout_with_delivery('order',args,address);
  if not exists(select from public.orders b join public.checkout_deliveries d on d.order_id=b.id
    where b.quote_id=q and b.code=result->>'order_code' and d.delivery=address and b.total_cents=(args->>'total')::bigint)
    then raise exception 'Order snapshot missing'; end if;
  if not exists(select from public.documents where order_id=(result->>'order_id')::uuid and doc_type='proforma_invoice' and amount_cents=(args->>'total')::bigint) then raise exception 'Invoice missing';end if;
  insert into public.pools(code,product_id,supplier_id,target_qty,min_pledge,deadline_at,currency,division_id,fx_rate_id,is_seed,deposit_pct,pool_price_minor)
    select 'QA-'||gen_random_uuid(),product_id,supplier_id,100,1,now()+interval '3 days','USD',division_id,fx_rate_id,true,10,577 from public.pools limit 1 returning id into pool;
  set local role authenticated;
  cost:=public.customer_pool_cost(pool,2);
  reset role;
  args:=jsonb_build_object('pool',pool,'qty',2,'variant','Standard','org',o,'confirmed','yes','cost',cost);
  wallet_before:=public.wallet_available(o,'USD');
  begin
    perform public.checkout_with_delivery('pool',args||'{"cost":{}}',address);
    raise exception 'Stale price accepted';
  exception when others then if sqlerrm<>'Pool price changed' then raise;end if;end;
  result:=public.checkout_with_delivery('pool',args,address);
  if not exists(select from public.pool_pledges p join public.checkout_deliveries d on d.pledge_id=p.id
    where p.id=(result->>'pledge')::uuid and d.delivery=address and p.variant='Standard' and p.status='paid'
    and p.deposit_minor=(cost->>'deposit')::bigint and p.deposit_minor>0)
    or wallet_before-public.wallet_available(o,'USD') is distinct from (cost->>'deposit')::bigint
    then raise exception 'Pledge or wallet mismatch'; end if;
  begin
    perform public.checkout_with_delivery('pool',args,address);
    raise exception 'Duplicate pledge';
  exception when others then if sqlerrm<>'ALREADY_PLEDGED' then raise;end if;end;
end $$;
select 'order, delivery, pledge, escrow and duplicate checks passed' as result;
rollback;
