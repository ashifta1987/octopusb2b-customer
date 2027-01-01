// Disposable PostgreSQL fixture only. Run with @electric-sql/pglite installed outside production.
const {PGlite}=require('@electric-sql/pglite'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const db=new PGlite(),site='11111111-1111-4111-8111-111111111111',org='22222222-2222-4222-8222-222222222222';
 await db.exec(`
 create schema auth; create schema store_studio; create role anon;create role authenticated;
 create table auth.users(id uuid primary key);insert into auth.users values('${org}');
 create function auth.uid() returns uuid language sql as $$select '${org}'::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
 create function public.is_admin() returns boolean language sql as $$select current_setting('mock.admin',true)='yes'$$;
 create table public.ds_sites(id uuid primary key,org_id uuid,revoked_at timestamptz,public_handle uuid);
 create function public.ds_site_manage(text,uuid,jsonb) returns jsonb language sql as $$select '[]'::jsonb$$;
 create function public.ds_org_read() returns uuid language sql as $$select auth.uid()$$;
 create function public.ds_site_allowed(uuid,uuid,uuid) returns boolean language sql as $$select $1='${site}'::uuid$$;
 create function public.ds_build_catalogue(uuid,text,text,jsonb,boolean) returns jsonb language plpgsql as $$
 begin insert into public.ds_sites values($1,auth.uid(),null,$1);return jsonb_build_object('id',$1);end $$;
 create function public.ds_site_feed(text,uuid) returns jsonb language sql as $$select '{}'::jsonb from public.ds_sites where public_handle=$2 and revoked_at is null$$;
 `);
 await db.exec(fs.readFileSync('database/mcp-theme-bank.sql','utf8'));
 const q=async(s,...args)=>(await db.query('select '+s+' as val',args)).rows[0].val;
 const act=(op,t=null,r=null,id=null)=>q('ds_theme_bank($1,$2,$3,$4)',op,t,r&&JSON.stringify(r),id);
 const build=r=>q("ds_theme_build($1,'Test','GB','[]',true,$2)",site,JSON.stringify(r));
 const t={id:'linen',name:'Linen',base:'linen',font:'sans',paper:'#eeeeee',accent:'#223344',mark:'AB',logo:''};
 await db.exec('set role authenticated');
 await assert.rejects(build({...t,extra:'private'}));
 await build(t);assert.deepEqual(await act('read',site),t);
 await assert.rejects(act('save',org,t));await assert.rejects(act('admin'));
 await act('star',null,null,t.id);assert.deepEqual((await act('library')).stars,['linen']);
 await act('unstar',null,null,t.id);assert.deepEqual((await act('library')).stars,[]);
 await db.exec("set mock.admin='yes'");
 const draft={...t,id:'special',mark:''};await act('draft',null,draft);
 assert.deepEqual((await act('library')).themes,[]);
 await act('publish',null,draft,draft.id);assert.deepEqual((await act('library')).themes,[draft]);
 await act('save',site,draft);await db.exec('reset role;set role anon');
 assert.deepEqual(await q('ds_theme_public($1)',site),draft);
 await assert.rejects(act('read',site));await assert.rejects(q('recipe from store_studio.mcp_looks'));
 await db.exec('reset role;update public.ds_sites set revoked_at=now()');
 assert.equal(await q('ds_theme_public($1)',site),null);
 await db.close();console.log('Theme bank database checks passed');
})().catch(e=>{console.error(e.message,e.where);process.exitCode=1});
