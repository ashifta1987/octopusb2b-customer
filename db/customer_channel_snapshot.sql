create function public.customer_channel_snapshot() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o uuid:=public.ds_org_read(); a uuid; r text; base jsonb;
begin
 if auth.uid() is null or not exists(select from public.org_members where user_id=auth.uid() and org_id=o) then raise exception 'Membership required';end if;
 base:=public.ds_channels_page();
 a:=(public.ds_active_connection(o)).id;
 r:=public.ds_team_role(o,auth.uid());
 return base||jsonb_build_object('setup',public.ds_role_allows(r,'setup'),'products',public.ds_role_allows(r,'products'),
 'activity',coalesce((select jsonb_object_agg(c.id,jsonb_build_object(
 'linked',(select count(*) from public.dropship_product_links l where l.org_id=o and l.store_connection_id=c.id and l.status='linked'),
 'last_push',(select max(j.finished_at) from public.dropship_push_jobs j where j.org_id=o and j.store_connection_id=c.id and j.status='done' and j.kind='push'),
 'last_stock',(select max(v.stock_synced_at) from public.dropship_product_links l join public.dropship_variant_links v on v.product_link_id=l.id and v.org_id=o where l.org_id=o and l.store_connection_id=c.id and l.status='linked'),
 'pending',(select count(*) from public.dropship_push_jobs j where j.org_id=o and j.store_connection_id=c.id and j.status in ('queued','running','retry_wait')),
 'orders',(select count(*) from public.store_orders s where s.org_id=o and s.store_connection_id=c.id and not s.is_test),
 'tracking',(select max(t.done_at) from public.dropship_channel_tasks t where t.org_id=o and t.store_connection_id=c.id and t.action in ('update_tracking','send_tracking') and t.status='done'),
 'tasks',(select count(*) from public.dropship_channel_tasks t where t.org_id=o and t.store_connection_id=c.id and t.status not in ('done','not_needed','cancelled'))
 )) from public.store_connections c where c.org_id=o and c.status<>'disconnected'),'{}'::jsonb),
 'issues',coalesce((select jsonb_agg((public.ds_job_json(j)-'error_message')||jsonb_build_object(
 'connection',c.id,'shop',c.shop_domain,'retryable',c.id=a and c.status='active' and c.platform='shopify' and public.ds_role_allows(r,'products') and j.kind='push' and j.status='failed') order by j.created_at desc)
 from (select distinct on (store_connection_id,product_id) * from public.dropship_push_jobs where org_id=o and status in ('queued','running','retry_wait','blocked','failed','done') order by store_connection_id,product_id,created_at desc,id desc) j
 join public.store_connections c on c.id=j.store_connection_id and c.org_id=o and c.status<>'disconnected'
 where j.status in ('failed','blocked')),'[]'::jsonb));
end $$;
revoke all on function public.customer_channel_snapshot() from public,anon;
grant execute on function public.customer_channel_snapshot() to authenticated;

create function public.customer_channel_retry(job uuid,connection_id uuid,request_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o uuid:=public.ds_org_read(); result jsonb; item uuid;
begin
 if auth.uid() is null or request_key is null or not exists(select from public.org_members where org_id=o and user_id=auth.uid()) then raise exception 'Membership required';end if;
 perform public.ds_assert_role(o,'products');
 perform 1 from public.store_connections where id=connection_id and org_id=o and status='active' and platform='shopify' for update;
 if not found or (public.ds_active_connection(o)).id is distinct from connection_id then raise exception 'Review store';end if;
 select product_id into strict item from public.dropship_push_jobs where id=job and store_connection_id=connection_id and org_id=o and status='failed' and kind='push' for update;
 if (select j.id from public.dropship_push_jobs j where j.org_id=o and j.store_connection_id=connection_id and j.product_id=item order by j.created_at desc,j.id desc limit 1) is distinct from job then raise exception 'Review latest attempt';end if;
 result:=public.ds_push_retry(array[job],request_key,array[]::uuid[]);
 if not exists(select from public.dropship_push_batches b where b.id=(result->>'batch_id')::uuid and b.org_id=o and b.store_connection_id=connection_id) then raise exception 'Store changed';end if;
 return result;
end $$;
revoke all on function public.customer_channel_retry(uuid,uuid,uuid) from public,anon;
grant execute on function public.customer_channel_retry(uuid,uuid,uuid) to authenticated;