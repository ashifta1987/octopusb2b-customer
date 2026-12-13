create table public.customer_login_history(
  user_id uuid not null references auth.users(id) on delete cascade,
  session_key uuid not null,
  started timestamptz not null,
  device text not null,
  second_factor boolean not null,
  primary key(user_id,session_key)
);
alter table public.customer_login_history enable row level security;
revoke all on public.customer_login_history from public,anon,authenticated;
create function public.customer_security_snapshot(record_login boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid();
 sid uuid:=(auth.jwt()->>'session_id')::uuid;
 strong boolean:=coalesce(auth.jwt()->>'aal'='aal2',false);
 s auth.sessions%rowtype;
 label text;
begin
 select * into s from auth.sessions where id=sid and user_id=u and (not_after is null or not_after>now());
 if not found then raise exception 'Session unavailable'; end if;
 if not strong and exists(select from auth.mfa_factors where user_id=u and status='verified') then raise exception 'Verification required'; end if;
 if record_login then
   label:=case when s.user_agent ilike '%android%' then 'Android' when s.user_agent ~* 'iPhone|iPad' then 'iOS' when s.user_agent ilike '%windows%' then 'Windows' when s.user_agent ilike '%macintosh%' then 'Mac' when s.user_agent ilike '%linux%' then 'Linux' else 'Web session' end;
   insert into public.customer_login_history values(u,sid,s.created_at,label,strong) on conflict do nothing;
   if found then
     insert into public.notifications(user_id,title,body,link)
       values(u,'New customer sign-in',label||' · '||to_char(s.created_at at time zone 'UTC','DD Mon YYYY HH24:MI')||' UTC. Review your sessions if this was unexpected.','/settings/security');
     delete from public.customer_login_history where user_id=u and started<now()-interval '90 days';
   end if;
 end if;
 return jsonb_build_object('sessions',coalesce((
   select jsonb_agg(jsonb_build_object('current',a.id=sid,'started',a.created_at,'refreshed',a.refreshed_at,
    'device',coalesce(h.device,case when a.user_agent ilike '%android%' then 'Android' when a.user_agent ~* 'iPhone|iPad' then 'iOS' when a.user_agent ilike '%windows%' then 'Windows' when a.user_agent ilike '%macintosh%' then 'Mac' when a.user_agent ilike '%linux%' then 'Linux' else 'Web session' end))
    order by (a.id=sid) desc,a.created_at desc)
   from auth.sessions a left join public.customer_login_history h on h.user_id=u and h.session_key=a.id
   where a.user_id=u and (a.not_after is null or a.not_after>now())),'[]'::jsonb),
   'history',coalesce((select jsonb_agg(x order by started desc) from (select started,device,second_factor from public.customer_login_history where user_id=u and started>=now()-interval '90 days' order by started desc limit 30)x),'[]'::jsonb));
end $$;
revoke all on function public.customer_security_snapshot(boolean) from public,anon;
grant execute on function public.customer_security_snapshot(boolean) to authenticated;