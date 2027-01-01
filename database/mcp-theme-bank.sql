-- Additive. No changes to existing sites, handles, prices or payment settings.
create table store_studio.mcp_looks (
 site uuid primary key references public.ds_sites(id) on delete cascade,
 recipe jsonb not null
);
create table store_studio.mcp_library (
 slug text primary key, draft jsonb not null, published jsonb
);
create table store_studio.mcp_picks (
 actor uuid references auth.users(id) on delete cascade, slug text,
 starred boolean not null default false, used_at timestamptz, primary key(actor,slug)
);
alter table store_studio.mcp_looks enable row level security;
alter table store_studio.mcp_library enable row level security;
alter table store_studio.mcp_picks enable row level security;
revoke all on store_studio.mcp_looks,store_studio.mcp_library,store_studio.mcp_picks from public,anon,authenticated;

create function public.ds_theme_bank(op text, target uuid default null, recipe jsonb default null, slug_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor_id uuid:=auth.uid(); session_key uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 if actor_id is null then raise exception 'LOGIN_REQUIRED'; end if;
 if op in ('admin','draft','publish') then
   if public.is_admin() is not true then raise exception 'ADMIN_REQUIRED'; end if;
 else
   perform public.ds_site_manage('list',null,'{}');
   if op in ('read','save') and (target is null or public.ds_site_allowed(target,actor_id,session_key) is not true
      or not exists(select from public.ds_sites s where s.id=target and s.org_id=public.ds_org_read() and s.revoked_at is null))
   then raise exception 'OWNER_REQUIRED'; end if;
 end if;
 if op='read' then return (select t.recipe from store_studio.mcp_looks t where t.site=target); end if;
 if op='library' then return jsonb_build_object(
   'themes',coalesce((select jsonb_agg(published order by slug) from store_studio.mcp_library where published is not null),'[]'),
   'stars',coalesce((select jsonb_agg(slug) from store_studio.mcp_picks where actor=actor_id and starred),'[]'),
   'recent',coalesce((select jsonb_agg(t.slug order by t.used_at desc) from (select slug,used_at from store_studio.mcp_picks where actor=actor_id and used_at is not null order by used_at desc limit 10) t),'[]')
 ); end if;
 if op in ('save','draft') then
   if (jsonb_typeof(recipe)='object' and recipe ?& array['id','base','name','paper','accent','font','mark','logo']
    and recipe-array['id','base','name','paper','accent','font','mark','logo']='{}'::jsonb
    and not exists(select from jsonb_each(recipe) r where jsonb_typeof(r.value)<>'string')
    and recipe->>'id' ~ '^[a-z][a-z0-9-]{0,39}$' and recipe->>'base' in ('harbour','linen','dune','circuit','muse','eclipse','canopy','kiosk','cobalt','ledger','atelier','tide','orchid','matchpoint','pavilion','nova','cherry','sage','parchment','foundry','halo','nocturne','meadow','rocket','module','glaze','alpine','beacon','iris','carbon','pace','silk','palazzo','grove','pearl','flare','velvet','parkway','marina','gallery','waveform','archive','amber','regatta','pinwheel','porcelain','maison','petal','vault','chalk')
    and recipe->>'name' ~ '^[A-Za-z0-9][A-Za-z0-9 -]{0,31}$'
    and recipe->>'paper' ~ '^#[0-9a-fA-F]{6}$' and recipe->>'accent' ~ '^#[0-9a-fA-F]{6}$'
    and recipe->>'font' in ('sans','serif','display','mono')
    and char_length(recipe->>'mark')<=6 and recipe->>'mark' !~ '[[:cntrl:]<>]'
    and (recipe->>'logo'='' or (length(recipe->>'logo')<65000 and recipe->>'logo' ~ '^data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$'))
    and length(recipe::text)<67000) is not true then raise exception 'INVALID_THEME'; end if;
   slug_id:=recipe->>'id';
   if op='save' then
     insert into store_studio.mcp_looks values(target,recipe)
       on conflict(site) do update set recipe=excluded.recipe;
     insert into store_studio.mcp_picks(actor,slug,used_at) values(actor_id,slug_id,now())
       on conflict(actor,slug) do update set used_at=now();
     return 'true';
   end if;
   if recipe->>'logo'<>'' or recipe->>'mark'<>'' then raise exception 'NO_BRANDING'; end if;
   insert into store_studio.mcp_library(slug,draft) values(slug_id,recipe)
     on conflict(slug) do update set draft=excluded.draft;
 elsif op='publish' then
   update store_studio.mcp_library set published=draft where slug=slug_id and draft=recipe;
   if not found then raise exception 'REVIEW_DRAFT'; end if;
 elsif op in ('star','unstar') and slug_id ~ '^[a-z][a-z0-9-]{0,39}$' then
   insert into store_studio.mcp_picks(actor,slug,starred) values(actor_id,slug_id,op='star')
     on conflict(actor,slug) do update set starred=excluded.starred;
   return 'true';
 elsif op is distinct from 'admin' then raise exception 'INVALID_ACTION'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('draft',draft,'published',published) order by slug) from store_studio.mcp_library),'[]');
end $$;

create function public.ds_theme_build(p_request uuid,p_name text,p_country text,p_products jsonb,p_public boolean,p_theme jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 result:=public.ds_build_catalogue(p_request,p_name,p_country,p_products,p_public);
 perform public.ds_theme_bank('save',(result->>'id')::uuid,p_theme);
 return result;
end $$;

-- Public design data is available only while the same handle can read the public catalogue.
create function public.ds_theme_public(p_handle uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if public.ds_site_feed(null,p_handle) is null then return null; end if;
 return (select t.recipe from store_studio.mcp_looks t join public.ds_sites s on t.site=s.id
    where s.public_handle=p_handle and s.revoked_at is null);
end $$;
revoke all on function public.ds_theme_bank(text,uuid,jsonb,text),public.ds_theme_build(uuid,text,text,jsonb,boolean,jsonb),public.ds_theme_public(uuid) from public,anon,authenticated;
grant execute on function public.ds_theme_bank(text,uuid,jsonb,text),public.ds_theme_build(uuid,text,text,jsonb,boolean,jsonb) to authenticated;
grant execute on function public.ds_theme_public(uuid) to anon,authenticated;
