-- Run before enabling the new publication action. No existing draft is rewritten.
begin;
create table store_studio.builder_snapshots(
 org uuid not null references public.organizations(id) on delete cascade,
 revision bigint not null, saved_at timestamptz not null, draft jsonb not null,
 primary key(org,revision)
);
alter table store_studio.builder_snapshots enable row level security;
revoke all on store_studio.builder_snapshots from public, anon, authenticated;

create function store_studio.builder_checkpoint() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.draft is distinct from old.draft and old.draft is not null then
   insert into store_studio.builder_snapshots values(old.org_id,old.revision,coalesce(old.saved_at,now()),old.draft)
     on conflict do nothing;
   delete from store_studio.builder_snapshots where org=old.org_id and revision in
     (select revision from store_studio.builder_snapshots where org=old.org_id order by revision desc offset 20);
 end if;
 if new.published is not null and new.published is distinct from old.published and exists (
   select p->>'id' from jsonb_array_elements(old.published->'products') p
   except select p->>'id' from jsonb_array_elements(new.published->'products') p
 ) and current_setting('store_studio.approved_replacement',true) is distinct from old.org_id::text||':'||old.revision::text then
   raise exception 'Review and confirm removed products before publishing';
 end if;
 return new;
end $$;
revoke all on function store_studio.builder_checkpoint() from public,anon,authenticated;
create trigger builder_checkpoint before update of draft,published on public.dropship_stores
 for each row execute function store_studio.builder_checkpoint();

create function public.ds_builder_snapshots() returns jsonb language plpgsql security definer set search_path='' as $$
declare o uuid:=public.ds_org_read();
begin
 perform public.ds_feature_guard('stores');
 perform public.ds_assert_role(o,'products');
 return (select coalesce(jsonb_agg(jsonb_build_object('revision',revision,'at',saved_at,'draft',draft)
 order by revision desc),'[]'::jsonb) from store_studio.builder_snapshots where org=o);
end $$;

create function public.ds_builder_publish_checked(p_revision bigint,p_products uuid[],p_previous uuid[],p_removed uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare o uuid:=public.ds_org_read(); s public.dropship_stores%rowtype; prev uuid[]; removed uuid[]; result jsonb;
begin
 perform public.ds_feature_guard('stores');
 perform public.ds_assert_role(o,'products');
 select * into s from public.dropship_stores where org_id=o and revision=p_revision for update;
 if not found or s.draft->'productIds' is distinct from to_jsonb(p_products) then raise exception 'Draft changed'; end if;
 prev:=array(select (p->>'id')::uuid from jsonb_array_elements(s.published->'products') with ordinality t(p,i) order by i);
 removed:=array(select id from unnest(prev) with ordinality t(id,i) where not (id=any(p_products)) order by i);
 if prev is distinct from p_previous or removed is distinct from p_removed then raise exception 'Review changed'; end if;
 perform set_config('store_studio.approved_replacement',o::text||':'||p_revision::text,true);
 result:=public.ds_hosted_store_publish(p_revision,p_products);
 perform set_config('store_studio.approved_replacement','',true);
 return result;
end $$;
revoke all on function public.ds_builder_snapshots(),public.ds_builder_publish_checked(bigint,uuid[],uuid[],uuid[]) from public,anon;
grant execute on function public.ds_builder_snapshots(),public.ds_builder_publish_checked(bigint,uuid[],uuid[],uuid[]) to authenticated;
commit;
