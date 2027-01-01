import test from "node:test";
import assert from "node:assert/strict";
import {bank,validTheme,suggest,themePrompt} from "../src/lib/theme-bank.ts";
import {publicLink,storeBrief} from "../src/lib/mcp-brief.ts";
import {reply} from "../src/lib/site-tools.ts";
const handle="11111111-1111-4111-8111-111111111111",link=publicLink(handle);
test("50 unique themes work consistently in saved briefs and keep catalogue read only",()=>{
 assert.equal(bank.length,50);
 assert.equal(new Set(bank.map(t=>t.id)).size,50);
 for(const t of bank){
  assert(validTheme(t));
  const store={name:"Shop",country:"GB",design:t,products:[],checkoutEnabled:false,currency:"USD"};
  const call=name=>reply({jsonrpc:"2.0",id:2,method:"tools/call",params:{name}},store,handle).result.content[0].text;
  const text=call("build_site_brief");
  assert.equal(text,storeBrief("Shop","GB",link,undefined,t));
  assert(text.includes(themePrompt(t,link))&&text.includes(link)&&text.includes(t.name));
  assert(text.includes("live payments and order submission off")&&text.includes("every 60 seconds"));
  const listing=JSON.parse(call("get_storefront"));
  assert.equal(listing.checkoutEnabled,false);assert.equal(listing.design,undefined);
 }
});
test("invalid fields, injection and foreign URLs cannot enter the design",()=>{
 for(const patch of [{paper:"url(x)"},{logo:"https://untrusted.example"},{base:"unknown"},{mark:"<svg>"},{font:"script"},{cost:13},{id:"../"}])
   assert.equal(validTheme({...bank[0],...patch}),false);
});
test("local recommendations depend on the chosen products",()=>{
 assert.equal(suggest([{title:"Dish soap dispenser",category:"Kitchen"}]),"Home");
 assert.equal(suggest([{title:"USB charger",category:"Electronics"}]),"Tech");
 assert.equal(suggest([{title:"Yoga mat",category:"Sports"}]),"Sport");
});
