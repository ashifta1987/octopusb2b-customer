create or replace function public.catalogue_shipping_estimates(p_product uuid,p_country text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $fn$
declare
  o uuid;
  result jsonb;
  cny_per_usd numeric;
  fx_date date;
  p_grams integer;
  p_length_mm integer;
  p_height_mm integer;
  p_width_mm integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  o:=public.dropship_merchant_org();
  if o is null or p_country is null or p_country !~ '^[A-Z]{2}$' then return '[]'; end if;
  if not coalesce((public.auth_rate_hit('dropship-cat:'||auth.uid()::text,120,60)->>'allowed')::boolean,false) then return '[]'; end if;
  select p.weight_g, round((p.dimensions_cm->>'l')::numeric*10), round((p.dimensions_cm->>'w')::numeric*10), round((p.dimensions_cm->>'h')::numeric*10)
  into p_grams,p_length_mm,p_width_mm,p_height_mm
  from public.dropship_products p
  where p.id=p_product and p.status='active' and (p.visible_to_org_id is null or p.visible_to_org_id=o)
  and public.dropship_product_supplier_eligible(p)
  and not coalesce(p.has_liquid,false) and not coalesce(p.has_battery,false)
  and exists(select 1 from public.dropship_routes r join public.dropship_markets m on m.country=r.destination_country and m.org_id=o where r.product_id=p.id and r.is_active);
  if (p_grams between 1 and 30000 and p_length_mm between 1 and 3000 and p_width_mm between 1 and 3000 and p_height_mm between 1 and 3000) is not true then return '[]'; end if;
  -- Indicative USD conversion only. Accounting and settlement rates are independent.
  select rate,effective_from::date into cny_per_usd,fx_date from public.fx_rates
  where base='USD' and quote='CNY' and source='reference' and rate>0
    and effective_from between now()-interval '7 days' and now()
  order by effective_from desc,created_at desc limit 1;
  -- Only the latest independently accepted file for each carrier may supply indicative prices.
 with latest as (
 select distinct on (carrier) carrier,digest from public.weekly_carrier_files
 where status='accepted' and reviewer<>uploader and week_of<=current_date order by carrier,week_of desc,reviewed_at desc,id desc
 ), source as (
 select s.carrier,s.effective, b->>0 svc,b->>2 zone,(b->>3)::int lo,(b->>4)::int hi,
 (b->>5)::bigint kg,(b->>6)::bigint fee,(b->>7)::int step,(b->>8)::int minimum,
 (b->>10)::int block,(b->>11)::boolean twice,
 ceil(p_length_mm::numeric*p_width_mm*p_height_mm/(b->>9)::numeric)::int vol
 from latest join public.merchant_freight_sheets s using(carrier,digest)
 cross join lateral jsonb_array_elements(s.bands) b where b->>1=p_country and s.effective<=current_date
 ), base as (
 select *,greatest(p_grams,minimum,case when twice and vol<2*p_grams then 0 else vol end) raw_g from source
 ), stepped as (
 select *,case when step<>-1 then step when raw_g<=2000 then 10 when raw_g<=10000 then 500 else 1000 end increment_g from base
 ), billed as (
 select *,((raw_g+increment_g-1)/increment_g)*increment_g grams from stepped
 ), prices as (
 select *,ceil(1.15*(case when block>0 then kg+fee*((grams-1)/block) else (kg*grams/1000.0)+fee end)) fen
 from billed where grams>lo and grams<=hi
 )
 select coalesce(jsonb_agg(jsonb_build_object('carrier',carrier,'service',svc,'zone',zone,'grams',grams,'fen',fen,'date',effective,'usdCents',round(fen/cny_per_usd),'fxDate',fx_date) order by fen,carrier,svc,zone),'[]'::jsonb) into result from prices;
 return result;
end ;
$fn$;
revoke all on function public.catalogue_shipping_estimates(uuid,text) from public,anon;
grant execute on function public.catalogue_shipping_estimates(uuid,text) to authenticated;