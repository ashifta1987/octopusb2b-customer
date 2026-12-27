-- Phase 6E.12. The existing private history also protects its referenced media.
set local lock_timeout = '4s';
alter table store_studio.history add column version_label text
  check (version_label is null or (length(btrim(version_label)) between 1 and 48
    and version_label !~ '[<>[:cntrl:]]'));

-- Retain twelve recent design changes independently of the twelve named slots.
create or replace function store_studio.capture() returns trigger
language plpgsql security definer set search_path = '' as $$
declare prior jsonb:=store_studio.snapshot(old.draft);
begin
 if old.draft is not null and prior is distinct from store_studio.snapshot(new.draft) then
  insert into store_studio.history(org,revision,snapshot,saved_at)
    values(old.org_id,old.revision,prior,coalesce(old.saved_at,now())) on conflict do nothing;
  delete from store_studio.history where org=old.org_id and version_label is null and revision in
    (select revision from store_studio.history where org=old.org_id and version_label is null
     order by revision desc offset 12);
 end if;
 return new;
end $$;

create function store_studio.version_action(op text, expected bigint, target bigint, label text, previous_label text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 o uuid;
 s public.dropship_stores;
 prior jsonb;
 old_label text;
 ids jsonb;
 result jsonb;
begin
 if auth.uid() is null then raise exception 'ROLE_FORBIDDEN'; end if;
 o:=public.ds_org_read();
 perform public.ds_assert_role(o,'products');
 perform public.ds_feature_guard('stores');
 if op='list' then
  select * into s from public.dropship_stores where org_id=o;
  if s.revision is distinct from expected then raise exception 'STORE_CHANGED'; end if;
  return jsonb_build_object('at',s.saved_at,'revision',s.revision,
    'versions',public.ds_studio_versions(),
    'names',(select coalesce(jsonb_object_agg(revision,version_label),'{}') from store_studio.history
     where org=o and version_label is not null));
 end if;
 if op is null or op not in ('name','unpin','restore') or target is null or target<1 or expected is null then
   raise exception 'INVALID_INPUT';
 end if;
 perform public.assert_dropship_new_activity(o);
 select * into s from public.dropship_stores where org_id=o for update;
 if not found or s.revision<>expected or target>s.revision then raise exception 'STORE_CHANGED';end if;
 ids:=s.draft->'productIds';
 if coalesce(jsonb_array_length(ids),0) not between 1 and 20 or exists(
   select from jsonb_array_elements_text(ids) a(id) where
   public.ds_store_offer(o,a.id::uuid) is null or not (s.draft->'prices' ? a.id)
 ) then raise exception 'NO_PRODUCTS'; end if;
 select h.snapshot,h.version_label into prior,old_label from store_studio.history h
   where h.org=o and h.revision=target;
 if old_label is distinct from previous_label then raise exception 'STORE_CHANGED';end if;
 if target=s.revision then prior:=store_studio.snapshot(s.draft);end if;
 if prior is null then raise exception 'STORE_CHANGED';end if;
 if op='name' then
   if label is null or length(btrim(label)) not between 1 and 48 or label ~ '[<>[:cntrl:]]' then raise exception 'INVALID_INPUT';end if;
   if old_label is null and (select count(*) from store_studio.history where org=o and version_label is not null)>=12 then
     raise exception 'VERSION_LIMIT';end if;
   insert into store_studio.history(org,revision,snapshot,saved_at,version_label)
     values(o,target,prior,coalesce(s.saved_at,now()),btrim(label))
     on conflict(org,revision) do update set version_label=excluded.version_label;
 elsif op='unpin' then
   if old_label is null then raise exception 'STORE_CHANGED';end if;
   update store_studio.history set version_label=null where org=o and revision=target;
 else
   if target=s.revision or prior=store_studio.snapshot(s.draft) then raise exception 'VERSION_CURRENT';end if;
   -- Restore only the design projection. ds_store_save revalidates content, assets and references.
   result:=public.ds_store_save((s.draft - 'design' - 'studio') || store_studio.snapshot(prior),s.revision);
   return result;
 end if;
 return jsonb_build_object('revision',s.revision);
end $$;
revoke all on function store_studio.version_action(text,bigint,bigint,text,text) from public,anon;
grant execute on function store_studio.version_action(text,bigint,bigint,text,text) to authenticated;

-- Pre-bound SQL wrapper requires no direct access to the private schema or its tables.
create function public.ds_studio_version_action(p_op text,p_expected bigint,p_target bigint,p_label text,p_previous_label text)
returns jsonb language sql security invoker set search_path = ''
begin atomic
  select store_studio.version_action(p_op,p_expected,p_target,p_label,p_previous_label);
end;
revoke all on function public.ds_studio_version_action(text,bigint,bigint,text,text) from public,anon;
grant execute on function public.ds_studio_version_action(text,bigint,bigint,text,text) to authenticated;
notify pgrst, 'reload schema';
