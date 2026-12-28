import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readDraft, priceProduct } from "../src/lib/store-builder.ts";
import { domainRoute, domainName } from "../src/lib/store-domains.ts";
import { checkLifetime, inspectLine, priceFix, unchanged, verified } from "../src/lib/store-readiness.ts";
import { rehearse, scenarios, startTrial, trialStep } from "../src/lib/store-rehearsal.ts";

const id="aaaaaaaa-1111-4000-8000-111111111111";
const other="bbbbbbbb-1111-4000-8000-111111111111";
const handle="cccccccc-1111-4000-8000-111111111111";
const product={id,goodsCents:88,handlingCents:25,title:"Cable",category:"Tech",image:"cable.png",description:"USB cable",minQty:1};
const draft={...readDraft(null),name:"Desk",country:"AE",email:"a@example.com",returns:"Return",productIds:[id],prices:{[id]:899}};
const good=inspectLine(draft,product,484);
const report={revision:4,checkedAt:1000,lines:[good]};

test("refresh includes shipping once, preserves margin and fails closed on missing rates",()=>{
  assert.equal(good.cost,597);
  assert.equal(good.margin,3058);
  assert.equal(good.minimum,null);
  for (const rate of [0,-1,NaN,null,Infinity,1.5,999999999]) {
    const line=inspectLine(draft,product,rate);
    assert.ok(line.issue);
    assert.equal(line.minimum,null);
    assert.throws(()=>startTrial(line));
  }
});
test("minimum price covers fees to the cent and only repairs affected lines",()=>{
  const low={...draft,prices:{[other]:1299,[id]:600}};
  const line=inspectLine(low,product,484);
  assert.equal(line.minimum,729);
  const check={...report,lines:[line]};
  assert.deepEqual(priceFix(low,check,check),{[id]:729,[other]:1299});
  for (const cents of [728,729]) {
    const result=priceProduct(product,{...draft,prices:{[id]:cents}},new Map([[id,{cents:484}]]));
    assert.equal(result.state,cents===729?"ok":"low");
  }
  assert.equal(priceFix(low,check,{...check,revision:5}),null);
  assert.equal(priceFix(low,check,{...check,lines:[inspectLine(low,product,485)]}),null);
  assert.equal(priceFix(draft,report,report),null);
});
test("time, order, price, product and revision changes invalidate checks",()=>{
  assert.ok(verified(report,draft,1000));
  for(const time of [999,1000+checkLifetime])assert.ok(!verified(report,draft,time));
  assert.ok(!verified({...report,lines:[]},draft,1001));
  assert.ok(!verified(report,{...draft,prices:{[id]:800}},1001));
  assert.ok(!verified(report,{...draft,productIds:[other]},1001));
  assert.ok(!unchanged(report,{...report,revision:7}));
  assert.ok(!unchanged(report,{...report,lines:[inspectLine(draft,{...product,image:"new.png"},484)]}));
  assert.ok(!unchanged(report,{...report,lines:[inspectLine(draft,{...product,goodsCents:89,handlingCents:24},484)]}));
});
test("custom domains require literal public names, canonical mappings and an exact host",()=>{
  assert.equal(domainName(" SHOP.Example.com. "),"shop.example.com");
  for(const value of ["*.store.com","localhost","127.0.0.1","shop.local","https://shop.example.com","a.b.c:80","shop.vercel.app",
    "a.octopusb2b.com","foo@shop.example.com","bad..org","-bad.com","bad-.com","../example.org","example.org?x","a.example.com/","a".repeat(64)+".com"])
    assert.equal(domainName(value),null,value);
  const row={domain:"shop.example.com",handle};
  const route=(p,method="GET",config=JSON.stringify([row]),host=row.domain)=>domainRoute(config,host,p,method);
  assert.equal(domainRoute(undefined,"app.octopusb2b.com","/account","GET"),null);
  assert.equal(route("/"),"/s/"+handle);
  for(const path of ["","/","/p/1","/p/20","/pages/faq","/sitemap.xml","/media/"+other+".webp"]) {
    const full="/s/"+handle+path;
    assert.equal(route(full,"HEAD"),full);
  }
  for(const path of ["/api","/dashboard","/sign-in","/s/"+other,"/s/"+handle+"/p/21","/s/"+handle+"/media/invalid.webp"])
    assert.equal(route(path),false);
  for(const config of ["","{}","null",JSON.stringify([row,row]),JSON.stringify([{...row,handle:"wrong"}])])
    assert.equal(route("/","GET",config),false);
  assert.equal(route("/","POST"),false);
  assert.equal(route("/","GET",JSON.stringify([row]),"other.example.com"),false);
});
for(const scenario of Object.keys(scenarios))test("offline order · "+scenario,()=>{
  const result=rehearse(good,scenario);
  assert.equal(result.total,899);
  if(scenario==="Successful delivery")assert.equal(result.stage,"delivered");
  else {
    assert.ok(["cancelled","refunded"].includes(result.stage));
    assert.ok(!result.history.includes("Dispatched"));
  }
  for(const event of ["paid","declined","expired","dispatch","refund"])
    assert.equal(trialStep(result,event,899),result);
});
test("packing needs matching payment and dispatch cannot happen twice",()=>{
  const start=startTrial(good);
  assert.equal(trialStep(start,"pack"),start);
  const paid=trialStep(start,"paid",899);
  assert.equal(trialStep(paid,"paid",899),paid);
  const packed=trialStep(paid,"pack");
  const held=trialStep(packed,"stock lost");
  assert.equal(trialStep(held,"dispatch"),held);
  const dispatched=trialStep(packed,"dispatch");
  assert.equal(trialStep(dispatched,"dispatch"),dispatched);
});

