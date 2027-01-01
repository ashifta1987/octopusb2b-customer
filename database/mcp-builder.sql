-- Additive. Run after independent-sites.sql. No hosted project, payment or order writes.
begin;
alter table public.ds_sites add column if not exists build_request uuid;
create unique index if not exists ds_sites_build_request
 on public.ds_sites(org_id,created_by,build_request) where build_request is not null;

-- One transaction. The existing owner RPC checks the session, company, service,
-- verification and permissions. Only explicitly selected eligible imports are shown.
create or replace function public.ds_build_catalogue(
 p_request uuid, p_name text, p_country text, p_products jsonb, p_public boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 sid uuid; link uuid; n integer; snapshot jsonb;
begin
 if p_public is distinct from true or p_request is null or p_name is null or p_country is null
    or jsonb_typeof(p_products) is distinct from 'array'
    or jsonb_array_length(p_products) <1 then
   raise exception 'CHECK_SELECTION';
 end if;
 -- No website secret is returned to the client. Owners can rotate it separately.
 sid := (public.ds_site_manage('create',null,jsonb_build_object(
   'country',p_country,'name',p_name,'auto',false))->>'id')::uuid;
 update public.ds_sites set build_request=p_request where id=sid;
 insert into public.ds_site_items(site,product,visible,price)
 select sid,r.pid,true,i.price
 from public.ds_sites s cross join lateral public.ds_site_rows(s) r
 join jsonb_to_recordset(p_products) i(id uuid,price integer) on r.pid=i.id
 where s.id=sid and i.price between 1 and 99999999;
 get diagnostics n=row_count;
 if n<>jsonb_array_length(p_products) then raise exception 'SELECTION_CHANGED'; end if;
 perform public.ds_site_manage('public',sid,'{}'::jsonb);
 select public_handle into link from public.ds_sites where id=sid;
 snapshot := public.ds_site_feed(null,link);
 if link is null or (snapshot->'checkoutEnabled') is distinct from 'false'::jsonb
    or jsonb_array_length(snapshot->'products') is distinct from n then
    raise exception 'CATALOGUE_UNAVAILABLE';
 end if;
 return jsonb_build_object('id',sid,'handle',link,'count',n);
end $$;
revoke all on function public.ds_build_catalogue(uuid,text,text,jsonb,boolean) from public,anon;
grant execute on function public.ds_build_catalogue(uuid,text,text,jsonb,boolean) to authenticated;
commit;
