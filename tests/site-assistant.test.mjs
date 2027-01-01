import test from "node:test";
import assert from "node:assert/strict";
import {identify,clients,resource,respond,scope} from "../src/lib/site-assistant.ts";
import {guestWebsite} from "../src/lib/guest-website.ts";
import {matchesPage,NAV} from "../src/components/shell/nav.ts";

test("only Shopify and MCP builder channels, searchable choices and public discovery",()=>{
 const items=NAV.flatMap(g=>g.items);
 assert.deepEqual(items.filter(i=>/^\/dropship(?:\/|$)|^\/integrations$/.test(i.href)).map(i=>i.href),["/integrations","/dropship/connected-sites/build"]);
 for(const word of ["store builder","chatgpt","claude","independent website"]){
   assert.deepEqual(items.filter(i=>matchesPage(i,null,word)).map(i=>i.label),["MCP AI Store Builder"]);
 }
 for(const name of ["authorization-server","protected-resource"]){
   assert.equal(guestWebsite("/.well-known/oauth-"+name+"/api/storefront/assistant",new URLSearchParams(),"GET"),null);
 }
});
for(const c of clients){
 test(c.name+" OAuth restricts client, callback, audience, scope and PKCE",()=>{
  const params={client_id:c.id,redirect_uri:c.callback,resource,scope};
  const consent={...params,response_type:"code",code_challenge:"a".repeat(43),code_challenge_method:"S256",state:"session"};
  const token={...params,grant_type:"authorization_code",code_verifier:"a".repeat(43),code:"9".repeat(64)};
  for(const [args,exchange] of [[consent,false],[token,true]]){
    assert.equal(identify(new URLSearchParams(args),exchange),c);
    for(const key of Object.keys(args)){
      const p=new URLSearchParams(args);p.set(key,key==="state"?"":"wrong");
      assert.equal(identify(p,exchange),undefined,key);
      p.append(key,args[key]);
      assert.equal(identify(p,exchange),undefined);
    }
  }
 });
 test(c.name+" handshake, read and owner review, without publishing",async()=>{
  const calls=[];
  const call=async(name,args)=>{calls.push(name);return {checkoutEnabled:false,target:"site",proposal:"id"}};
  const send=(method,params)=>respond({jsonrpc:"2.0",id:1,method,params},call);
  const init=await send("initialize",{protocolVersion:"2025-06-18",clientInfo:{name:c.name}});
  assert.equal(init.result.protocolVersion,"2025-06-18");
  assert.equal(await respond({jsonrpc:"2.0",method:"notifications/initialized"},call),null);
  const tools=(await send("tools/list")).result.tools;
  assert.deepEqual(tools.map(t=>t.name),["whoami","list_products","propose_product_change"]);
  const run=(name,args)=>send("tools/call",{name,arguments:args});
  for(const name of ["approve","publish","checkout","rotate","revoke","delete_product"])assert((await run(name,{})).error);
  const id="a".repeat(32);
  for(const args of [{id},{id,visible:1},{id,visible:true,site:"other"},{id,priceCents:0},{id,priceCents:15.5},{visible:true}])
    assert((await run(tools[2].name,args)).error);
  assert.equal(calls.length,0);
  assert.equal((await run("list_products",{})).result.structuredContent.checkoutEnabled,false);
  const {reviewUrl,status}=(await run(tools[2].name,{id,priceCents:2599})).result.structuredContent;
  assert.equal(status,"Pending owner approval");
  assert.equal(new URL(reviewUrl).searchParams.get("next"),"/dropship/connected-sites?site=site&review=id");
 });
}
