
create schema if not exists octopus_pricing;
revoke all on schema octopus_pricing from public,anon,authenticated,service_role;

-- Monetary inputs and outputs are minor units. HQ owns the markup policy.
create or replace function octopus_pricing.sell_minor(cost numeric, markup_pct numeric)
returns bigint language sql immutable strict parallel safe set search_path='' as $$
 select round(cost * (100 + markup_pct) / 100.0)::bigint
$$;

-- Internal band format: service,country,zone,lower-exclusive,upper-inclusive,
-- kg/first-block price,fee/extra-block price,step,minimum,divisor,block,double-volume rule.
create or replace function octopus_pricing.rate_bands(
  bands jsonb, country text, weight_g integer, volume_mm3 numeric, markup_pct numeric
) returns table(svc text, zone text, grams int, fen bigint)
language sql immutable strict set search_path='' as $$
 with source as (
 select b->>0 svc,b->>2 zone,(b->>3)::int lo,(b->>4)::int hi,
 (b->>5)::bigint kg,(b->>6)::bigint fee,(b->>7)::int step,(b->>8)::int minimum,
 (b->>10)::int block,(b->>11)::boolean twice,
 ceil(volume_mm3 / nullif((b->>9)::numeric,0))::int vol
 from jsonb_array_elements(bands) b where b->>1=country
 ), base as (
 select *, greatest(weight_g,minimum,case when twice and vol<2*weight_g then 0 else vol end) raw_g
 from source where vol>0 and minimum>=0 and (step=-1 or step>0) and kg>=0 and fee>=0 and block>=0
 ), stepped as (
 select *,case when step<>-1 then step when raw_g<=2000 then 10 when raw_g<=10000 then 500 else 1000 end increment_g from base
 ), billed as (
 select *,((raw_g+increment_g-1)/increment_g)*increment_g grams from stepped
 )
 select b.svc,b.zone,b.grams,octopus_pricing.sell_minor(
 case when block>0 then kg+fee*((b.grams-1)/block) else (kg*b.grams/1000.0)+fee end, markup_pct)
 from billed b where b.grams>lo and b.grams<=hi
$$;

create or replace function octopus_pricing.freight(p_country text,p_grams int,p_length_mm int,p_width_mm int,p_height_mm int)
returns jsonb language plpgsql stable set search_path='' as $$
declare
 result jsonb;
 cny_per_usd numeric;
 fx_date date;
 markup numeric := public.ds16_shipping_markup_pct();
begin
 if (p_country ~ '^[A-Z]{2}$' and p_grams between 1 and 30000 and p_length_mm between 1 and 3000 and p_width_mm between 1 and 3000 and p_height_mm between 1 and 3000) is not true then return '[]'; end if;
 -- Indicative USD conversion only. Accounting and settlement rates are independent.
  select rate,effective_from::date into cny_per_usd,fx_date from public.fx_rates
  where base='USD' and quote='CNY' and source='reference' and rate>0
    and effective_from between now()-interval '7 days' and now()
  order by effective_from desc,created_at desc limit 1;
  -- Only the latest independently accepted file for each carrier may supply indicative prices.
 with latest as (
 select distinct on (carrier) carrier,digest from public.weekly_carrier_files
 where status='accepted' and reviewer<>uploader and week_of<=current_date order by carrier,week_of desc,reviewed_at desc,id desc

 ), prices as (
 select s.carrier,s.effective,r.*
 from latest join public.merchant_freight_sheets s using(carrier,digest)
 cross join lateral octopus_pricing.rate_bands(s.bands,p_country,p_grams,p_length_mm::numeric*p_width_mm*p_height_mm,markup) r
 where s.effective<=current_date and s.carrier in ('yunexpress','4px') and r.fen>0
 )
 select coalesce(jsonb_agg(jsonb_build_object('kind','estimate','carrier',carrier,'service',svc,'zone',zone,'grams',grams,'fen',fen,'date',effective,'usdCents',case when cny_per_usd>0 then greatest(1,round(fen/cny_per_usd)) end,'fxDate',fx_date) order by fen,carrier,svc,zone),'[]'::jsonb) into result from prices;
 return result;

end
$$;
revoke all on all functions in schema octopus_pricing from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.catalogue_shipping_estimates(p_product uuid, p_country text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o uuid;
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
 return octopus_pricing.freight(p_country,p_grams,p_length_mm,p_width_mm,p_height_mm);
end;
$function$;
revoke all on function public.catalogue_shipping_estimates(uuid,text) from public,anon;
grant execute on function public.catalogue_shipping_estimates(uuid,text) to authenticated;
CREATE OR REPLACE FUNCTION public.merchant_freight_estimate(p_store uuid, p_country text, p_grams integer, p_length_mm integer, p_width_mm integer, p_height_mm integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 o:=public.ds_org_read();
 if not exists(select from public.org_members m join public.organizations g on g.id=m.org_id
 join public.store_connections c on c.org_id=m.org_id
 where m.org_id=o and m.user_id=auth.uid() and g.kyc_status='verified' and c.id=p_store and c.platform='shopify' and c.status='active')
 or public.ds_role_allows(public.ds_team_role(o,auth.uid()),'view') is not true then raise exception 'Store access required';end if;
 perform public.ds_feature_guard('orders');
 if (p_country ~ '^[A-Z]{2}$' and p_country<>'AE' and p_grams between 1 and 30000 and p_length_mm between 1 and 3000 and p_width_mm between 1 and 3000 and p_height_mm between 1 and 3000) is not true then raise exception 'Invalid parcel';end if;
 return octopus_pricing.freight(p_country,p_grams,p_length_mm,p_width_mm,p_height_mm);
end;
$function$;
revoke all on function public.merchant_freight_estimate(uuid,text,int,int,int,int) from public,anon;
-- Keep checkout's existing guards, rate cards, tax, fuel and settlement rules intact.
do $guard$
declare
 original text;
 formula text := 'round(v_ship_cost_cents::numeric * (100 + v_markup_pct) / 100.0)::bigint';
 replacement text := 'octopus_pricing.sell_minor(v_ship_cost_cents, v_markup_pct)';
begin
 select pg_get_functiondef('public.get_dropship_order_quote(jsonb,text,text,text,text,numeric,text)'::regprocedure) into strict original;
 if position(replacement in original)>0 then return; end if;
 if position(formula in original)=0 then raise exception 'Checkout calculation changed; review before upgrading'; end if;
 execute replace(original, formula, replacement);
end
$guard$;
