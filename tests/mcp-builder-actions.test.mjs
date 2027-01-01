import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {randomUUID} from "node:crypto";
import {calculate} from "../src/lib/mcp-pricing.ts";

const fixtures={
  "@/lib/viewer":"getViewer",
  "@/lib/quote-batch":"quoteBatch",
  "../../stores/actions":"marketProducts"
};
const hooks=registerHooks({
  resolve(spec,ctx,next){
    if(spec==="@/lib/shipping-parcel"||spec==="@/lib/mcp-pricing"||spec==="@/lib/mcp-brief")
      return next(new URL("../src/"+spec.slice(2)+".ts",import.meta.url).href,ctx);
    if(Object.hasOwn(fixtures,spec)){
      const name=fixtures[spec];
      const source="export const "+name+"=(...args)=>globalThis.mcpTest."+name+"(...args)";
      return {url:"data:text/javascript,"+encodeURIComponent(source),shortCircuit:true};
    }
    return next(spec,ctx);
  }
});
const {loadOffers,buildCatalogue}=await import("../src/app/dropship/connected-sites/build/actions.ts");
hooks.deregister();

test("builder checks owner and re-quotes only selected rows before the atomic operation", async t=>{
  const writes=[],batches=[];
  let owner=true,delivery=200;
  const products=Array.from({length:25},()=>({id:randomUUID(),title:"Test",goodsCents:500,handlingCents:50}));
  const market={country:"GB",postcode:"",name:"House"};
  const created={id:randomUUID(),handle:randomUUID(),count:1};
  globalThis.mcpTest={
    getViewer:async()=>({user:{},orgIds:["org"],supabase:{
      rpc:async(fn,args)=>{
        if(fn==="ds_site_manage")return owner?{data:[]}:{error:"OWNER_REQUIRED"};
        assert.equal(fn,"ds_build_catalogue");
        writes.push(args);
        return {data:created};
      }
    }}),
    marketProducts:async country=>{
      assert.equal(country,market.country);
      return {products,items:products.map(({id})=>({id,parcel:{country}}))};
    },
    quoteBatch:async raw=>{
      const {items}=JSON.parse(raw);
      batches.push(items.length);
      return Response.json({results:items.map(({id})=>({id,status:200,cheapest:{priceMinor:delivery}}))});
    }
  };
  t.after(()=>{delete globalThis.mcpTest});
  const rows=await loadOffers(market);
  assert.deepEqual(batches,[24,1]);
  const {price,cost}=calculate(rows[0],30);
  const plan={...market,selected:[{target:30,id:rows[0].id,price,cost}],request:randomUUID(),consent:true};
  assert("error" in await buildCatalogue({...plan,consent:false}));
  assert("error" in await buildCatalogue({...plan,selected:[...plan.selected,...plan.selected]}));
  owner=false;
  assert.equal(await loadOffers(market),null);
  assert("error" in await buildCatalogue(plan));
  owner=true;
  delivery++;
  assert("error" in await buildCatalogue(plan));
  assert.equal(writes.length,0);
  delivery--;
  assert.deepEqual(await buildCatalogue(plan),created);
  assert.deepEqual(batches,[24,1,1,1]);
  assert.deepEqual(writes,[{p_request:plan.request,p_name:market.name,p_country:"GB",p_public:true,
    p_products:[{id:products[0].id,price}]}]);
});
