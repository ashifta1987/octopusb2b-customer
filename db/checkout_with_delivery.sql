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

create function public.checkout_with_delivery(p_action text,p_input jsonb,p_delivery jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid(); o uuid; oid_ uuid; pid uuid; result jsonb; dest text; city text; addr uuid;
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
    pid:=public.join_pool((p_input->>'pool')::uuid,(p_input->>'qty')::integer,addr);
    result:=jsonb_build_object('pledge',pid);
  else raise exception 'Unknown checkout'; end if;
  insert into public.checkout_deliveries(org_id,confirmed_by,order_id,pledge_id,delivery) values(o,u,oid_,pid,p_delivery);
  return result;
end $$;
revoke all on function public.checkout_with_delivery(text,jsonb,jsonb) from public,anon;
grant execute on function public.checkout_with_delivery(text,jsonb,jsonb) to authenticated;
