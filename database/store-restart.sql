-- Reset the signed-in owner's store in one transaction. No automatic publication.
create function public.ds_builder_restart(p_revision bigint, p_published_at timestamptz, p_confirmation text, p_name text, p_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  o uuid:=public.ds_org_read();
  s public.dropship_stores%rowtype;
  ids jsonb:='[]'; prices jsonb:='{}'; market text; replacement jsonb; result jsonb;
begin
  perform public.ds_feature_guard('stores');
  if auth.uid() is null or public.ds_team_role(o,auth.uid()) is distinct from 'owner' then
    raise exception 'Owner required';
  end if;
  select * into s from public.dropship_stores where org_id=o for update;
  if not found or s.revision is distinct from p_revision or s.published_at is distinct from p_published_at then
    raise exception 'STORE_CHANGED: Reload and review before resetting.';
  end if;
  if p_confirmation is distinct from 'RESET' or p_ids is null or cardinality(p_ids)>20 or cardinality(p_ids)<>(select count(distinct id) from unnest(p_ids) id) or p_name is null or btrim(p_name)=btrim(s.draft->>'name') or
     length(btrim(p_name)) not between 1 and 60 or p_name !~ '[[:alnum:]]' then
    raise exception 'Invalid reset confirmation';
  end if;
  market:=s.draft->>'country';
  if cardinality(p_ids)>0 then
    market:=s.published->>'country';
    if coalesce(jsonb_array_length(s.published->'products'),0) not between cardinality(p_ids) and 20 or exists(
      select from jsonb_array_elements(s.published->'products') with ordinality x(p,n)
       where (p->>'id')::uuid=any(p_ids) and (public.ds_store_offer(o,(p->>'id')::uuid) is null or coalesce((p->>'priceCents')::bigint,0)<=0)
    ) then raise exception 'Published selection unavailable'; end if;
    select jsonb_agg(p->'id' order by n),jsonb_object_agg(p->>'id',p->'priceCents') into ids,prices
      from jsonb_array_elements(s.published->'products') with ordinality x(p,n) where (p->>'id')::uuid=any(p_ids);
    if jsonb_array_length(ids) is distinct from cardinality(p_ids) then
      raise exception 'Published selection unavailable';
    end if;
  end if;
  replacement:=jsonb_build_object('name',btrim(p_name),'country',market,'productIds',ids,'prices',prices,
      'feeBp',coalesce((s.draft->>'feeBp')::int,300),'theme','sea','headline','','email','','returns','');
  -- The normal revision-aware save records the previous draft in builder_snapshots.
  result:=public.ds_store_save(replacement,s.revision);
  perform public.ds_store_unpublish();
  delete from public.hosted_store_links where org_id=o;
  perform public.write_audit('ds_store.restarted','dropship_stores',o::text,
    jsonb_build_object('prior_revision',s.revision,'revision',result->'revision','copied_products',jsonb_array_length(ids)));
  return result;
end $$;
revoke all on function public.ds_builder_restart(bigint,timestamptz,text,text,uuid[]) from public,anon;
grant execute on function public.ds_builder_restart(bigint,timestamptz,text,text,uuid[]) to authenticated;
