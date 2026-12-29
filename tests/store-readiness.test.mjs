import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { candidate } from "../src/lib/store-review.ts";
import { readDraft, priceProduct } from "../src/lib/store-builder.ts";
import { domainRoute, domainName } from "../src/lib/store-domains.ts";
import { checkLifetime, inspectLine, priceFix, shippingLimit, unchanged, verified } from "../src/lib/store-readiness.ts";
import { rehearse, scenarios, startTrial, trialStep } from "../src/lib/store-rehearsal.ts";

const id="aaaaaaaa-1111-4000-8000-111111111111";
const other="bbbbbbbb-1111-4000-8000-111111111111";
const handle="cccccccc-1111-4000-8000-111111111111";
const product={id,goodsCents:88,handlingCents:25,title:"Cable",category:"Tech",image:"cable.png",description:"USB cable",minQty:1};
const draft={...readDraft(null),name:"Desk",country:"AE",email:"a@example.com",returns:"Return",productIds:[id],prices:{[id]:899}};
const terms={serviceCode:"OCT-SAV",serviceName:"Octopus Saver",daysMin:5,daysMax:25,dutyTerms:"DAP"};
const good={...inspectLine(draft,product,484),terms};
const report={country:draft.country,postcode:"",feeBp:draft.feeBp,revision:4,checkedAt:1000,lines:[good]};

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
  "@/lib/hosted-store-server":"export const readPublicStore=async handle=>globalThis.lab.live",
  "next/headers":"export const cookies=async()=>({get:()=>undefined})",
  "@/lib/viewer":"export const getViewer=async()=>globalThis.lab.viewer",
  "@/lib/builder-catalogue":"export const savedStore=async()=>({saved:globalThis.lab.saved});export const builderRows=async()=>globalThis.lab.rows",
  "@/lib/quote-batch":"export const quoteBatch=async raw=>globalThis.lab.quote(JSON.parse(raw))",
};
registerHooks({resolve(spec,ctx,next){
  if(Object.hasOwn(mocks,spec))return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(mocks[spec])};
  if(spec.startsWith("@/lib/"))return next(new URL("../src/lib/"+spec.slice(6)+".ts",import.meta.url).href,ctx);
  if(spec==="./hosted-actions")return next("./hosted-actions.ts",ctx);
  if(spec==="./inventory-actions")return next("./inventory-actions.ts",ctx);
  return next(spec,ctx);
}});
const {inspectInventory}=await import("../src/app/dropship/store-builder/inventory-actions.ts");
const {reviewWebsite}=await import("../src/app/dropship/store-builder/review-actions.ts");
const {publishHostedStore,hostedStoreStatus,unpublishHostedStore}=await import("../src/app/dropship/store-builder/hosted-actions.ts");
const setUp=()=>{
  const lab={
    writes:0,requests:0,
    live:null,
    saved:{draft,can_edit:true,revision:4,my_products:[{
      ...product,goods:88,internal:"private-cost-data",
      image:"https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/cable.png",
    }]},
    rows:[{row:{product_id:id,processing_cents:25,category:"Tech",weight_g:20,dimensions_cm:{l:10,w:10,h:2}},
      status:{eligible:true},offer:{...product,goods:88}}],
    results:[{id,status:200,cheapest:{priceMinor:484,...terms}}],
    quote({items}){
      lab.requests++;
      assert.deepEqual(items.map(p=>p.id),[id]);
      assert.equal(items[0].parcel.country,"AE");
      return Response.json({results:lab.results});
    },
    viewer:{user:{id:"owner"},orgIds:["one"],supabase:{rpc:async(name,args)=>{
      if(name==="ds_store_get")return {data:lab.saved};
      if(name==="ds_hosted_store_status")return {data:{handle:lab.live?handle:null}};
      if(name==="ds_store_unpublish"){
        lab.live=null;
        return {data:{ok:true}};
      }
      assert.equal(name,"ds_builder_publish_checked");
      assert.deepEqual(args,{p_revision:4,p_products:[id],p_previous:[],p_removed:[]});
      lab.writes++;
      lab.live=candidate(lab.saved.draft,lab.saved.my_products,new Set([id]));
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
    assert.equal((await publishHostedStore(draft,entry,[],[])).ok,false);
  assert.equal((await publishHostedStore(draft,checked.report,[other],[])).ok,false);
  assert.equal((await publishHostedStore(draft,checked.report,[],[other])).ok,false);
  lab.results[0].cheapest.priceMinor=485;
  assert.equal((await publishHostedStore(draft,checked.report,[],[])).ok,false);
  lab.results[0].cheapest.priceMinor=484;
  lab.rows[0].status={eligible:false,label:"Out of stock"};
  assert.equal((await publishHostedStore(draft,checked.report,[],[])).ok,false);
  assert.equal(lab.writes,0);
  lab.rows[0].status={eligible:true};
  assert.equal((await publishHostedStore(draft,checked.report,[],[])).ok,true);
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

test("delivery ceiling uses whole-cent rounding and never substitutes a missing quote",()=>{
  for (const feeBp of [0,1,299,300,1999,2000]) {
    for (const retail of [299,999,2599,10000,999999999]) {
      const limit=shippingLimit(retail,88,25,feeBp);
      const d={...draft,feeBp,prices:{[id]:retail}};
      assert.equal(inspectLine(d,product,limit).issue,"");
      const over=inspectLine(d,product,limit+1);
      assert.equal(over.issue,retail===999999999 ? "Price outside supported range" : "Below 15% margin");
      assert.equal(priceProduct(product,d,new Map([[id,{cents:limit+1}]])).state,"low");
      const missing=inspectLine(d,product,null);
      assert.equal(missing.shippingLimit,limit);
      assert.equal(missing.issue,"Delivery quote unavailable");
      assert.throws(()=>startTrial(missing));
    }
  }
  assert.equal(shippingLimit(2599,20,25,300),2086);
  assert.equal(shippingLimit(100,100,25,300),0);
  for (const n of [null,0,NaN,-1,1.5,1000000000]) assert.equal(shippingLimit(n,88,25,300),null);
});

test("equal prices cannot carry approval across destinations, services, duties or delivery windows",async()=>{
  const lab=setUp();
  const {report:checked}=await inspectInventory(draft);
  for (const patch of [{country:"GB"},{postcode:"12345"},{feeBp:0}]) {
    assert.equal((await publishHostedStore(draft,{...checked,...patch},[],[])).ok,false);
  }
  for (const patch of [{daysMax:26},{dutyTerms:"DDP"},{serviceCode:"OCT-LGT"},{serviceName:"Other"}]) {
    lab.results[0].cheapest={priceMinor:484,...terms,...patch};
    assert.equal((await publishHostedStore(draft,checked,[],[])).ok,false);
  }
  assert.equal(lab.writes,0);
});

test("malformed delivery terms hold the item while unspecified timing stays explicit",async()=>{
  const lab=setUp();
  for (const patch of [{daysMin:-1},{daysMax:3},{daysMin:"5"},{serviceCode:" "},{serviceName:null},{dutyTerms:"unknown"}]){
    lab.results[0].cheapest={priceMinor:484,...terms,...patch};
    const {report:r}=await inspectInventory(draft);
    assert.equal(r.lines[0].issue,"Delivery quote unavailable");
    assert.equal(verified(r,draft),false);
  }
  lab.results[0].cheapest={priceMinor:484,...terms,daysMin:null,daysMax:null,dutyTerms:null};
  assert.equal(verified((await inspectInventory(draft)).report,draft),true);
  assert.equal(lab.writes,0);
});

test("a stock or packaging change during a quote invalidates the saved review",async()=>{
  for (const change of [x=>x.status.eligible=false,x=>x.row.processing_cents++,x=>x.row.weight_g++,x=>x.offer.goods++]){
    const lab=setUp();
    const {report:r}=await inspectInventory(draft);
    lab.quote=()=>{change(lab.rows[0]);return Response.json({results:lab.results});};
    assert.equal((await publishHostedStore(draft,r,[],[])).ok,false);
    assert.equal(lab.writes,0);
  }
});

test("a check expiring while the merchant waits for the second quote stops publication",async()=>{
  const lab=setUp();
  const clock=Date.now;
  let now=clock();
  try {
    Date.now=()=>now;
    const {report:r}=await inspectInventory(draft);
    now+=checkLifetime-1;
    lab.quote=()=>{now++;return Response.json({results:lab.results})};
    assert.equal((await publishHostedStore(draft,r,[],[])).ok,false);
    assert.equal(lab.writes,0);
  } finally { Date.now=clock; }
});

test("merchant launch rehearsal keeps checkout off and withdrawal preserves the draft",async()=>{
  const lab=setUp();
  const initial=structuredClone(lab.saved);
  const review=await reviewWebsite(draft);
  assert.equal(review.ok,true);
  assert.equal(review.published,false);
  assert.equal(review.count,1);
  const {report:checked}=await inspectInventory(draft);
  assert.equal(checked.revision,review.revision);
  assert.equal(lab.writes,0);
  assert.deepEqual(await publishHostedStore(draft,checked,[],[]),{ok:true,handle});
  assert.deepEqual(await hostedStoreStatus(),{ok:true,handle});
  assert.equal(lab.live.checkoutEnabled,false);
  assert.equal(lab.live.products[0].priceCents,899);
  assert.ok(!JSON.stringify(lab.live).includes(id));
  assert.doesNotMatch(JSON.stringify(lab.live),/private-cost-data|goodsCents|handlingCents|feeBp/);
  const comparison=await reviewWebsite(draft);
  assert.equal(comparison.published,true);
  assert.ok(comparison.rows.length>0);
  assert.ok(comparison.rows.every(row=>!row.changed));
  lab.saved.revision++;
  assert.equal((await publishHostedStore(draft,checked,[],[])).ok,false);
  assert.equal(lab.writes,1);
  const savedBeforeWithdrawal=structuredClone(lab.saved);
  assert.deepEqual(await unpublishHostedStore(),{ok:true,handle:null});
  assert.deepEqual(await hostedStoreStatus(),{ok:true,handle:null});
  assert.deepEqual(lab.saved,savedBeforeWithdrawal);
  assert.deepEqual(lab.saved.draft,initial.draft);
  assert.equal((await reviewWebsite(draft)).published,false);
});

for(const [field,value] of [["name","!!!"],["email","invalid"],["returns","   "]]){
  test("merchant launch rejects invalid "+field+" before calling publication",async()=>{
    const lab=setUp();
    const changed={...draft,[field]:value};
    lab.saved.draft=changed;
    const {report:checked}=await inspectInventory(changed);
    assert.ok(checked);
    assert.equal((await publishHostedStore(changed,checked,[],[])).ok,false);
    assert.equal(lab.writes,0);
    assert.equal((await reviewWebsite(changed)).ok,false);
  });
}
