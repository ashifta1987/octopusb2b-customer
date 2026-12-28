import assert from "node:assert/strict";
import test from "node:test";
import {randomUUID} from "node:crypto";
import {registerHooks} from "node:module";
import {orderWindow,reviewOrders,filterOrders} from "../src/lib/store-order-review.ts";

const org=randomUUID(), id=randomUUID();
const past="2025-01-01T12:00:00Z", now=Date.parse("2025-01-02T00:00:00Z");
const base={id,order_number:"SO-100",kind:"store",test_order:false,channel:"shopify",
  payment_state:"paid",merchant_status:"processing",total_cents:950,items:[{qty:2},{qty:3}],
  destination_country:"GB",refunded_cents:0,created_at:past,buyer:"PRIVATE",address:{phone:"PRIVATE"}};
const paid={id:randomUUID(),org_id:org,target_id:id,store_order_id:id,target_type:"dropship_order",
  currency:"USD",base_amount_cents:950,surcharge_cents:20,total_amount_cents:970,
  status:"paid",paid_at:past,expires_at:past};
const pending={...paid,status:"pending",paid_at:null,expires_at:"2030-01-01T00:00:00Z",id:randomUUID()};
const getWindow=(rows)=>orderWindow({rows,dropship_status:"on",wallet:{private:"PRIVATE"}});
const row=(patch={},checks=[paid])=>reviewOrders(getWindow([{...base,...patch}]),checks,org,now).tickets[0];
const unpaid={payment_state:"unpaid",merchant_status:"awaiting_payment"};

