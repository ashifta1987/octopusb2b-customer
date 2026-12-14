CREATE OR REPLACE FUNCTION public.my_shipment_tracking(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_org uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
  end if;

  select coalesce(s.org_id, so.org_id)
    into v_org
    from public.shipments s
    left join public.store_orders so on so.id = s.store_order_id
   where s.id = p_shipment;

  if v_org is null or not exists (select 1 from public.org_members m where m.user_id = v_uid and m.org_id = v_org) then
    raise exception 'SHIPMENT_NOT_FOUND' using errcode = 'P0002';
  end if;

  return public.tracking_events_public(p_shipment);
end $function$;
REVOKE ALL ON FUNCTION public.my_shipment_tracking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_shipment_tracking(uuid) TO authenticated;
