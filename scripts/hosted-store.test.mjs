import test from "node:test";
import assert from "node:assert/strict";
import {isHostedStorePath,readHostedStore,validHandle,countryLabel,money} from "../src/lib/hosted-store.ts";
const id="12345678-7777-4444-8888-123456789abc";
const row={index:1,title:"Kitchen item",description:"A practical item.",category:"Kitchen",image:"https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/photo.png",priceCents:2499,available:true,goods:50,product_id:id};
const fixture={name:"Home store",headline:"Simple home finds",theme:"sea",country:"GB",email:"hello@example.invalid",returns:"Contact seller.",checkoutEnabled:false,products:[row],orgId:id,secret:"private"};
test("only exact public storefront paths skip account middleware",()=>{
  assert.equal(isHostedStorePath("/s/"+id),true);
  assert.equal(isHostedStorePath("/s/"+id+"/p/20"),true);
  for(const p of ["/s","/s/"+id+"/checkout","/s/"+id+"/p/21","/s/"+id+"/../dashboard","/s/"+id+"/p/1/orders","/dashboard","/s/not-an-id"])assert.equal(isHostedStorePath(p),false);
  assert.equal(validHandle(id),true);
});
test("projection strips internal product IDs, costs, org and secret",()=>{
  const s=readHostedStore(fixture);assert.ok(s);assert.equal(s.checkoutEnabled,false);
  assert.equal(s.products[0].image,row.image);assert.equal(JSON.stringify(s).includes(id),false);assert.equal("goods" in s.products[0],false);
  assert.equal("secret" in s,false);
});
test("rejects checkout enabled and malformed published payload",()=>{
  for(const v of [{...fixture,checkoutEnabled:true},{...fixture,products:[]},{...fixture,email:"bad"},{...fixture,theme:"custom"},{...fixture,products:[{...row,priceCents:-1}]},{...fixture,products:[{...row,index:2}]},{...fixture,products:[{...row,available:1}]}])assert.equal(readHostedStore(v),null);
});
test("non-approved, tokenized and executable image URLs are omitted",()=>{
  for(const image of ["javascript:alert(1)","https://untrusted.example/x.png",row.image+"?token=secret","http://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/x"])assert.equal(readHostedStore({...fixture,products:[{...row,image}]}).products[0].image,null);
});
test("unavailable product remains unavailable and money uses USD",()=>{
  assert.equal(readHostedStore({...fixture,products:[{...row,available:false}]}).products[0].available,false);
  assert.equal(money(2499),"$24.99");assert.equal(countryLabel("GB"),"United Kingdom");
});
