import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as shipping from "../src/lib/shipping-parcel.ts";

import { publicPolicy } from "../src/components/destination-guide.ts";

const product = {weightG:350, billedWeightG:500, hasBattery:false, hasLiquid:false, hasPowder:false, hasMagnet:false};
const box = {l:"24", w:10.5, h:9.8};
const parcel = {country:"US", weightG:350, lengthCm:24, widthCm:11, heightCm:10, battery:false, liquid:false};

test("catalogue estimates use master data and send actual grams and whole centimetres",()=>{
  const result=shipping.productParcel(product,box,"US");
  assert.deepEqual(result.trial,parcel);
  assert.equal(result.referenceG,500);
  assert.equal(result.volumeG,494);
  assert.deepEqual(shipping.referenceWeight(28,[11,11,3]),{volumeG:73,referenceG:100});
  assert.deepEqual(shipping.referenceWeight(350,[40,30,20]),{volumeG:4800,referenceG:4800});
  assert.equal(shipping.referenceWeight(540,[1,1,1]).referenceG,600);
  assert.equal(shipping.productParcel(product,{l:1,w:2},"US"),null);
  for(const flags of [{hasBattery:true,hasLiquid:true},{hasMagnet:true},{hasPowder:true}])
    assert.equal(shipping.productParcel({...product,...flags},box,"US").trial,null);
  assert.equal(shipping.productParcel({...product,hasBattery:true},box,"US").trial.battery,true);
});
test("worldwide selection, postcode gates and duty terms",()=>{
  assert.equal(new Set(shipping.destinations).size,249);
  assert.ok(shipping.isDutyPaid(" ddp "));
  for(const term of [null,"","DAP","DDU"]) assert.ok(!shipping.isDutyPaid(term));
  for(const country of ["AU","MY","PH","AR"]){
    assert.equal(shipping.parseTrial(JSON.stringify({...parcel,country,postcode:" "})),null);
    assert.equal(shipping.parseTrial(JSON.stringify({...parcel,country,postcode:" 2000 "})).postcode,"2000");
  }
  for(const fields of [{country:"XX"},{weightG:0},{weightG:30001},{lengthCm:1.5},{widthCm:301},
    {heightCm:null},{postcode:"abc!?"},{postcode:null},{battery:true,liquid:true},{service:"forced"}])
    assert.equal(shipping.parseTrial(JSON.stringify({...parcel,...fields})),null);
});
test("only valid customer parcels consume tickets and only live USD service prices leave the proxy",async t=>{
  const route={};
  const code=ts.transpileModule(readFileSync("src/app/api/shipping-trial/route.ts","utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText;
  let user=null,tickets=0,issued="valid",options=[],calls=0;
  const supabase={rpc:async name=>{assert.equal(name,"issue_shipping_trial");tickets++;return {data:issued}}};
  new Function("exports","require",code)(route,k=>({
    "@/components/destination-guide":{publicPolicy},
    "@/lib/shipping-parcel":shipping,"@/lib/viewer":{getUser:async()=>user},
    "@/lib/supabase/server":{createClient:async()=>supabase},
    "@/lib/hosts":{appUrl:()=> "https://hq.example/quote"}
  })[k]);
  t.mock.method(globalThis,"fetch",async(url,args)=>{
    calls++;
    assert.equal(url,"https://hq.example/quote");
    assert.deepEqual(JSON.parse(args.body),{ticket:"valid",parcel:{...parcel,postcode:""}});
    return Response.json({options});
  });
  const post=(body=JSON.stringify(parcel))=>route.POST(new Request("https://app.example",{method:"POST",body}));
  assert.equal((await post()).status,401);
  user={};
  for(const input of ["{","null","{}","x".repeat(801)])assert.equal((await post(input)).status,400);
  assert.equal(tickets,0);
  issued="verification";assert.equal((await post()).status,403);
  issued="limited";assert.equal((await post()).status,429);assert.equal(calls,0);
  issued="valid";
  const ok={source:"live",currency:"USD",priceMinor:1350,serviceCode:"OCT-SAV",serviceName:"internal name"};
  options=[{...ok,currency:"CNY"},{...ok,priceMinor:0},{...ok,source:"card"},{...ok,priceMinor:1.2}];
  assert.equal((await post()).status,503);
  options.push(ok);
  const result=await post();
  assert.equal(result.headers.get("cache-control"),"private, no-store");
  assert.deepEqual(await result.json(),{options:[{...ok,dutyTerms:null,serviceName:"Octopus Saver"}]});
  options=[];assert.deepEqual(await (await post()).json(),{options:[]});
});

test("separator-only and truncated postcodes are never priced", () => {
  for (const country of ["AU", "US"]) {
    for (const postcode of ["---", " - - ", "0".repeat(21)]) {
      assert.equal(shipping.parseTrial(JSON.stringify({...parcel, country, postcode})), null);
    }
    assert.equal(shipping.validPostcode(country, "0200"), true);
  }
});

test("reference weight rounds the larger of actual and volumetric grams up to 100 g", () => {
  for (const [grams, box, volumeG, referenceG] of [
    [1200, [30, 20, 10], 1200, 1200],
    [1201, [30, 20, 10], 1200, 1300],
    [350, [30, 20, 10.1], 1212, 1300],
  ]) {
    assert.deepEqual(shipping.referenceWeight(grams, box), {volumeG, referenceG});
  }
});
