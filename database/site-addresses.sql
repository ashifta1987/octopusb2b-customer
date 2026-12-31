-- One current name per website. Retired names remain reserved to prevent link takeover.
create table store_studio.site_names (
 name text primary key check(name ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(name) between 3 and 60 and name not in ('domain','admin','support','login','checkout','octopusb2b')),
 project uuid not null references store_studio.websites(project) on delete cascade,
 current_name boolean not null default true
);
create unique index website_current_name on store_studio.site_names(project) where current_name;
create table store_studio.site_domains (
 project uuid primary key references store_studio.websites(project) on delete cascade,
 hostname text not null check(length(hostname) <= 240 and hostname ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z]{2,63}$' and hostname !~ '(^|[.])(octopusb2b[.]com|hostoctopus[.]com|vercel[.]app|internal|localhost|example|test|invalid|onion|arpa|local)$' and hostname <> 'zayad.ygasoap.com'),
 challenge uuid not null unique default gen_random_uuid()
);
create index website_hostname on store_studio.site_domains(hostname);
alter table store_studio.site_names enable row level security;
alter table store_studio.site_domains enable row level security;
revoke all on store_studio.site_names,store_studio.site_domains from public,anon,authenticated;

create function public.ds_site_addresses(p_project uuid default null,p_name text default null,p_domain text default null,p_previous text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o uuid:=public.ds_org_read(); was text; old_domain text;
begin
 if auth.uid() is null or public.ds_team_role(o,auth.uid()) is distinct from 'owner' then raise exception 'Owner required';end if;
 if p_project is not null then
  perform public.ds_feature_guard('stores');
  perform public.assert_dropship_new_activity(o);
  perform 1 from store_studio.projects x join store_studio.websites w on w.project=x.id where x.org=o and x.id=p_project and w.site is not null for update;
  if not found then raise exception 'Unavailable';end if;
  select name into was from store_studio.site_names where project=p_project and current_name;
  select hostname into old_domain from store_studio.site_domains where project=p_project;
  if p_previous is distinct from coalesce(was,'')||'/'||coalesce(old_domain,'') then raise exception 'SITE_CHANGED';end if;
  if was is distinct from p_name then
   update store_studio.site_names set current_name=false where project=p_project and current_name;
   insert into store_studio.site_names(project,name) values(p_project,p_name) on conflict(name)
   do update set current_name=true where store_studio.site_names.project=p_project;
   if not found then raise exception 'NAME_TAKEN';end if;
  end if;
  if old_domain is distinct from p_domain then
   delete from store_studio.site_domains where project=p_project;
   if p_domain is not null then insert into store_studio.site_domains(project,hostname) values(p_project,p_domain);end if;
  end if;
 end if;
 return coalesce((select jsonb_object_agg(w.project,jsonb_build_object('name',n.name,'domain',d.hostname,'challenge',d.challenge))
  from store_studio.websites w join store_studio.projects x on x.id=w.project
  left join store_studio.site_names n on n.project=w.project and n.current_name
  left join store_studio.site_domains d on d.project=w.project where x.org=o),'{}');
end$$;
revoke all on function public.ds_site_addresses(uuid,text,text,text) from public,anon;
grant execute on function public.ds_site_addresses(uuid,text,text,text) to authenticated;

create function public.ds_site_lookup(p_name text,p_host text,p_token uuid) returns uuid
language sql stable security definer set search_path='' as $$
 select w.handle from store_studio.websites w where w.site is not null and
 case when p_host is null and p_token is null then exists(select from store_studio.site_names n where n.project=w.project and n.name=p_name)
 when p_name is null and p_host is not null and p_token is not null then exists(select from store_studio.site_domains d where d.project=w.project and d.hostname=p_host and d.challenge=p_token)
 else false end
$$;
revoke all on function public.ds_site_lookup(text,text,uuid) from public;
grant execute on function public.ds_site_lookup(text,text,uuid) to anon,authenticated;
