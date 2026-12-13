create function public.customer_team_activity()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  u uuid:=auth.uid();
  o uuid:=public.ds12_settings_org(false);
begin
  if u is null or public.user_is_staff(u) or not exists(
    select from public.org_members m where m.org_id=o and m.user_id=u
    and public.ds_team_role(o,u)='owner'
  ) then raise exception 'Owner access required'; end if;
  return (select coalesce(jsonb_agg(x order by x.created_at desc),'[]'::jsonb) from (
    select a.created_at,a.action,
      case when a.actor_id=u then 'You' else coalesce(actor.full_name,'Team member') end as actor,
      coalesce(i.email,target.full_name,'Team member') as person,
      a.details->>'from' as previous, coalesce(a.details->>'to',a.details->>'role') as access
    from public.audit_log a
    left join public.dropship_team_invites i on i.org_id=o and i.id::text=a.entity_id
    left join public.profiles actor on actor.id=a.actor_id and exists(select from public.org_members where user_id=actor.id and org_id=o)
    left join public.profiles target on target.id::text=a.details->>'user_id' and exists(select from public.org_members where user_id=target.id and org_id=o)
    where a.details->>'org_id'=o::text and a.action in ('ds_team.invited','ds_team.invite_cancelled','ds_team.invite_accepted','ds_team.role_changed','ds_team.removed')
    order by a.created_at desc,a.id desc limit 50
  )x);
end $$;
revoke all on function public.customer_team_activity() from public,anon;
grant execute on function public.customer_team_activity() to authenticated;