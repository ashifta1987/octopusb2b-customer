// Exercise the actual reader migration against synthetic customer data.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createStoreFixture} from './store-db-fixture.mjs';
const {db,org,user,variant,id}=await createStoreFixture();
const read=async (s,...args)=>(await db.query('select '+s+' as r',args)).rows[0].r;
const verifier="a".repeat(50),challenge=createHash("sha256").update(verifier).digest("base64url");
await db.exec('set role anon');
await assert.rejects(read("store_mcp_consent('approve',$1)",challenge),/permission denied/);
await assert.rejects(db.query('select * from store_mcp.grants'),/permission denied/);
await db.exec('set role authenticated');
const {code}=await read("store_mcp_consent('approve',$1)",challenge);
await db.exec('set role anon');
const exchange=v=>read("store_mcp_exchange($1,$2)",code,v);
assert.equal(await exchange("b".repeat(50)),null);
const token=await exchange(verifier);
assert.equal(token.length,64);
assert.equal(await exchange(verifier),null);
assert.equal(await read('store_mcp_read($1)',code),null);
const view=()=>read("store_mcp_read($1)",token);
const data=await view();
assert.equal(data.product.retail_cents,2599);
assert.equal(data.product.sellable,5);
assert(!('goods' in data.product));
await db.exec('reset role');
for(const sql of ["delete from dropship_import_list","update dropship_import_list set org_id=gen_random_uuid()","update dropship_import_list set variant_id=gen_random_uuid()","update dropship_products set sourced_from_rfq_id=gen_random_uuid()","update dropship_products set is_test=true","update dropship_variants set stock_status='out'","update dropship_stores set draft='{}'",`insert into dropship_listings values ('${variant}','${org}','${id}'); insert into dropship_listing_variants values ('${variant}','${org}','${variant}',false)`]){
  await db.exec("begin;"+sql);assert.equal((await view()).product,null,sql);await db.exec("rollback");
}
for(const sql of ["delete from auth.sessions","update organizations set kyc_status='pending'","update organizations set buyer_code='other'","update company_services set status='paused'","update org_members set member_role='viewer'","update store_mcp.grants set expires=now()","insert into auth.mfa_factors select id,'verified' from auth.users"]){
  await db.exec("begin;"+sql);assert.equal(await view(),null,sql);await db.exec("rollback");
}
await read("store_mcp_consent('revoke')");
assert.equal(await view(),null);
await db.close();