// Use the actual action and server-side price checks with in-memory boundaries.
const mocks={
  "next/headers":"export const cookies=async()=>({get:()=>undefined})",
  "@/lib/viewer":"export const getViewer=async()=>globalThis.lab.viewer",
  "@/lib/builder-catalogue":"export const savedStore=async()=>({saved:globalThis.lab.saved});export const builderRows=async()=>globalThis.lab.rows",
  "@/lib/quote-batch":"export const quoteBatch=async raw=>globalThis.lab.quote(JSON.parse(raw))",
};
registerHooks({resolve(spec,ctx,next){
  if(Object.hasOwn(mocks,spec))return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(mocks[spec])};
  if(spec.startsWith("@/lib/"))return next(new URL("../src/lib/"+spec.slice(6)+".ts",import.meta.url).href,ctx);
  if(spec==="./inventory-actions")return next("./inventory-actions.ts",ctx);
  return next(spec,ctx);
}});
const {inspectInventory}=await import("../src/app/dropship/store-builder/inventory-actions.ts");
const {publishHostedStore}=await import("../src/app/dropship/store-builder/hosted-actions.ts");
const setUp=()=>{
  const lab={
    writes:0,requests:0,
    saved:{draft,can_edit:true,revision:4},
    rows:[{row:{product_id:id,processing_cents:25,category:"Tech",weight_g:20,dimensions_cm:{l:10,w:10,h:2}},
      status:{eligible:true},offer:{...product,goods:88}}],
    results:[{id,status:200,cheapest:{priceMinor:484}}],
    quote({items}){
      lab.requests++;
      assert.deepEqual(items.map(p=>p.id),[id]);
      assert.equal(items[0].parcel.country,"AE");
      return Response.json({results:lab.results});
    },
    viewer:{user:{id:"owner"},orgIds:["one"],supabase:{rpc:async(name,args)=>{
      if(name==="ds_store_get")return {data:lab.saved};
      assert.equal(name,"ds_hosted_store_publish");
      assert.deepEqual(args,{p_revision:4,p_products:[id]});
      lab.writes++;
      return {data:{handle}};
    }}}
  };
  globalThis.lab=lab;
  return lab;
};
test("fresh review is required at the publication boundary",async()=>{
  const lab=setUp();
  const checked=await inspectInventory(draft);
  assert.deepEqual(checked.report?.lines,[good]);
  assert.equal(lab.requests,1);
  for(const entry of [undefined,report,{...checked.report,revision:3}])
    assert.equal((await publishHostedStore(draft,entry)).ok,false);
  lab.results[0].cheapest.priceMinor=485;
  assert.equal((await publishHostedStore(draft,checked.report)).ok,false);
  lab.results[0].cheapest.priceMinor=484;
  lab.rows[0].status={eligible:false,label:"Out of stock"};
  assert.equal((await publishHostedStore(draft,checked.report)).ok,false);
  assert.equal(lab.writes,0);
  lab.rows[0].status={eligible:true};
  assert.equal((await publishHostedStore(draft,checked.report)).ok,true);
  assert.equal(lab.writes,1);
});
test("no quotes for revoked access, stale selection, ambiguous account or missing postcode",async()=>{
  for(const patch of [
    x=>x.viewer.user=null,x=>x.viewer.orgIds=["one","two"],x=>x.saved.can_edit=false,
    x=>x.saved.draft={...draft,productIds:[other]},x=>x.saved.draft={...draft,country:"AU"},
  ]){
    const lab=setUp();patch(lab);
    assert.ok((await inspectInventory(lab.saved.draft.country==="AU"?lab.saved.draft:draft)).error);
    assert.equal(lab.requests,0);
    assert.equal(lab.writes,0);
  }
});
test("failed, duplicate, foreign or missing shipping rows never authorize a sale",async()=>{
  for(const rows of [[],[{id,status:500,cheapest:{priceMinor:1}}],[{id},{id}],[{id:other}]]) {
    const lab=setUp();lab.results=rows;
    assert.ok(!verified((await inspectInventory(draft)).report,draft));
    assert.equal(lab.writes,0);
  }
});
test("revocation during quoting cancels the report",async()=>{
  const lab=setUp();
  lab.quote=()=>{lab.saved={...lab.saved,can_edit:false};return Response.json({results:lab.results});};
  assert.ok((await inspectInventory(draft)).error);
});
