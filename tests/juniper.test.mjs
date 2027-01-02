import test from "node:test";
import assert from "node:assert/strict";
import {ownedLinks,parseItems,rank,storefront} from "../src/lib/juniper.ts";
import {reply} from "../src/lib/site-tools.ts";

const handle="4fbdaea6-5e11-4a11-b7dd-f095a614180b";
const site={name:"Home",country:"GB",id:"2cd60f3d-082b-4555-a4b5-def1a7931a77",handle};
const list=[{title:"Pet hair remover",priceCents:995,category:"Clean",available:true,id:"test",costCents:122},
 {title:"Mist humidifier",priceCents:2000,available:true,id:"humid",image:"https://example.org/a"}];
const store={...site,currency:"USD",checkoutEnabled:false,products:list};
test("Juniper selects only connected links and uses get_storefront without secrets",async()=>{
 assert.deepEqual(ownedLinks([site,null,{...site,handle:null},{...site,handle:"https://example.org"}]),[site]);
 const got=await storefront(site,async(url,opts)=>{
   assert.equal(url,"https://app.octopusb2b.com/api/storefront/mcp/"+handle);
   assert.equal(opts.credentials,"omit");
   assert.equal(opts.redirect,"error");
   assert.equal(opts.cache,"no-store");
   assert.deepEqual(opts.headers,{"Content-Type":"application/json"});
   const call=JSON.parse(opts.body);
   assert.deepEqual(call.params,{name:"get_storefront",arguments:{}});
   return Response.json(reply(call,{...store,products:[...list,{...list[0],visible:false},{...list[1],available:false}]},handle));
 });
 assert.deepEqual(got,parseItems(list,true));
 assert.equal(got.length,2);
 assert(!JSON.stringify(got).includes("costCents"));
});
test("No stale data after a revoked, mismatched, unsupported or unsafe feed",async()=>{
 for(const delta of [{name:"New"},{country:"AE"},{checkoutEnabled:true},{currency:"GBP"},{products:{}}]){
   await assert.rejects(storefront(site,async()=>Response.json({jsonrpc:"2.0",id:1,result:{content:[{type:"text",text:JSON.stringify({...store,...delta})}]}})));
 }
 await assert.rejects(storefront(site,async()=>new Response(null,{status:404})));
 await assert.rejects(storefront({...site,handle:"https://other.test"},async()=>assert.fail()));
 assert.deepEqual(parseItems([{...list[1],available:null}],true),[]);
 assert.equal(parseItems([{...list[1],image:"javascript:invalid",priceCents:0}],true)[0].image,null);
});
const completion=matches=>Response.json({choices:[{message:{content:JSON.stringify({matches})}}]});
test("AI receives bounded product facts and can return only catalogue indices",async()=>{
 let sent;
 const result=await rank("something for dry air",list,"test",async(url,opts)=>{
   sent=JSON.parse(opts.body);
   return completion([1,1]);
 });
 assert.deepEqual(result,{engine:"ai",indices:[1]});
 assert(!/costCents|https:|handle|checkoutEnabled|test/.test(sent.messages[1].content));
 assert.deepEqual(await rank("nothing relevant",list,"test",async()=>completion([])),{engine:"ai",indices:[]});
 for(const invalid of [[2],[-1],["0"],[{title:"Injected"}],null]){
   const fallback=await rank("humidifier",list,"test",async()=>completion(invalid));
   assert.deepEqual(fallback,{engine:"keyword",indices:[1]});
 }
});
test("Budgets are enforced in cents before ranking and outages are labelled",async()=>{
 const rows=[...list,{title:"Unknown",priceCents:null}];
 for(const [q,expected] of [["under $20",[0]],["up to $20",[0,1]],["above 9.95",[1]],["at least $20",[1]],["under $5",[]]]){
    const r=await rank(q,rows,"test",async()=>{throw Error()});
    assert.deepEqual(r.indices,expected);
    assert.notEqual(r.engine,"ai");
 }
 const result=await rank("pet hair under $20",rows,"test",async()=>completion([0]));
 assert.deepEqual(result,{engine:"ai",indices:[0]});
 assert.deepEqual(await rank("find pet hair",rows,undefined),{engine:"keyword",indices:[0]});
});
test("A couch cleaning question keeps its meaning after the server applies the budget",async()=>{
 const rows=[{title:"Portable Humidifier",priceCents:3004},{title:"Handheld Pet Hair Remover for Sofas",priceCents:1124}];
 let payload;
 const r=await rank("Can I remove cat fur from my couch for under $20?",rows,"test",async(_,opts)=>{
   payload=JSON.parse(JSON.parse(opts.body).messages[1].content);
   return completion([0]);
 });
 assert.equal(payload.query,"can i remove cat fur from my couch?");
 assert.deepEqual(payload.products,[[0,rows[1].title,null,11.24]]);
 assert.deepEqual(r,{engine:"ai",indices:[1]});
 assert.deepEqual(await rank("between $10 and $15",rows,"test"),{engine:"filter",indices:[1]});
 assert.deepEqual(await rank("under $11.24",rows,"test"),{engine:"filter",indices:[]});
});
