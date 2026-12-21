// Run from the repo root with @electric-sql/pglite installed. Uses an isolated in-memory database.
import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.exec(`create role anon; create role authenticated; create schema auth;
create table auth.users(id uuid primary key);
create table auth.sessions(id uuid,user_id uuid,not_after timestamptz,created_at timestamptz default now(),refreshed_at timestamptz,user_agent text);
create table auth.mfa_factors(user_id uuid,status text);
create table notifications(user_id uuid,title text,body text,link text);
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select current_setting('test.jwt')::jsonb$$;`)
for(const path of ['db/customer_security_snapshot.sql','supabase/migrations/20261221010000_customer_device_alerts.sql'])await db.exec(fs.readFileSync(path,'utf8'))
const a=crypto.randomUUID(),b=crypto.randomUUID(),one=crypto.randomUUID(),two=crypto.randomUUID()
await db.query('insert into auth.users values ($1),($2)',[a,b])
async function login(u=a,d=one,ua='Macintosh Chrome/112 Safari/1',sid=crypto.randomUUID(),aal='aal1'){
 await db.query("select set_config('test.uid',$1,false),set_config('test.jwt',$2,false)",[u,JSON.stringify({session_id:sid,aal})])
 await db.query('insert into auth.sessions(id,user_id) values ($1,$2)',[sid,u])
 await db.query('select customer_record_browser($1,$2)',[d,ua])
 return sid
}
const sid=await login()
await login(a,one,undefined,sid)
await login(a,one,'Macintosh Chrome/130')
await login(a,two,'iPhone Version/17 Safari/1')
await login(b,one)
await login(a,one,'Macintosh Firefox/119')
await db.query("insert into auth.mfa_factors values ($1,'verified')",[a])
await assert.rejects(login(),/Verification required/)
await login(a,one,undefined,undefined,'aal2')
const results=async()=> (await db.query('select title,body from notifications')).rows
console.log(await results())
assert.equal((await results()).length,4)
assert.equal((await db.query("select count(*)::int n from customer_login_history")).rows[0].n,6)
await db.exec("update customer_login_history set started=now()-interval '91 days'")
await login(a,one,undefined,undefined,'aal2')
assert.equal((await results()).length,5)
for(let i=0;i<31;i++)await login(a,one,undefined,undefined,'aal2')
assert.equal((await results()).length,5)
assert.equal((await db.query("select customer_security_snapshot(false) snap")).rows[0].snap.history.length,32)
console.log('PASS')
