-- Run as a migration owner. Never publish a workbook just to test pricing.
with money as (
 select count(*) filter(where octopus_pricing.sell_minor(c,m) is distinct from round(c::numeric*(100+m)/100.0)::bigint) errors,count(*) samples
 from generate_series(0,10000) c cross join unnest(array[0,5,10,12.5,15,100]) m
), tests(country,g,vol,expected) as (values
 ('US',28,363000,3416),('US',100,1000,4531),('US',101,1000,null),('US',20,800000,4531),('IN',28,363000,null),
 ('GB',501,1000,1380),('GB',500,1000,1150),('DE',101,1000,127),('DE',101,1200000,127),('DE',101,2000000,288)
), calc as (
select *, (select fen from octopus_pricing.rate_bands('[["QC","US","",0,100,19400,2000,1,50,8000,0,false],["A","GB","",0,2000,1000,200,1,0,8000,500,false],["B","DE","",0,2000,1000,0,-1,0,8000,0,true]]',country,g,vol,15)) actual from tests
)
select money.*, (select count(*) from calc where expected is distinct from actual) band_errors,
octopus_pricing.freight('US',28,110,110,30) approved,
octopus_pricing.freight('US',0,110,110,30) invalid,
has_schema_privilege('authenticated','octopus_pricing','usage') direct_access from money;
-- Each active app path must retain its access checks and call the internal engine.
select proname,prosecdef,has_function_privilege('anon',oid,'execute') as anon_access,
 position('octopus_pricing.' in prosrc)>0 as uses_engine from pg_proc
 where pronamespace='public'::regnamespace and proname in ('merchant_freight_estimate','catalogue_shipping_estimates','get_dropship_order_quote');