test("excludes sample and test orders and rejects ambiguous scope and duplicate orders",()=>{
  const w=getWindow([{kind:"sample"},{...base,test_order:true},{...base,is_test:true}]);
  assert.equal(w.orders.length,0);assert.equal(w.excluded,3);
  for(const bad of [{test_order:null},{kind:"other"},{id:"bad"},{order_number:"../bad"},{created_at:"?"}])
    assert.throws(()=>getWindow([{...base,...bad}]));
  assert.throws(()=>getWindow([base,base]));assert.throws(()=>getWindow([base,{...base,id:randomUUID()}]));
  assert.throws(()=>orderWindow({rows:[],dropship_status:"paused"}));
  assert.equal(getWindow(Array(200).fill({kind:"sample"})).capped,true);
  assert.throws(()=>getWindow(Array(201).fill({kind:"sample"})));
});
test("payment match separates payment surcharge and never authorizes a dispatch",()=>{
  const t=row();
  assert.equal(t.lane,"warehouse");assert.equal(t.total,950);assert.equal(t.units,5);
  assert.equal(t.evidence,"Amount matched");assert.match(t.next,/Confirm allocated/);
  assert.equal(row({},[]).lane,"review");
  assert.equal(row({payment_state:"held"},[]).lane,"review");
  assert.equal(row(unpaid,[paid]).lane,"review");
  assert.equal(row({},[pending]).lane,"review");
});
test("amount, currency, dates, alternate targets and duplicate paid attempts stop warehouse review",()=>{
  for(const patch of [{base_amount_cents:951,total_amount_cents:971},{currency:"HKD"},{surcharge_cents:21},
    {total_amount_cents:969},{paid_at:null},{paid_at:"2099-01-01"},{target_id:randomUUID()},{target_type:"order"},
    {status:"unknown"},{surcharge_cents:-1,total_amount_cents:949},{status:"expired"}]){
    assert.equal(row({},[{...paid,...patch}]).lane,"review",JSON.stringify(patch));
  }
  for(const second of [pending,{...paid,id:randomUUID()}])assert.equal(row({},[paid,second]).lane,"review");
  assert.equal(row({},[paid,{...pending,status:"expired"}]).lane,"warehouse");
  for(const patch of [{org_id:randomUUID()},{store_order_id:randomUUID()},{store_order_id:null}])
    assert.throws(()=>row({},[{...paid,...patch}]));
  assert.throws(()=>row({},[paid,paid]));
});
test("open and expired payment attempts stay distinct from conflicting payments",()=>{
  assert.equal(row(unpaid,[pending]).reason,"Payment pending");
  assert.equal(row(unpaid,[{...pending,expires_at:past}]).reason,"Payment attempt ended");
  assert.equal(row(unpaid,[]).lane,"waiting");
  assert.equal(row(unpaid,[pending,{...pending,id:randomUUID()}]).lane,"review");
  assert.equal(row(unpaid,[{...pending,expires_at:"invalid"}]).lane,"review");
});
test("only consistent cancellations and full refund evidence close an order",()=>{
  const cancelled={merchant_status:"cancelled",payment_state:"unpaid",cancelled_at:past};
  assert.equal(row(cancelled,[]).lane,"closed");
  assert.equal(row(cancelled,[paid]).lane,"review");
  assert.equal(row(cancelled,[pending]).lane,"review");
  assert.equal(row({...cancelled,track_token:"PRIVATE"},[]).lane,"review");
  const refunded={merchant_status:"refunded",payment_state:"refunded",refunded_cents:950};
  assert.equal(row(refunded,[{...paid,status:"refunded"}]).lane,"closed");
  assert.equal(row(refunded,[paid]).lane,"review");
  assert.equal(row({...refunded,refunded_cents:400},[{...paid,status:"refunded"}]).lane,"review");
  assert.equal(row({refunded_cents:1}).lane,"review");
});
test("missing tracking, ambiguous items, problems and holds require review",()=>{
  for(const patch of [{track_token:"PRIVATE"},{items:[]},{items:[{qty:0}]},{items:[{qty:1.1}]},
    {destination_country:""},{merchant_status:"shipped"},{merchant_status:"delivered"},{merchant_status:"on_hold"},
    {merchant_status:"unknown"},{payment_state:"unknown"},{cancelled_at:past},{hold_code:"stock"},
    {address_issue:true},{problem_code:"late"},{last_charge_error:"PRIVATE"},{cancel_state:"pending"},{other_items:1}]){
    assert.equal(row(patch).lane,"review",JSON.stringify(patch));
  }
  assert.equal(row({merchant_status:"shipped",track_token:"PRIVATE"}).lane,"transit");
  assert.equal(row({merchant_status:"delivered",delivered_at:past}).lane,"closed");
});
test("searchable rows expose no raw tracking, names, addresses, references or payment IDs",()=>{
  const t=row({merchant_status:"shipped",track_token:"PRIVATE"});
  const serial=JSON.stringify(t);
  for(const sensitive of [org,id,paid.id,"PRIVATE","buyer","address","track_token"])assert.ok(!serial.includes(sensitive));
  for(const phrase of [" SO-10 ","shopify","gb","amount matched"])assert.equal(filterOrders([t],"all",phrase).length,1);
  assert.equal(filterOrders([t],"review","").length,0);
  assert.equal(filterOrders([t],"transit","private").length,0);
});

