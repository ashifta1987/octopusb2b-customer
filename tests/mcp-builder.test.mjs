import test from "node:test";
import assert from "node:assert/strict";
import {calculate,validateSelection} from "../src/lib/mcp-pricing.ts";
import {storeBrief,publicLink} from "../src/lib/mcp-brief.ts";
import {reply} from "../src/lib/site-tools.ts";

const item={id:"abc",goodsCents:899,handlingCents:101,delivery:300};
const handle="ce665d63-56b4-41d9-8564-94087f650e76";
test("retail price covers cost, rounded fee and chosen margin",()=>{
  for(let target=15;target<=70;target++){
    const c=calculate(item,target);
    assert.equal(c.cost,1300);
    assert.equal(c.fee,Math.ceil(c.price*3/100));
    assert(c.profit*100>=target*c.price);
  }
});
test("ineligible and malformed prices stay blocked",()=>{
  for(const delivery of [null,0,NaN,-1,2.5,99999999999])assert.equal(calculate({...item,delivery},30),null);
  for(const target of [14,30.2,71,NaN,Infinity,"30"])assert.equal(calculate(item,target),null);
});
test("recheck full selection against updated trusted quotes",()=>{
  const {cost,price}=calculate(item,40);
  const line={id:item.id,target:40,cost,price};
  assert.deepEqual(validateSelection([item],[line]),[{id:item.id,price}]);
  for(const rows of [[],[line,line],[{...line,price:1}],[{...line,target:50}],[{...line,id:"foreign"}]]){
    assert.equal(validateSelection([item],rows),null);
  }
  assert.equal(validateSelection([{...item,delivery:301}],[line]),null);
});
test("same read-only public connector and safe instructions for both clients",()=>{
  const store={name:"UK Home",country:"GB",currency:"USD",checkoutEnabled:false,products:[]};
  const link=publicLink(handle);
  assert.throws(()=>publicLink("../assistant"));
  for(const client of ["Claude","ChatGPT"]){
    const call=(method,params)=>reply({jsonrpc:"2.0",id:1,method,params},store,handle);
    const init=call("initialize",{clientInfo:{name:client},protocolVersion:"2025-06-18"});
    assert.equal(init.result.protocolVersion,"2025-06-18");
    assert.deepEqual(call("tools/list").result.tools.map(t=>t.name),["get_storefront","build_site_brief"]);
    const brief=call("tools/call",{name:"build_site_brief"}).result.content[0].text;
    assert.equal(brief,storeBrief(store.name,store.country,link));
    assert(brief.includes(link)&&brief.includes("UK Home")&&brief.includes("get_storefront"));
    assert(!/Bearer|OCTOPUS_STORE_KEY|secret|goodsCents|handlingCents/.test(brief));
    assert.deepEqual(JSON.parse(call("tools/call",{name:"get_storefront"}).result.content[0].text),store);
    for(const name of ["charge","checkout","publish","list_products","propose_product_change"])
      assert(call("tools/call",{name}).error);
  }
});

test("public catalogue projection excludes hidden items and operational fields",()=>{
  const data={name:"Shop",country:"GB",org_id:"company",checkoutEnabled:false,products:[
    {id:"public",title:"Lamp",priceCents:2499,goodsCents:1000,margin:40},
    {id:"private",title:"Hidden",visible:false}
  ]};
  const result=reply({jsonrpc:"2.0",id:5,method:"tools/call",params:{name:"get_storefront"}},data,handle);
  const publicData=JSON.parse(result.result.content[0].text);
  assert.deepEqual(publicData.products,[{id:"public",title:"Lamp",priceCents:2499}]);
  assert(!("org_id" in publicData));
});
