import test from 'node:test';
import assert from 'node:assert/strict';
import {reply,validOAuth,client,callback,resource,sku,scope,preview} from '../src/lib/store-mcp.ts';
const product={sku,title:"Press type dishwashing",category:"Kitchen utensils",description:"Press sponge",image:"https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/item.png",checked_at:"2026-12-26T23:58:11.940478+00:00",market:"GB",currency:"USD",sellable:5,retail_cents:2599};
const view={merchant:"TEST",product};
const rpc=(method,params,v=view)=>reply({jsonrpc:"2.0",id:1,method,params},v);
const call=(name,args={},v)=>rpc("tools/call",{name,arguments:args},v);
test("Discovery exposes only read tools",()=>{
  assert.equal(rpc("initialize",{protocolVersion:"2025-06-18"}).result.protocolVersion,"2025-06-18");
  const tools=rpc("tools/list").result.tools;
  assert.deepEqual(tools.map(t=>t.name),["whoami","search_products","get_product","preview_store"]);
  assert(tools.every(t=>t.annotations.readOnlyHint && !t.annotations.destructiveHint));
  assert.equal(call("whoami").result.structuredContent.merchant,"TEST");
  assert.equal(reply({jsonrpc:"2.0",method:"notifications/initialized"},view),null);
});
test("Dispenser flows from search to private preview with the merchant price",()=>{
  assert.deepEqual(call("search_products",{query:"dish soap dispenser"}).result.structuredContent.results,[product]);
  assert.deepEqual(call("get_product",{sku}).result.structuredContent.product,product);
  const page=call("preview_store",{sku}).result.structuredContent;
  assert.equal(page.preview_url,preview);
  assert.equal(page.checkout,false);
  assert.equal(page.published,false);
  assert.equal(page.product.retail_cents,2599);
});
test("Cannot switch merchant, see unselected items, or publish",()=>{
  assert(call("get_product",{sku,org:"X"}).error);
  assert(call("publish",{}).error);
  assert(call("get_product",{sku:"any"}).result.isError);
  assert.deepEqual(call("search_products",{query:"cable"}).result.structuredContent.results,[]);
  for (const denied of [null,{...product,sellable:0},{...product,sku:"other"},{...product,retail_cents:0}]) {
    assert(call("preview_store",{sku},{...view,product:denied}).result.isError);
    assert.deepEqual(call("search_products",{},{...view,product:denied}).result.structuredContent.results,[]);
  }
});
test("Only the pinned client, callback, scope, resource and S256",()=>{
  const auth={client_id:client,redirect_uri:callback,scope,resource,response_type:"code",state:"test",code_challenge:"a".repeat(43),code_challenge_method:"S256"};
  assert(validOAuth(new URLSearchParams(auth)));
  for(const k of Object.keys(auth))assert(!validOAuth(new URLSearchParams({...auth,[k]:""})));
  const dupe=new URLSearchParams(auth);dupe.append("scope",scope);assert(!validOAuth(dupe));
  const exchange={client_id:client,redirect_uri:callback,resource,grant_type:"authorization_code",code:"e".repeat(64),code_verifier:"z".repeat(43)};
  assert(validOAuth(new URLSearchParams(exchange),true));
  for(const k of Object.keys(exchange))assert(!validOAuth(new URLSearchParams({...exchange,[k]:""}),true));
});

test("Reject malformed stock, retail cents, photos and timestamps in all product tools",()=>{
  for(const patch of [{sellable:1.1},{sellable:"5"},{retail_cents:"2599"},{retail_cents:0.1},
    {retail_cents:Infinity},{image:"https://example.org/test.png"},{checked_at:"invalid"}]){
    const v={...view,product:{...product,...patch}};
    assert.deepEqual(call("search_products",{},v).result.structuredContent.results,[]);
    for(const tool of ["get_product","preview_store"])assert(call(tool,{sku},v).result.isError);
  }
});
test("A wider backend response cannot expose supplier, costs or create checkout tools",()=>{
  const v={...view,product:{...product,supplier:"private",cost:1,checkout:true}};
  assert.deepEqual(call("search_products",{},v).result.structuredContent.results,[product]);
  for(const tool of ["get_product","preview_store"])assert.deepEqual(call(tool,{sku},v).result.structuredContent.product,product);
  for(const tool of ["create_order","checkout","confirm_payment"])assert.equal(call(tool,{},v).error.code,-32602);
});
