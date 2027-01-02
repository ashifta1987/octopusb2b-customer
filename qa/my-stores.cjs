// Local CI only. Mount the real merchant components with an isolated RPC boundary.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
// Exercise the same ownership resolver used by the public website and owner actions.
async function dnsProofChecks(){
 const source=fs.readFileSync("src/lib/site-dns.ts","utf8");
 const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const id="67d13d9d-f0bb-467c-8785-762eae535dfb",site="shop.example.com",name="_octopus."+site+".",proof="octopus-site="+id;
 let rows=[],calls=0,answer={Status:0,Answer:[{name,type:16,data:proof}]};
 class Resolver{async resolveTxt(){if(!rows.length)throw Error("not found");return rows}}
 const modules={"server-only":{},"node:dns/promises":{Resolver},"./hosted-store":{validHandle:value=>value===id}};
 const exports={};
 require("node:vm").runInNewContext(js,{exports,require:key=>modules[key],URL,AbortSignal,fetch:async url=>{
  calls++;assert.equal(url.hostname,"dns.google");assert.equal(url.searchParams.get("name"),name.slice(0,-1));
  return {ok:true,json:async()=>answer}
 }});
 const check=()=>exports.domainToken(site);
 assert.equal(await check(),id);
 answer.Answer[0].data=JSON.stringify(proof);assert.equal(await check(),id);
 answer.Answer.push({name,type:16,data:proof});assert.equal(await check(),null);
 answer.Answer=[{name:"other.example.com",type:16,data:proof}];assert.equal(await check(),null);
 answer.Status=3;assert.equal(await check(),null);
 rows=[[proof],[proof]];assert.equal(await check(),null);
 rows=[["octopus-site=bad"]];assert.equal(await check(),null);
 rows=[["octopus-site=",id]];assert.equal(await check(),id);
 assert.equal(calls,5);console.log("DNS proof fallback passed");
}

