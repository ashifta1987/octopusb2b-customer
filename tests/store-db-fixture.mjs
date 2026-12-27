// Only in-memory PGlite. No URLs, credentials, or connections to hosted systems.
import {PGlite} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';

export async function createStoreFixture() {
const db=new PGlite();
const user=randomUUID(),org=randomUUID(),sid=randomUUID(),variant=randomUUID(),id="652ac5a5-272d-48ec-be57-e8c40b98fa54";
await db.exec(`
create role anon; create role authenticated;create schema auth;
create table auth.users(id uuid primary key,deleted_at timestamptz,banned_until timestamptz);
create table auth.sessions(id uuid,user_id uuid,not_after timestamptz,aal text);
create table auth.mfa_factors(user_id uuid,status text);
create table public.organizations(id uuid primary key,buyer_code text,kyc_status text,archived_at timestamptz,kyc_valid_until date);
create table org_members(org_id uuid,user_id uuid,member_role text);
create table user_roles(user_id uuid,role_code text);
create table suppliers(user_id uuid);
create table company_services(org_id uuid,service text,status text);
create table dropship_products(id uuid,model_no text,stock_status text,source_type text,fulfilment_type text,division_id int,sourced_from_rfq_id uuid,visible_to_org_id uuid,status text,is_test boolean);
create table dropship_stores(org_id uuid,draft jsonb);
create table dropship_variants(id uuid,product_id uuid,model_no text,pool_kind text,private_owner_id uuid,stock_status text);
create table dropship_import_list(org_id uuid,division_id int,product_id uuid,variant_id uuid);
create table dropship_listings(id uuid,org_id uuid,product_id uuid);
create table dropship_listing_variants(listing_id uuid,org_id uuid,variant_id uuid,include boolean);
create function auth.uid() returns uuid language sql as $$select '${user}'::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select '{"session_id":"${sid}"}'::jsonb$$;
create function my_org_ids() returns setof uuid language sql as $$select '${org}'::uuid$$;
create function assert_dropship_new_activity() returns uuid language sql as $$select '${org}'::uuid$$;
create function ds_team_role(uuid,uuid) returns text language sql as $$select 'owner'$$;
create function user_is_staff(uuid) returns boolean language sql as $$select false$$;
create function division_id_of(text) returns int language sql as $$select 1$$;
create table simulated_inventory(variant uuid primary key,units int not null check(units>=0));
insert into simulated_inventory values ('${variant}',5);
create function ds_variant_sellable_qty(uuid) returns int language sql as $$select units from public.simulated_inventory where variant=$1$$;
create function ds_store_offer(uuid,uuid) returns jsonb language sql as $$select '{"minQty":1,"image":"https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/test.png","goods":20,"title":"Dispenser"}'::jsonb$$;
insert into auth.users(id) values('${user}');
insert into auth.sessions values('${sid}','${user}',null,'aal1');
insert into organizations values('${org}','BUYER-1123','verified',null,null);
insert into org_members values('${org}','${user}','owner');
insert into company_services values('${org}','dropship','on');
insert into dropship_products values('${id}','DS-000056','in_stock','own_warehouse','fast_ship',1,null,null,'active',false);
insert into dropship_stores values('${org}','{"country":"GB","productIds":["${id}"],"prices":{"${id}":2599}}');
insert into dropship_variants values('${variant}','${id}','DS-000056-01','public',null,'in_stock');
insert into dropship_import_list values('${org}',1,'${id}','${variant}');
`);
await db.exec(readFileSync('supabase/migrations/20261227000100_store_mcp_reader.sql','utf8'));
return {db,org,user,sid,variant,id};
}

// The partner sandbox uses a private staging copy. Keep the public reader
// fixture separate so neither test suite can accidentally pass on the wrong SKU.
export async function setupZayadPilot({db,org,variant}) {
  const twin='619abf65-ac16-4e82-bebc-446634439488';
  await db.query("update dropship_products set model_no='DS-001924',is_test=true,visible_to_org_id=$1",[org]);
  await db.query("update dropship_variants set id=$1,model_no='DS-001924-01' where id=$2",[twin,variant]);
  await db.query('update dropship_import_list set variant_id=$1 where variant_id=$2',[twin,variant]);
  await db.query('update simulated_inventory set variant=$1 where variant=$2',[twin,variant]);
  await db.exec("create function public.ds_org_read() returns uuid language sql as $$select '"+org+"'::uuid$$");
  await db.exec(readFileSync('sandbox/payment-settings.sql','utf8'));
  await db.exec(readFileSync('sandbox/zayad-availability.sql','utf8'));
  await db.query('insert into merchant_sandbox.pilots values ($1)',[org]);
}
