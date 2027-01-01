create or replace function public.ds_delete_archived_project(p_id uuid, p_revision integer, p_confirmation text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  o uuid := public.ds_org_read();
  draft store_studio.projects%rowtype;
begin
  perform public.ds_feature_guard('stores');
  if auth.uid() is null or o is null or public.ds_team_role(o,auth.uid()) is distinct from 'owner'
     or (public.ds_store_get()->>'can_edit') is distinct from 'true' then
    raise exception 'Owner required';
  end if;
  if p_id is null or p_confirmation is distinct from left(p_id::text,8) then return false; end if;
  select * into draft from store_studio.projects where id=p_id and org=o for update;
  if not found or draft.revision is distinct from p_revision
     or draft.data#>'{workspace,archived}' is distinct from 'true'::jsonb then return false; end if;
  perform 1 from store_studio.websites where project=p_id for update;
  if exists(select from store_studio.websites where project=p_id and site is not null) then return false; end if;
  -- Project-local versions, traffic and offline website records cascade through existing foreign keys.
  delete from store_studio.projects where id=p_id and org=o and revision=p_revision;
  return found;
end
$$;
revoke all on function public.ds_delete_archived_project(uuid,integer,text) from public, anon, authenticated, service_role;
grant execute on function public.ds_delete_archived_project(uuid,integer,text) to authenticated;
