import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({resolve(specifier, context, nextResolve) {
  if (specifier === "./store-builder" && context.parentURL?.endsWith("/store-agent.ts")) {
    return nextResolve(new URL("../src/lib/store-builder.ts", import.meta.url).href, context);
  }
  return nextResolve(specifier, context);
}});
const { EMPTY_DRAFT, readyToDropship } = await import("../src/lib/store-builder.ts");
const { prepareStore, canApply, previewStore, suggestedConcept, validateConcept } = await import("../src/lib/store-agent.ts");

const id=(n)=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
const p=(n, patch={})=>({
  id:id(n),title:"Demo "+n,description:"Fictional sample",category:"Kitchen",image:null,
  minQty:1,goodsCents:300,handlingCents:50,...patch,
});
const products=[p(1),p(2),p(3,{minQty:3}),p(4,{category:"Cables"}),p(5,{goodsCents:-100}),p(6,{image:"javascript:alert(1)"})];
const shipping=new Map([1,3,4,5,6].map(n=>[id(n),{cents:400,daysMin:null,daysMax:null}]));
const current={...EMPTY_DRAFT,country:"GB",email:"merchant@example.invalid",returns:"Merchant policy"};
const preferences={name:"Mumuz",focus:"Kitchen",count:5,marginBp:2500,theme:"sea"};
const input={products,shipping,phase:"ready",current,country:"GB",preferences};
test("reuses real pricing logic; skips missing shipping, invalid cost and multi-unit MOQ",()=>{
  const r=prepareStore(input);
  assert.deepEqual(r.lines.map(x=>x.id),[id(1),id(6)]);
  assert.equal(r.lines.every(x=>x.marginBp>=2500 && x.price%100===99),true);
  assert.equal(r.excluded.length,3);
  assert.equal(r.draft.email,current.email);
  assert.equal(r.draft.returns,current.returns);
  assert.equal(r.draft.feeBp,current.feeBp);
});
test("does not mutate original draft or catalogue",()=>{
  const before=JSON.stringify(input.current); const rows=JSON.stringify(products);
  prepareStore(input); assert.equal(JSON.stringify(input.current),before); assert.equal(JSON.stringify(products),rows);
});
test("blocks pending, error, verification, limited and idle shipping",()=>{
  for(const phase of ["loading","error","verification","limited","idle"]) assert.throws(()=>prepareStore({...input,phase}),/verified live/);
});
test("never selects outside the supplied catalogue or category",()=>{
  const r=prepareStore(input);
  assert.ok(r.lines.every(x=>products.some(p=>p.id===x.id && p.category==="Kitchen")));
  assert.throws(()=>prepareStore({...input,preferences:{...preferences,focus:"Sourcing"}}));
});
test("stores no quote, price or stock guess",()=>{
  const r=prepareStore({...input,shipping:new Map()});
  assert.equal(r.lines.length,0);assert.deepEqual(r.draft.prices,{});
  assert.equal(canApply(r,r),false);
});
test("preserves safe existing manual price only for same country",()=>{
  const draft={...current,productIds:[id(1)],prices:{[id(1)]:9999}};
  const r=prepareStore({...input,current:draft});
  assert.equal(r.draft.prices[id(1)],9999);
  const other=prepareStore({...input,current:draft,country:"AE"});
  assert.notEqual(other.draft.prices[id(1)],9999);
});
test("approval requires identical proposal and current draft",()=>{
  const r=prepareStore(input);
  assert.equal(canApply(r,prepareStore(input)),true);
  assert.equal(canApply(r,prepareStore({...input,current:{...current,name:"Changed"}})),false);
  const changed=new Map(shipping);changed.set(id(1),{cents:900,daysMin:null,daysMax:null});
  assert.equal(canApply(r,prepareStore({...input,shipping:changed})),false);
});
test("preview strips internal ids, costs, payment account, margin and profit",()=>{
  const r=prepareStore(input);const view=previewStore(r);
  assert.equal(view.checkoutEnabled,false);
  assert.deepEqual(Object.keys(view.items[0]).sort(),["category","image","price","title"]);
  assert.equal(view.items[1].image,null);
  assert.equal(JSON.stringify(view).includes(id(1)),false);
});
test("validates model concept, disallows supplier identity and changing requested brand",()=>{
  assert.throws(()=>validateConcept({ name:"Octopus",headline:"X",theme:"sea"}));
  assert.throws(()=>validateConcept({ name:"Mumuz",headline:"<script>alert(1)</script>",theme:"sea"}));
  assert.throws(()=>prepareStore({...input,modelConcept:{name:"Changed",headline:"Simple",theme:"sea"}}));
  const r=prepareStore({...input,modelConcept:{name:"Mumuz",headline:"Home essentials",theme:"clay"}});
  assert.equal(r.source,"model-assisted");assert.equal(r.draft.theme,"clay");
});
test("empty brand has deterministic suggestion",()=>{
  assert.equal(suggestedConcept({...preferences,name:""}).name,"Haven & Home");
});
test("enforces limits",()=>{
  for(const patch of [{count:21},{marginBp:100},{marginBp:9000},{name:"<img>"}])
    assert.throws(()=>prepareStore({...input,preferences:{...preferences,...patch}}));
  assert.throws(()=>prepareStore({...input,current:{...current,feeBp:2001}}));
});
test("manual user prices below requested margin are not kept",()=>{
  const r=prepareStore({...input,current:{...current,productIds:[id(1)],prices:{[id(1)]:500}}});
  assert.ok(r.draft.prices[id(1)]>500);
  assert.ok(r.lines[0].marginBp>=2500);
});

test("catalogue eligibility excludes extended and unknown inventory",()=>{
  const ready={ready_to_ship:true,qc_passed:true};
  assert.equal(readyToDropship({stock_status:"extended"},ready),false);
  assert.equal(readyToDropship({stock_status:"in_stock"},undefined),false);
  assert.equal(readyToDropship({stock_status:"low"},{ready_to_ship:true,qc_passed:false}),false);
  assert.equal(readyToDropship({stock_status:"in_stock"},ready),true);
});
test("empty eligible catalogue creates no applicable proposal",()=>{
  const proposal=prepareStore({...input,products:[],preferences:{...preferences,focus:""}});
  assert.equal(canApply(proposal,proposal),false);
  assert.deepEqual(proposal.draft.productIds,[]);
  assert.equal(previewStore(proposal).checkoutEnabled,false);
});