module.exports=async function stores(page,width,styles){
 if(width===1440)await dnsProofChecks();
 const url="http://localhost:3000/__my_stores_qa";
 await page.route(url+"**",r=>r.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><main id="stores"></main>'}));
 for(const client of ["ChatGPT","Claude"]){
  await page.goto(url+"?site=fixture&review=change");
  for(const content of styles)await page.addStyleTag({content});
  await page.addScriptTag({content:`
   const modules={};
   const require=k=>modules[k];
   function define(name,factory){const m={exports:{}};factory(m,m.exports,require);modules[name]=m.exports}
   const site={name:"UK Demo",country:"GB",id:"fixture",auto:false,handle:null};
   const before={id:"123",title:"Braided cable",priceCents:1499,visible:false};
   const after={...before,priceCents:1699,visible:true};
   let approved=false;
   modules["@/lib/shipping-parcel"]={destinations:["GB"]};
   modules["@/lib/supabase/client"]={createClient:()=>({rpc:async (name,{op})=>{
     if(op==="library")return {data:{themes:[],stars:[],recent:[]}};
     if(op==="save"||op==="star"||op==="unstar")return {data:true};
     if(op==="approve")approved=true;
     return {data:({list:[site],items:[approved?after:before],review:{site:site.name,country:site.country,
     client:"${client}",before,after,expires:Date.now()+60000},approve:{approved}})[op]};
   }})};
  `});
  const define=(name,code)=>page.addScriptTag({content:'define('+JSON.stringify(name)+',function(module,exports,require){\n'+code+'\n});'});
  for(const name of ["react","scheduler","react-dom","react-dom/client"]){
   const dir=require("node:path").dirname(require.resolve(name.split("/")[0]+"/package.json"));
   await define(name,fs.readFileSync(dir+"/cjs/"+name.replace("/","-")+".production.js","utf8"));
  }
  await require("./mcp-builder.cjs").mount(define,page);
  for(const [name,file] of [["choices","components/store-builder/StoreChoices"],["sites","app/dropship/connected-sites/page"]]){
   const source='import * as React from "react";\n'+fs.readFileSync("src/"+file+".tsx","utf8");
   await define(name,ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText);
  }
  await page.addScriptTag({content:'const h=modules.react.createElement;const root=modules["react-dom/client"].createRoot(document.getElementById("stores"));root.render(h(modules.choices.StoreChoices));'});
  const fit=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),client+" overflow at "+width);
  const options=page.locator('#stores a');
  await options.first().waitFor({timeout:5000});
  assert.deepEqual(await options.locator("h2").allTextContents(),["Dropship via Shopify","MCP AI Store Builder"]);
  assert.deepEqual(await options.evaluateAll(links=>links.map(link=>link.getAttribute("href"))),["/integrations","/dropship/connected-sites/build"]);
  await fit();
  await require("./mcp-builder.cjs").verify(page,width,client,fit);
  if(client==="ChatGPT"){
   await page.addScriptTag({content:`
    Object.assign(modules["@/lib/shipping-parcel"],{destinations:["GB","US","AE","AU"],needsPostcode:country=>country==="AU",validPostcode:(country,p)=>country!=="AU"||/^\\d{4}$/.test(p)});
    modules["@/lib/store-design"]={themes:[{id:"harbour",name:"Harbour",mood:"Coastal",layout:"split"}]};
    modules["@/components/store-builder/Studio"]={Studio:({project,apply})=>project?h("button",{onClick:()=>apply({headline:"In the studio",design:{preset:"harbour"}})},"Save Studio test"):null};
    modules["./Stores.module.css"]=new Proxy({},{get:(_,k)=>k==="__esModule"?false:k});
    modules["./actions"]={saveProject:async(id,revision,data)=>({project:{id,revision:revision+1,data}})};
    modules["@/components/catalogue/LiveRates"]={
     LiveRatesProvider:({children})=>children,
     RatesContext:modules.react.createContext({phase:"ready",results:new Map([["bag",{cheapest:{priceMinor:200}}]])})
    };
    modules["@/lib/store-design"].defaults=t=>t;
    modules["@/lib/store-builder"]={
     EMPTY_DRAFT:{},priceForMargin:()=>1400,
     priceProduct:(p,d,rates)=>({cost:rates.has(p.id)?900:null,price:d.prices[p.id],profit:d.prices[p.id]?d.prices[p.id]-900-Math.ceil(d.prices[p.id]*d.feeBp/10000):null,state:d.prices[p.id]>=1200?"ok":"low"})
    };
    modules["@/lib/hosted-store"]={money:n=>"$"+(n/100).toFixed(2),countryLabel:c=>c};
    modules["@/lib/store-conversation"]={previewOf:d=>({...d,products:[{index:1,title:"Travel bag",available:true,priceCents:2000}]})};
    modules["@/components/store-builder/StoreCanvas"]={StoreCanvas:({store,detail,onView,shoppingPreview})=>{
      const shop=modules["@/components/store-builder/Shopping"];
      return h("div",null,h("p",null,store.headline),shoppingPreview&&h(shop.CartLink),
        detail?h(shop.Purchase,{product:store.products[0]}):h("div",null,h(shop.CardAdd,{product:store.products[0]}),h("button",{onClick:()=>onView(1)},"View travel bag")));
    }};
    modules["../store-builder/hosted-actions"]={suggestDesign:async()=>({ok:true,headline:"Carry less",design:{preset:"harbour"}})};
    modules["./actions"].marketProducts=async()=>({held:[],items:[],products:[{id:"bag",title:"Travel bag",goodsCents:600,handlingCents:100},{id:"held",title:"Unavailable item"}]});
   `});
   for(const [key,file] of [["@/components/store-builder/Shopping","../../../components/store-builder/Shopping.tsx"],["./model","model.ts"],["./Panels","Panels.tsx"],["portfolio","Portfolio.tsx"]]){
    const source='import * as React from "react";\n'+fs.readFileSync("src/app/dropship/stores/"+file,"utf8");
    await define(key,ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText);
   }
   await page.addStyleTag({content:fs.readFileSync("src/app/dropship/stores/Stores.module.css","utf8")});
   await page.addScriptTag({content:'root.render(h(modules.portfolio.default,{initial:[],start:true}));'});
   const market=page.getByRole("button",{name:/^Selling country,/}),next=page.getByRole("button",{name:/Continue to website/});
   for(const [country,name] of [["GB","First site"],["AU","Second site"]]){
    await next.waitFor({timeout:5000});
    assert.match(await market.innerText(),/Select country/);
    assert(await next.isDisabled());
    await market.click();
    const countrySearch=page.getByRole("combobox",{name:"Search countries"});
    await countrySearch.fill(country);
    await countrySearch.press("Enter");
    if(country==="AU"){
     assert(await next.isDisabled());
     await page.getByLabel(/Delivery postcode/).fill("2000");
    }
    await fit();
    await next.click();
    await page.getByLabel("Store name").fill(name);
    await page.getByRole("button",{name:"Save & exit"}).click();
    await page.getByRole("heading",{name}).waitFor({timeout:5000});
    await fit();
    if(country==="GB")await page.getByRole("button",{name:/Create website/}).click();
   }
   assert.equal(await page.getByRole("heading",{name:"First site"}).count(),1);
   const searchStore=page.getByRole("searchbox",{name:"Search by store, market or ID"});
   await searchStore.fill("Second");
   await page.getByRole("heading",{name:"First site"}).waitFor({state:"hidden"});
   await page.getByRole("heading",{name:"Second site"}).waitFor();
   await searchStore.fill("");
   await page.getByRole("button",{name:/Archived/}).click();
   await page.getByRole("heading",{name:"No archived stores"}).waitFor();
   await page.getByRole("button",{name:/Active/}).click();
   await page.getByRole("heading",{name:"First site"}).waitFor();
   const removeSecond=page.getByRole("button",{name:/^Delete Second site/});
   const dialog=page.getByRole("dialog");
   await removeSecond.click();
   await fit();
   await dialog.getByRole("button",{name:"Cancel"}).click();
   await removeSecond.click();
   await dialog.getByRole("button",{name:"Delete draft"}).click();
   await page.getByRole("button",{name:"Archived (1)"}).click();
   await page.getByRole("heading",{name:"Second site"}).waitFor();
   assert.equal(await page.getByRole("heading",{name:"First site"}).count(),0);
   await fit();
   await page.getByRole("button",{name:"Restore store"}).click();
   await page.getByRole("button",{name:"Active (2)"}).click();
   await removeSecond.waitFor();
   console.log("Delete, cancel and restore passed",width);
   await page.addScriptTag({content:`
    let eraseAttempts=0;
    modules["./actions"].deleteArchivedProject=async(id,rev,code)=>{
     if(id.slice(0,8)!==code||rev!==4)throw Error("Wrong project confirmation");
     return ++eraseAttempts===2;
    };
   `});
   await removeSecond.click();
   await dialog.getByRole("button",{name:"Delete draft"}).click();
   await page.getByRole("button",{name:"Archived (1)"}).click();
   const erase=page.getByRole("button",{name:/^Delete permanently Second site/});
   const confirmErase=dialog.getByRole("button",{name:"Delete permanently",exact:true});
   const input=dialog.getByRole("textbox");
   await erase.click();
   const code=(await dialog.locator("label strong").innerText()).trim();
   assert.match(code,/^[a-f0-9]{8}$/);
   await input.fill("wrong");
   assert(await confirmErase.isDisabled());
   await fit();
   await input.fill(code);
   assert(await confirmErase.isEnabled());
   await dialog.getByRole("button",{name:"Cancel"}).click();
   await erase.click();
   assert.equal(await input.inputValue(),"");
   await input.fill(code);
   await confirmErase.click();
   await page.getByText(/Could not delete this store/).waitFor({timeout:5000});
   await erase.click();
   await input.fill(code);
   await confirmErase.click();
   await page.getByRole("heading",{name:"No archived stores"}).waitFor({timeout:5000});
   await page.getByRole("button",{name:"Active (1)"}).click();
   await page.getByRole("heading",{name:"First site"}).waitFor();
   assert.equal(await removeSecond.count(),0);
   await fit();
   console.log("Permanent deletion, cancellation and failed save passed",width);
   await page.addScriptTag({content:`
    let originalRevision=8;
    modules["./actions"].changeOriginal=async(id,rev,action,code)=>{
     if(id!=="1234abcd-0000-4000-8000-000000000001"||rev!==originalRevision||action==="erase"&&code!=="1234abcd")return false;
     originalRevision++;
     return true;
    };
    root.render(h(modules.portfolio.default,{key:"original",initial:[],start:false,
      originalState:{id:"1234abcd-0000-4000-8000-000000000001",revision:8,archived:false,published:true},
      legacy:{...modules["./model"].blank,name:"Original UK",country:"GB",ids:["bag"],prices:{bag:799}}}));
   `});
   const clickOriginal=name=>page.getByRole("button",{name,exact:true}).click({timeout:5000});
   await clickOriginal("Delete Original UK · #1234abcd");
   await clickOriginal("Unpublish website");
   await clickOriginal("Archive");
   await clickOriginal("Archive store");
   await clickOriginal("Archived (1)");
   await fit();
   await clickOriginal("Restore store");
   await clickOriginal("Active (1)");
   await page.getByText("Prices preserved",{exact:true}).waitFor();
   await clickOriginal("Delete Original UK · #1234abcd");
   await clickOriginal("Delete draft");
   await clickOriginal("Archived (1)");
   await clickOriginal("Delete permanently Original UK #1234abcd");
   await input.fill("incorrect");
   assert(await confirmErase.isDisabled());
   await clickOriginal("Cancel");
   await clickOriginal("Delete permanently Original UK #1234abcd");
   assert.equal(await input.inputValue(),"");
   await input.fill("1234abcd");
   await fit();
   await confirmErase.click();
   await page.getByRole("heading",{name:"Start your first store"}).waitFor({timeout:5000});
   console.log("Original store lifecycle passed",width);
   console.log("Country-first websites passed",width);
   await page.addScriptTag({content:`
    modules["./actions"].checkHosting=async()=>true;
    let tries=0;
    modules["./actions"].checkAddress=async(id,host)=>{
     if(id!=="one"||host!=="shop.example.com")throw Error();
     if(++tries===1)return {state:"pending",message:"TXT record pending",records:[]};
     if(tries===2)return {state:"hosting",message:"Routing pending",records:[{type:"CNAME",name:host,value:"example-target.invalid"}]};
     return {state:"ready",message:"Domain and routing verified.",records:[]};
    };
    root.render(h(modules.portfolio.default,{key:"domain",initial:[{id:"one",revision:1,data:{...modules["./model"].blank,name:"First site",country:"GB"}}],published:{one:{handle:"sample",revision:1}},initialAddresses:{one:{name:"first-site",domain:"shop.example.com",challenge:"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"}},start:false}));
   `});
   await page.getByRole("button",{name:"Edit store",exact:true}).waitFor({timeout:5000});
   await page.getByRole("button",{name:/^Delete First site/}).click();
   await dialog.getByRole("button",{name:"Unpublish website"}).waitFor();
   assert.equal(await dialog.getByRole("button",{name:"Delete draft"}).count(),0);
   await dialog.getByRole("button",{name:"Cancel"}).click();
   await page.getByRole("button",{name:"Manage First site #one",exact:true}).click({timeout:5000});
   await page.getByText("Website URL & custom domain",{exact:true}).click({timeout:5000});
   await page.getByText("Automatic hosting available",{exact:true}).waitFor({timeout:5000});
   await page.getByText("_octopus.shop.example.com",{exact:true}).waitFor({timeout:5000});
   await fit();
   await page.getByRole("button",{name:"Verify & connect"}).click();
   await page.getByText("TXT record pending").waitFor({timeout:5000});
   assert.equal(await page.locator('a[href="https://shop.example.com"]').count(),0);
   await page.getByRole("button",{name:"Check again"}).click();
   await page.getByText("example-target.invalid").waitFor({timeout:5000});
   await fit();
   await page.getByRole("button",{name:"Check again"}).click();
   await page.locator('a[href="https://shop.example.com"]').waitFor({timeout:5000});
   console.log("Domain setup passed",width);
   const button=name=>page.getByRole("button",{name});
   await button("Edit store").click();
   await button(/^Back to design/).click();
   await page.getByText("Contact & social links",{exact:true}).click();
   await page.getByLabel("Public support email").fill("team@example.com");
   await page.getByText("Contact & social links",{exact:true}).click();
   await page.getByLabel("Describe your audience and style for AI").fill("Lightweight travel");
   await button("Suggest theme and headline").click();
   await page.waitForFunction(()=>document.querySelector('input[placeholder="Optional"]')?.value==="Carry less");
   await fit();
   await button(/Save and choose products/).click();
   assert(await button(/Unavailable item/).isDisabled());
   const bag=page.getByRole("article",{name:"Travel bag"});
   const price=bag.getByRole("textbox");
   const costBox=await bag.getByText("Delivered cost",{exact:true}).boundingBox();
   const sellingBox=await bag.getByText("Selling price",{exact:true}).boundingBox();
   assert(costBox&&sellingBox&&Math.abs(costBox.y-sellingBox.y)<2&&costBox.x+costBox.width<=sellingBox.x,"Cost and selling price should be side by side");
   assert.match(await bag.innerText(),/Delivered cost\s*\$9\.00/);
   assert.equal(await price.inputValue(),"14.99");
   await bag.getByText("Suggested price").waitFor();
   await bag.getByText("$5.54").waitFor();
   await bag.getByText("36.95%").waitFor();
   assert(await page.getByLabel("Selling price (USD) for Unavailable item").isDisabled());
   await price.fill("18.50");
   await bag.getByText("$8.94").waitFor();
   await bag.getByText("48.32%").waitFor();
   await bag.getByRole("button",{name:"Reset"}).click();
   const search=page.getByLabel("Search My Products");
   await search.click();
   await search.pressSequentially("Travel");
   await button("Clear search").waitFor();
   assert.equal(await button(/Unavailable item/).count(),0);
   await button(/Travel bag/).click();
   await button("Clear search").click();
   await button(/Unavailable item/).waitFor();
   await button(/^Selected/).click();
   assert.equal(await button(/Unavailable item/).count(),0);
   await fit();
   assert.equal(await price.inputValue(),"14.99");
   assert(await button(/Save & preview/).isEnabled());
   assert.equal(await page.getByText("Pricing",{exact:true}).count(),0);
   await price.fill("18.50");



   assert.equal(await price.inputValue(),"18.50");
   await price.fill("0");
   assert(await button(/Save & preview/).isDisabled());
   await price.fill("1");
   await bag.getByText("−$8.03").waitFor();
   await price.fill("20.00");
   await bag.getByText("$10.40").waitFor();
   await bag.getByText("52.00%").waitFor();
   await price.fill("1.00");
   assert(await button(/Save & preview/).isDisabled());
   await price.fill("");
   assert(await button(/Save & preview/).isDisabled());
   await bag.getByRole("button",{name:"Reset"}).click();
   assert.equal(await price.inputValue(),"14.99");
   await price.fill("20.00");
   await fit();
   await button(/Save & preview/).click();
   await page.getByText("Carry less",{exact:true}).waitFor();
   if(width>640)await button("Phone width").click();
   await fit();
   const previewUrl=page.url();
   const action=name=>page.getByRole("button",{name,exact:true}).click();
   await action("Add to Cart — Travel bag");
   await action("Cart (1)");
   await action("Increase quantity");
   await page.getByText("$40.00 USD",{exact:true}).waitFor();
   await fit();
   await action("Checkout");
   await page.getByText("Delivery details",{exact:true}).waitFor();
   await fit();
   await action("Continue shopping");
   await action("View travel bag");
   await action("Buy Now");
   await page.getByText("$20.00 USD",{exact:true}).waitFor();
   await action("Back to product");
   await action("Add to Cart");
   await page.getByText("$60.00 USD",{exact:true}).waitFor();
   await action("Remove");
   await action("Browse products");
   assert.equal(page.url(),previewUrl);
   console.log("Private cart and checkout passed",width);
   await button("Save Studio test").click();
   await page.getByText("In the studio",{exact:true}).waitFor();
   await button("Review changes").click();
   await page.getByText(/Public contact · team@example.com/).last().waitFor();
   await button("Confirm publication").waitFor();
   await button("Cancel").click();
   await fit();
   console.log("Design through publication review passed",width);
  }
  await page.addScriptTag({content:"root.render(h(modules.sites.default));"});
  await page.getByRole("heading",{name:"Review a change from "+client}).waitFor({timeout:5000});
  await page.getByText("Proposed listing · Visible · US$16.99").waitFor({timeout:5000});
  assert.equal(await page.evaluate(()=>approved),false);
  await fit();
  await page.getByRole("button",{name:"Approve change"}).click();
  await page.getByText("Listing updated. Checkout is off.").waitFor({timeout:5000});
  assert.equal(await page.getByLabel("USD for Braided cable").inputValue(),"16.99");
  assert.equal(await page.getByLabel("Braided cable",{exact:true}).isChecked(),true);
  await page.getByText("https://app.octopusb2b.com/api/storefront/assistant",{exact:true}).waitFor({timeout:5000});
  await fit();
  console.log(client,"My Stores review passed",width);
 }
};
