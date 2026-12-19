-- Numeric observations only. No paths, query strings, addresses or error bodies.
create table public.portal_quality_samples(
 id bigint generated always as identity primary key,
 recorded timestamptz not null default now(),
 device text not null, browser text not null, session_key uuid not null,
 metric text not null, value double precision not null
);
create index portal_quality_window on public.portal_quality_samples(recorded);
alter table public.portal_quality_samples enable row level security;
revoke all on public.portal_quality_samples from public,anon,authenticated;

create function public.portal_quality_report(p_session uuid,p_device text,p_browser text,p_points jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_session is null or p_device not in ('mobile','desktop')
 or p_browser not in ('Chrome','Edge','Firefox','Safari','Other')
 or jsonb_typeof(p_points)<>'array' or jsonb_array_length(p_points)>40
 or pg_column_size(p_points)>8192 then raise exception 'Invalid measurements'; end if;
 if (public.auth_rate_hit('portal-metrics:'||auth.uid(),60,60)->>'allowed')::boolean is not true then return; end if;
 insert into public.portal_quality_samples(device,browser,session_key,metric,value)
 select p_device,p_browser,p_session,metric,value from jsonb_to_recordset(p_points) as p(metric text,value double precision)
 where value between 0 and 100000000 and metric in
 ('LCP','CLS','INP','TTFB','search','empty','searchError','cart','cartError','checkout','shipping','variant','mismatch','imageError','hero','format','overflow','tap','js','view','notfound','mixed','conversion','quoteError');
 delete from public.portal_quality_samples where id in
 (select id from public.portal_quality_samples where recorded<now()-interval '30 days' order by recorded limit 200);
end $$;

-- Only the authenticated app administrator can see cross-organisation summaries.
create function public.portal_quality_summary() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare since_ timestamptz:=now()-interval '30 days'; metrics jsonb; ops jsonb;
begin
 if auth.uid() is null or public.is_admin() is not true then return null; end if;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into metrics from (
 select device,metric,count(*) n,percentile_cont(0.75) within group(order by value) p75,
 round(avg(value)::numeric,3) mean,
 count(*) filter(where value>case metric when 'LCP' then 2500 when 'INP' then 200 when 'CLS' then 0.1 when 'TTFB' then 800 when 'cart' then 300 when 'checkout' then 2000 when 'shipping' then 1000 when 'variant' then 150 when 'search' then 500 when 'conversion' then 1500 when 'hero' then 199999 else 0 end) misses
 from public.portal_quality_samples where recorded>=since_ group by device,metric) x;
 select jsonb_build_object(
  'browsers',(select coalesce(jsonb_agg(to_jsonb(b)),'[]'::jsonb) from
    (select browser,count(distinct session_key) sessions,count(distinct session_key)filter(where metric='js') errors from public.portal_quality_samples where recorded>=since_ group by browser)b),
  'gateway',(select jsonb_build_object('checkouts',count(*),'paid',count(*)filter(where paid_at is not null),'expired',count(*)filter(where status='expired')) from public.payment_checkouts where created_at>=since_ and provider='airwallex'),
  'payments',(select jsonb_build_object('calls',count(*),'faults',count(*)filter(where status>=500 or status in(0,408,504))) from public.integration_logs where created_at>=since_ and integration_code ilike '%airwallex%'),
  'inventory',(select jsonb_build_object('connections',count(*),'overdue',count(*)filter(where last_sync_at is null or last_sync_at<now()-interval '15 minutes')) from public.store_connections where status::text in('connected','active')),
  'push',(select jsonb_build_object('jobs',count(*),'failed',count(*)filter(where status in ('failed','blocked'))) from public.dropship_push_jobs where created_at>=since_),
  'webhooks',(select jsonb_build_object('events',count(*),'pending',count(*)filter(where delivered_at is null),'late',count(*)filter(where coalesce(delivered_at,now())-created_at>interval '5 minutes')) from public.webhook_deliveries where created_at>=since_),
  'routing',(select jsonb_build_object('charged',count(*),'late',count(*)filter(where coalesce(handed,now())-charged>interval '5 minutes')) from
   (select e.store_order_id,min(e.created_at)filter(where e.kind='charged') charged,min(e.created_at)filter(where e.kind='handed_to_warehouse') handed from public.dropship_order_events e join public.store_orders o on o.id=e.store_order_id where e.created_at>=since_ and not o.is_test group by 1) t where charged is not null),
  'tracking',(select jsonb_build_object('shipped',count(*),'missing24h',count(*)filter(where w.tracking_no is null and w.handed_over_at<now()-interval '24 hours')) from public.wh_shipments w where not sandbox and handed_over_at>=since_),
  'mail',(select jsonb_build_object('emails',count(*),'failed',count(*)filter(where status='failed'),'slow',count(*)filter(where duration_ms>120000)) from public.email_deliveries where created_at>=since_ and template ilike '%order%' and status<>'logged'),
  'sales',(select jsonb_build_object('paid',count(*),'totalsChecked',count(*)filter(where subtotal_cents is not null and vat_cents is not null),'differences',count(*)filter(where subtotal_cents+vat_cents<>total_cents)) from public.store_orders where created_at>=since_ and payment_state='paid' and not is_test and cancelled_at is null and kind='sample')
 ) into ops;
 return jsonb_build_object('metrics',metrics,'ops',ops);
end $$;
revoke all on function public.portal_quality_report(uuid,text,text,jsonb),public.portal_quality_summary() from public,anon;
grant execute on function public.portal_quality_report(uuid,text,text,jsonb),public.portal_quality_summary() to authenticated;
notify pgrst,'reload schema';
