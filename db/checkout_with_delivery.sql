-- Keep the confirmed snapshot private and separate from the shared address book.
create table public.checkout_deliveries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id),
  confirmed_by uuid not null,
  confirmed_at timestamptz not null default now(),
  order_id uuid unique references public.orders(id) on delete cascade,
  pledge_id uuid unique references public.pool_pledges(id) on delete cascade,
  delivery jsonb not null,
  check(num_nonnulls(order_id,pledge_id)=1)
);
alter table public.checkout_deliveries enable row level security;
revoke all on public.checkout_deliveries from public,anon,authenticated;
grant select on public.checkout_deliveries to service_role;
create index checkout_deliveries_org on public.checkout_deliveries(org_id);

create or replace function public.customer_pool_cost(p_pool uuid,p_qty integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  p record;
  price bigint;
begin
  if auth.uid() is null or public.my_org_id() is null then raise exception 'Membership required'; end if;
  select product_id,filled_qty,min_pledge,target_qty,currency,fx_rate_id,deposit_pct into strict p from public.pools where id=p_pool and status='open' and deadline_at>now();
  if p_qty is null or p_qty<p.min_pledge or p_qty>p.target_qty-p.filled_qty
    then raise exception 'Invalid pool quantity'; end if;
  price:=public.pool_unit_price(p.product_id,p.filled_qty+p_qty,p.currency,p.fx_rate_id);
  if price is null or price<=0 then raise exception 'Price unavailable'; end if;
  return jsonb_build_object('unit',price,'currency',p.currency,
    'deposit',public.round_minor(price::numeric*p_qty*p.deposit_pct/100.0,p.currency));
end $$;
revoke all on function public.customer_pool_cost(uuid,integer) from public,anon;
grant execute on function public.customer_pool_cost(uuid,integer) to authenticated;

create or replace function public.checkout_with_delivery(p_action text,p_input jsonb,p_delivery jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid(); o uuid; oid_ uuid; pid uuid; result jsonb; dest text; city text; addr uuid; cost jsonb;
begin
  if u is null or p_input->>'confirmed' is distinct from 'yes' or
     jsonb_typeof(p_delivery) is distinct from 'object' or length(p_delivery::text)>3000 or
     coalesce(p_delivery->>'country','') !~ '^[A-Z]{2}$' or
     coalesce(p_delivery->>'phone','') !~ '^[+][0-9]{6,15}$' or
     not (p_delivery ?& array['name','phone','line1','line2','city','region','country','postalCode']) or
     exists(select from jsonb_each(p_delivery) where jsonb_typeof(value)<>'string' or length(value::text)>250
       or key not in ('name','phone','line1','line2','city','region','country','postalCode')
       or (key in ('name','line1','city') and btrim(p_delivery->>key)=''))
  then raise exception 'Invalid delivery'; end if;
  if p_action='order' then
    select r.org_id,r.destination_country,r.destination_city into strict o,dest,city
      from public.quotes q join public.rfqs r on r.id=q.rfq_id
      join public.org_members m on m.org_id=r.org_id and m.user_id=u
      where q.id=(p_input->>'quote')::uuid for update of q,r;
    if dest is distinct from p_input->>'destination' or
       (length(btrim(dest))=2 and upper(btrim(dest))<>p_delivery->>'country') or
       (coalesce(btrim(city),'')<>'' and lower(btrim(city))<>lower(btrim(p_delivery->>'city')))
      then raise exception 'Freight review required'; end if;
    result:=public.customer_purchase('order',p_input);
    select id into strict oid_ from public.orders where org_id=o and code=result->>'order_code' and quote_id=(p_input->>'quote')::uuid;
  elsif p_action='pool' then
    o:=public.my_org_id();
    if o is null or o is distinct from (p_input->>'org')::uuid or not exists(select from public.org_members where org_id=o and user_id=u)
      then raise exception 'Invalid membership'; end if;
    select id into addr from public.addresses a where org_id=o and country=p_delivery->>'country'
      and line1=p_delivery->>'line1' and coalesce(line2,'')=p_delivery->>'line2' and a.city=p_delivery->>'city'
      and coalesce(region,'')=p_delivery->>'region' and coalesce(postal_code,'')=p_delivery->>'postalCode' limit 1;
    if length(btrim(coalesce(p_input->>'variant',''))) not between 1 and 120
      then raise exception 'Variant required'; end if;
    perform 1 from public.pools where id=(p_input->>'pool')::uuid for update;
    cost:=public.customer_pool_cost((p_input->>'pool')::uuid,(p_input->>'qty')::integer);
    if cost is distinct from p_input->'cost' then raise exception 'Pool price changed'; end if;
    pid:=public.join_pool((p_input->>'pool')::uuid,(p_input->>'qty')::integer,addr,
      p_variant=>btrim(p_input->>'variant'));
    if not exists(select from public.pool_pledges pp join public.pools b on b.id=pp.pool_id
      where pp.id=pid and pp.org_id=o and pp.currency=cost->>'currency'
        and pp.deposit_minor=(cost->>'deposit')::bigint and b.pool_price_minor=(cost->>'unit')::bigint)
      then raise exception 'Pool price changed'; end if;
    result:=jsonb_build_object('pledge',pid);
  else raise exception 'Unknown checkout'; end if;
  insert into public.checkout_deliveries(org_id,confirmed_by,order_id,pledge_id,delivery) values(o,u,oid_,pid,p_delivery);
  return result;
end $$;
revoke all on function public.checkout_with_delivery(text,jsonb,jsonb) from public,anon;
grant execute on function public.checkout_with_delivery(text,jsonb,jsonb) to authenticated;
