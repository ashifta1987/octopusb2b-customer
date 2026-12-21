-- Browser recognition only. Never grants access or skips MFA.
alter table public.customer_login_history add column browser_key bytea;
create index customer_login_browser_idx on public.customer_login_history(user_id,browser_key,started);

create function public.customer_record_browser(browser_id uuid, agent text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid();
 sid uuid:=(auth.jwt()->>'session_id')::uuid;
 strong boolean:=coalesce(auth.jwt()->>'aal'='aal2',false);
 s auth.sessions%rowtype;
 ua text;
 label text;
 k bytea;
 familiar boolean;
begin
 select * into s from auth.sessions where id=sid and user_id=u and (not_after is null or not_after>now());
 if not found then raise exception 'Session unavailable'; end if;
 if not strong and exists(select from auth.mfa_factors where user_id=u and status='verified') then raise exception 'Verification required'; end if;
 ua:=left(coalesce(nullif(agent,''),s.user_agent,''),1024);
 label:=case when ua ~* 'iPhone' then 'iPhone' when ua ~* 'iPad|Macintosh.*Mobile' then 'iPad'
   when ua ~* 'Android' then 'Android' when ua ~* 'Windows' then 'Windows'
   when ua ~* 'Macintosh' then 'Mac' when ua ~* 'CrOS' then 'Chromebook'
   when ua ~* 'Linux' then 'Linux' else 'Unknown device' end
   || ' · ' || case when ua ~* 'Edg(e|A|iOS)?/' then 'Edge' when ua ~* 'SamsungBrowser/' then 'Samsung Internet'
   when ua ~* 'OPR/|OPiOS/' then 'Opera' when ua ~* 'Firefox/|FxiOS/' then 'Firefox'
   when ua ~* 'Chrome/|CriOS/' then 'Chrome' when ua ~* 'Safari/' then 'Safari' else 'Unknown browser' end;
 k:=sha256(convert_to(u::text || browser_id::text || label,'UTF8'));
 perform pg_advisory_xact_lock(hashtextextended(u::text, 1));
 select exists(select from public.customer_login_history where user_id=u and browser_key=k
   and started>=now()-interval '90 days') into familiar;
 insert into public.customer_login_history(user_id,session_key,started,device,second_factor,browser_key)
 values(u,sid,s.created_at,label,strong,k) on conflict do nothing;
 if found then
   if not familiar then
     insert into public.notifications(user_id,title,body,link)
     values(u,'New sign-in to your account',label||' · '||to_char(s.created_at at time zone 'UTC','DD Mon YYYY HH24:MI')||
       ' UTC. Review your sessions if this was unexpected.','/settings/security');
   end if;
   delete from public.customer_login_history where user_id=u and started<now()-interval '90 days';
 end if;
 return true;
end $$;
revoke all on function public.customer_record_browser(uuid,text) from public,anon;
grant execute on function public.customer_record_browser(uuid,text) to authenticated;

-- Old clients without a browser identifier still alert on unknown sessions.
create or replace function public.customer_security_snapshot(record_login boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid();
 sid uuid:=(auth.jwt()->>'session_id')::uuid;
 strong boolean:=coalesce(auth.jwt()->>'aal'='aal2',false);
 s auth.sessions%rowtype;

begin
 select * into s from auth.sessions where id=sid and user_id=u and (not_after is null or not_after>now());
 if not found then raise exception 'Session unavailable'; end if;
 if not strong and exists(select from auth.mfa_factors where user_id=u and status='verified') then raise exception 'Verification required'; end if;
 if record_login then
   perform public.customer_record_browser(null,null);
 end if;
 return jsonb_build_object('sessions',coalesce((
   select jsonb_agg(jsonb_build_object('current',a.id=sid,'started',a.created_at,'refreshed',a.refreshed_at,
    'device',coalesce(h.device,case when a.user_agent ilike '%android%' then 'Android' when a.user_agent ~* 'iPhone|iPad' then 'iOS' when a.user_agent ilike '%windows%' then 'Windows' when a.user_agent ilike '%macintosh%' then 'Mac' when a.user_agent ilike '%linux%' then 'Linux' else 'Web session' end))
    order by (a.id=sid) desc,a.created_at desc)
   from auth.sessions a left join public.customer_login_history h on h.user_id=u and h.session_key=a.id
   where a.user_id=u and (a.not_after is null or a.not_after>now())),'[]'::jsonb),
   'history',coalesce((select jsonb_agg(x order by started desc) from (select started,device,second_factor from public.customer_login_history where user_id=u and started>=now()-interval '90 days' order by started desc)x),'[]'::jsonb));
end $$;
revoke all on function public.customer_security_snapshot(boolean) from public,anon;
grant execute on function public.customer_security_snapshot(boolean) to authenticated;
