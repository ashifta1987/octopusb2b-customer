const {PGlite}=require(process.env.PGLITE_PATH||'@electric-sql/pglite'),assert=require('node:assert/strict'),fs=require('fs')
;(async()=>{
const db=new PGlite(),run=async sql=>(await db.query(sql)).rows;
const o='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002'
const ids=Array.from({length:11},(_,i)=>'99999999-0000-4000-8000-'+String(i).padStart(12,'0'))
const draft={productIds:ids,prices:Object.fromEntries(ids.map((id,i)=>[id,100+i])),country:'GB'}
await db.exec(`create role anon;create role authenticated;create schema store_studio;
create table public.organizations(id uuid primary key);
insert into public.organizations values ('${o}'),('${other}');
create table public.dropship_stores(org_id uuid primary key,revision bigint,draft jsonb,published jsonb,saved_at timestamptz default now());
create function public.ds_org_read() returns uuid language sql as $$select '${o}'::uuid$$;
create function public.ds_assert_role(uuid,text) returns void language plpgsql as $$begin if current_setting('test.deny',true)='true' then raise exception 'denied';end if;end$$;
create function public.ds_feature_guard(text) returns void language plpgsql as $$begin return;end$$;
create function public.ds_hosted_store_publish(bigint,uuid[]) returns jsonb language plpgsql as $$begin update public.dropship_stores set published=jsonb_build_object('products',(select jsonb_agg(jsonb_build_object('id',v)) from unnest($2)v)) where org_id=public.ds_org_read();return '{"ok":true}';end$$;
insert into public.dropship_stores(org_id,revision,draft,published) select id,1,'${JSON.stringify(draft)}','${JSON.stringify({products:ids.map(id=>({id}))})}' from public.organizations;`)
await db.exec(fs.readFileSync('sb1-recovery.sql','utf8'))
const read=async()=> (await run("select public.ds_builder_snapshots() as s"))[0].s
assert.deepEqual(await read(),[])
await run("update public.dropship_stores set draft=jsonb_set(draft,'{productIds}','[]'),revision=revision+1 where org_id='"+other+"'")
assert.deepEqual(await read(),[])
await run("update public.dropship_stores set draft=jsonb_set(draft,'{productIds}','"+JSON.stringify(ids.slice(0,2))+"'),revision=revision+1 where org_id='"+o+"'")
assert.deepEqual((await read())[0].draft,draft)
await assert.rejects(run("select ds_hosted_store_publish(2,'{"+ids.slice(0,2)+"}')"),/confirm removed/)
const attempt=(removed,rev=2,previous=ids,selected=ids.slice(0,2))=>db.query('select public.ds_builder_publish_checked($1,$2,$3,$4)',[rev,selected,previous,removed])
await assert.rejects(attempt([]),/Review changed/)
await assert.rejects(attempt(ids.slice(2),1),/Draft changed/)
await assert.rejects(attempt(ids.slice(2),2,ids.slice(0,9)),/Review changed/)
await assert.rejects(attempt(ids.slice(2),2,ids,ids.slice(0,1)),/Draft changed/)
await attempt(ids.slice(2))
assert.equal((await run("select jsonb_array_length(published->'products') as n from public.dropship_stores where org_id='"+o+"'"))[0].n,2)
await db.exec("set test.deny='true'")
await assert.rejects(read(),/denied/)
await db.exec("set test.deny='false'")
for(let i=0;i<22;i++)await run("update public.dropship_stores set draft=draft||jsonb_build_object('test',revision),revision=revision+1 where org_id='"+o+"'")
assert.equal((await read()).length,20)
await db.exec('set role anon')
await assert.rejects(read(),/permission denied/)
await db.close();console.log('Postgres: snapshots, isolation, access, retention, stale edits, unconfirmed and approved removals passed')
})()
