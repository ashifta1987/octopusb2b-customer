import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { readDraft } from "../src/lib/store-builder.ts";
import { checkLifetime } from "../src/lib/store-readiness.ts";
import { draftChecks, paymentPlan, reviewNotes } from "../src/lib/store-payment-review.ts";
import { preflight } from "../scripts/store-payment-preflight.mjs";

const id="aaaaaaaa-1111-4000-8000-111111111111";
const draft={...readDraft(null),name:"Test shop",country:"GB",email:"private@example.test",
  returns:"Private instructions",productIds:[id],prices:{[id]:2599}};
const selected=[{id,title:"Sample",description:"Example",minQty:1,goods:20,
  image:"https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/sample.png"}];
const scope="merchant:own";
const mocks={
  "@/lib/viewer":"export const getViewer=async()=>globalThis.lab.viewer",
  "@/lib/builder-catalogue":"export const savedStore=async()=>globalThis.lab.store",
};
registerHooks({resolve(spec,ctx,next){
  if(Object.hasOwn(mocks,spec))return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(mocks[spec])};
  if(spec.startsWith("@/lib/"))return next(new URL("../src/lib/"+spec.slice(6)+".ts",import.meta.url).href,ctx);
  return next(spec,ctx);
}});
const {checkPaymentAccount:check}=await import("../src/app/dropship/store-builder/payment-review-actions.ts");
function setup(){
  const lab={
    viewer:{user:{id:"merchant"},orgIds:["own"]},staff:false,member:{member_role:"owner"},
    company:{kyc_status:"verified",kyc_valid_until:null,archived_at:null},
    settings:{my_role:"owner",dropship_status:"on",team:[{email:"privileged@example.test"}]},
    store:{saved:{my_products:selected,can_edit:true,revision:4,draft},off:false},calls:[],
  };
  lab.viewer.supabase={
    rpc:async(name,args)=>{
      assert.equal(args,undefined);lab.calls.push(name);
      assert.ok(["is_staff","ds_settings_page"].includes(name));
      return {data:name==="is_staff"?lab.staff:lab.settings,error:lab.error};
    },
    from:table=>{
      lab.calls.push(table);
      const eq={};
      const q={select(){return q},eq(k,v){eq[k]=v;return q},maybeSingle(){return q},returns(){
        if(table==="org_members"){assert.deepEqual(eq,{org_id:"own",user_id:"merchant"});return {data:lab.member}}
        assert.equal(table,"organizations");assert.deepEqual(eq,{id:"own"});return {data:lab.company};
      }};
      return q;
    },
  };
  globalThis.lab=lab;
  return lab;
}
test("payment review uses current company reads only and returns no personal or payment data",async()=>{
  const lab=setup();
  const {review:r}=await check(scope,draft);
  assert.deepEqual(lab.calls,["is_staff","org_members","ds_settings_page","organizations"]);
  assert.deepEqual(r,{revision:4,checkedAt:r.checkedAt,country:"GB",companyVerified:true,
    productsSelected:true,storeDetails:true,dropshippingActive:true});
  assert.doesNotMatch(JSON.stringify(r),/@|merchant|secret|Sample|Private instructions/);
});
test("stale scope, signed-out and multi-company sessions stop before any business reads",async()=>{
  for (const edit of [l=>l.viewer.user=null,l=>l.viewer.user.id="other",l=>l.viewer.orgIds=["other"],
    l=>l.viewer.orgIds=[],l=>l.viewer.orgIds.push("two")]){
    const l=setup();edit(l);
    assert.deepEqual(await check(scope,draft),{error:"session"});assert.deepEqual(l.calls,[]);
  }
});
test("company and dropshipping ownership are both required and staff are excluded",async()=>{
  for(const edit of [l=>l.staff=true,l=>l.member.member_role="editor",l=>l.settings.my_role="marketing",
    l=>l.store.saved.can_edit=false,l=>l.member=null]){
    const l=setup();edit(l);assert.deepEqual(await check(scope,draft),{error:"owner"});
  }
});
test("unknown, missing, archived and failed data never produce an approval",async()=>{
  for(const edit of [l=>l.staff=null,l=>l.company=null,l=>l.company.archived_at="2026-01-01",
    l=>l.company.kyc_valid_until="unknown",l=>l.company.kyc_valid_until="2030-02-30",
    l=>l.store.saved=null,l=>l.store.off=true,l=>l.settings={},l=>l.store.saved.my_products=null,
    l=>l.error={message:"private"},l=>l.viewer.supabase.rpc=()=>{throw Error("private")} ]){
    const l=setup();edit(l);assert.deepEqual(await check(scope,draft),{error:"unavailable"});
  }
});
test("saved revision and draft are checked, including contact and product edits",async()=>{
  const l=setup();
  for(const patch of [{email:"other@example.test"},{productIds:[]},{country:"AE"},{prices:{[id]:3000}}])
    assert.deepEqual(await check(scope,{...draft,...patch}),{error:"draft"});
  l.store.saved.revision=0;assert.deepEqual(await check(scope,draft),{error:"draft"});
});
test("expired KYC, paused service and removed selections are reported as incomplete",async()=>{
  const l=setup();l.company.kyc_valid_until="2020-01-01";l.settings.dropship_status="paused";l.store.saved.my_products=[];
  const {review:r}=await check(scope,draft);
  assert.equal(r.companyVerified,false);assert.equal(r.dropshippingActive,false);assert.equal(r.productsSelected,false);
  assert.equal(draftChecks({...draft,email:"bad"},selected).storeDetails,false);
  assert.equal(draftChecks({...draft,productIds:[id,id]},selected).productsSelected,false);
  assert.equal(draftChecks(draft,[{...selected[0],minQty:2}]).productsSelected,false);
});
test("both onboarding paths stay blocked even with every Octopus check passed",async()=>{
  setup();
  const {review:r}=await check(scope,draft);
  const inventory={country:"GB",postcode:"",revision:4,feeBp:300,checkedAt:r.checkedAt,
    lines:[{id,retail:2599,delivery:718,cost:763,margin:6764,terms:{serviceCode:"TEST",serviceName:"Sample"}}]};
  for (const path of ["existing","new"]) {
    const plan=paymentPlan(r,draft,inventory,path);
    assert.equal(plan.passed,6);assert.equal(plan.provider,"unverified");assert.equal(plan.checkout,false);
    assert.match(plan.pending[0],path==="existing"?/Partner approval/:/eligibility/);
    const notes=reviewNotes(r,plan,path);
    assert.match(notes,/Checkout off/);assert.doesNotMatch(notes,/@|merchant:own|Sample|Private instructions|2599|aaaaaa/);
    for(const report of [undefined,{...inventory,revision:5},{...inventory,checkedAt:r.checkedAt-checkLifetime}])
      assert.equal(paymentPlan(r,draft,report,path).passed,5);
    for (const t of [r.checkedAt-1,r.checkedAt+checkLifetime]) assert.equal(paymentPlan(r,draft,inventory,path,t),null);
  }
});
test("merchant review has no payment, connection, secret or data mutation transport",()=>{
  for(const file of ["app/dropship/store-builder/payment-review-actions.ts","components/store-builder/PaymentReview.tsx","lib/store-payment-review.ts"]){
    const source=readFileSync(new URL("../src/"+file,import.meta.url),"utf8");
    assert.doesNotMatch(source,/\bfetch\s*\(|process\.env|merchant-sandbox|airwallex\.com|\.insert\(|\.upsert\(|\.delete\(|\.update\(|localStorage|sessionStorage|@airwallex/);
  }
});
test("operator metadata excludes other branches, rejects values and cannot authorise checkout",()=>{
  const branch="pilot";
  const key="AW_PARTNER_SANDBOX_CLIENT_ID";
  const descriptor={key,gitBranch:branch,target:["preview"]};
  assert.throws(()=>preflight([{...descriptor,value:"private"}],branch));
  assert.throws(()=>preflight([], "main"));
  assert.ok(preflight([{...descriptor,gitBranch:"another"}],branch).missing.includes(key));
  for(const target of [["production"],["preview","production"]]){
    const r=preflight([{...descriptor,target}],branch);
    assert.deepEqual(r.misplaced,[key]);assert.ok(r.missing.includes(key));
  }
  const keys=preflight([],branch).missing;
  const full=keys.map(key=>({...descriptor,key}));
  const result=preflight([...full,{...descriptor,key:"MERCHANT_PAYMENT_SANDBOX"}],branch);
  assert.deepEqual(result.missing,[]);assert.equal(result.decision,"hold");assert.equal(result.providerAccess,"unverified");
  assert.equal(result.checkout,"off");assert.deepEqual(preflight([...full,descriptor],branch).duplicates,[key]);
});