registerHooks({resolve(spec,ctx,next){
  if(spec==="@/lib/viewer")return {shortCircuit:true,url:"data:text/javascript,export const getViewer=async()=>globalThis.shop.viewer"};
  if(spec.startsWith("@/lib/"))return next(new URL("../src/lib/"+spec.slice(6)+".ts",import.meta.url).href,ctx);
  return next(spec,ctx);
}});
const {loadMerchantOrders}=await import("../src/app/dropship/store-builder/order-review-actions.ts");
const scope="owner:"+org;
function setup(){
  const lab={viewer:{user:{id:"owner"},orgIds:[org]},staff:false,role:"owner",member:"owner",kyc:"verified",service:"on",
    orders:[base],checks:[paid],reads:0,calls:0,filters:[]};
  lab.viewer.supabase={
    async rpc(name){
      if(name==="is_staff")return {data:lab.staff};
      if(name==="ds_settings_page")return {data:{my_role:lab.role,dropship_status:lab.service}};
      assert.equal(name,"ds_orders_page");lab.reads++;
      return {data:{dropship_status:lab.service,rows:lab.orders}};
    },
    from(table){
      const filters={};
      const q={select(columns,opt){if(table==="payment_checkouts"){
        assert.deepEqual(opt,{count:"exact"});assert.doesNotMatch(columns,/provider|session|buyer|trace|wallet|address/);
      }return q},eq(k,v){filters[k]=v;return q},in(k,v){filters[k]=v;return q},limit(n){assert.equal(n,501);return q},
      maybeSingle(){return q},returns(){
        if(table==="org_members")return {data:{member_role:lab.member}};
        if(table==="organizations")return {data:{kyc_status:lab.kyc,kyc_valid_until:null,archived_at:null}};
        assert.equal(table,"payment_checkouts");lab.calls++;lab.filters.push(filters);
        lab.update?.();
        return {data:lab.checks,count:lab.count??lab.checks.length,error:lab.error};
      }};
      return q;
    }
  };
  globalThis.shop=lab;return lab;
}
test("server action uses only server-derived order IDs and rechecks the merchant snapshot",async()=>{
  const l=setup();
  const r=await loadMerchantOrders(scope);
  assert.equal(l.reads,2);assert.deepEqual(l.filters,[{org_id:org,store_order_id:[id]}]);
  assert.equal(r.snapshot.tickets[0].lane,"warehouse");
  assert.ok(!JSON.stringify(r).includes("PRIVATE"));
});
test("access denial stops reads and empty records make no checkout queries",async()=>{
  for(const change of [l=>l.viewer.user=null,l=>l.viewer.orgIds.push("other"),l=>l.staff=true,
    l=>l.kyc="expired",l=>l.member="viewer",l=>l.role="editor",l=>l.service="paused"]){
    const l=setup();change(l);
    assert.ok((await loadMerchantOrders(scope)).error);assert.equal(l.reads,0);assert.equal(l.calls,0);
  }
  const l=setup();assert.equal((await loadMerchantOrders("other")).error,"session");
  l.orders=[{kind:"sample"},{...base,test_order:true}];
  assert.deepEqual((await loadMerchantOrders(scope)).snapshot.tickets,[]);assert.equal(l.calls,0);
});
test("unavailable, truncated, wrong-company or stale data never returns a partial queue",async()=>{
  for(const change of [l=>l.error={message:"PRIVATE"},l=>l.count=3,l=>l.checks=[{...paid,org_id:"other"}],
    l=>l.update=()=>l.role="viewer",l=>l.update=()=>l.orders=[{...base,merchant_status:"cancelled"}]]){
    const l=setup();change(l);
    const result=await loadMerchantOrders(scope);
    assert.ok(result.error);assert.equal(result.snapshot,undefined);
  }
});
test("the full order window uses bounded batches with no duplicated records",async()=>{
  const l=setup();l.orders=Array.from({length:200},(_,i)=>({...base,id:randomUUID(),order_number:"SO-"+i}));l.checks=[];
  const r=await loadMerchantOrders(scope);
  assert.equal(r.snapshot.tickets.length,200);assert.equal(r.snapshot.capped,true);
  assert.equal(l.calls,8);assert.equal(new Set(l.filters.flatMap(x=>x.store_order_id)).size,200);
});

test("checkout differences compare the base with the order separately from surcharges",()=>{
  assert.deepEqual(row().amounts,{base:950,surcharge:20,charged:970,difference:0});
  for(const delta of [10,-10]){
    const mismatch=row({},[{...paid,base_amount_cents:950+delta,total_amount_cents:970+delta}]);
    assert.equal(mismatch.amounts.difference,delta);
    assert.equal(mismatch.lane,"review");
  }
  assert.equal(row({},[{...paid,currency:"HKD"}]).amounts,null);
  assert.equal(row({},[pending,paid]).amounts,null);
});
test("only plain item codes and quantities are included in search",()=>{
  const t=row({items:[{model_no:"DS-000123-01",qty:2,title:"PRIVATE"},{model_no:"bad@example.test",qty:1}]});
  assert.equal(filterOrders([t],"warehouse","ds-000123").length,1);
  assert.equal(t.units,3);assert.equal(t.items[1].sku,"SKU unavailable");
  assert.doesNotMatch(JSON.stringify(t),/PRIVATE|example\.test/);
});
