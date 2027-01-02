// PR-only, no live accounts. Mount the production components and call the
// built HTTP route against the loopback fixture for both MCP client profiles.
const fs=require("node:fs");
const assert=require("node:assert/strict");
const ts=require("typescript");
const handle="11111111-1111-4111-8111-111111111111";

exports.mount=async function(define,page){
  const folder="src/app/dropship/connected-sites/build/";
  for(const file of ["store-pages","studio-content","store-design","store-builder","shipping-parcel","theme-bank","mcp-brief","mcp-pricing"]){
    const key=["shipping-parcel","mcp-brief","mcp-pricing"].includes(file)?"@/lib/"+file:"./"+file+".ts";
    const source=fs.readFileSync("src/lib/"+file+".ts","utf8");
    await define(key,ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText);
  }
  await page.addScriptTag({content:'modules["@/lib/theme-bank"]=modules["./theme-bank.ts"];modules["@/lib/store-design"]=modules["./store-design.ts"];'});
  const picker="src/components/country/";
  await define("@/lib/shipping-markets",ts.transpileModule(fs.readFileSync("src/lib/shipping-markets.ts","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText);
  const flags=fs.readFileSync(picker+"flags.webp").toString("base64");
  await page.addStyleTag({content:fs.readFileSync(picker+"country-picker.css","utf8").replace("./flags.webp","data:image/webp;base64,"+flags)});
  await define("@/components/country/country-picker",ts.transpileModule('import * as React from "react";\n'+fs.readFileSync(picker+"country-picker.tsx","utf8"),{fileName:"picker.tsx",compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React
  }}).outputText);
  // Match CSS-module isolation so .grid cannot change the hosted shopping preview.
  const scoped=fs.readFileSync(folder+"Builder.module.css","utf8").replace(/\.([a-zA-Z][\w-]*)/g,".mcpQA_$1");
  await page.addStyleTag({content:scoped});
  await page.addScriptTag({content:'modules["./Builder.module.css"]=new Proxy({},{get:(_,k)=>k==="__esModule"?false:"mcpQA_"+k})'});
  await define("./PaidThemes",ts.transpileModule('import * as React from "react";\n'+fs.readFileSync(folder+"PaidThemes.tsx","utf8"),{fileName:"PaidThemes.tsx",compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true
  }}).outputText);
  await define("./ThemeBank",ts.transpileModule('import * as React from "react";\n'+fs.readFileSync(folder+"ThemeBank.tsx","utf8"),{fileName:"ThemeBank.tsx",compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true
  }}).outputText);
  const source='import * as React from "react";\n'+fs.readFileSync(folder+"Builder.tsx","utf8");
  await define("./build/Builder",ts.transpileModule(source,{fileName:"Builder.tsx",compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true
  }}).outputText);
};

exports.verify=async function(page,width,client,fit){
  let revoked=false;
  const route="**/api/juniper/search";
  const handler=async r=>{
    const body=r.request().postDataJSON();
    if(revoked)return r.fulfill({status:404,json:{}});
    const result=body.query?{engine:"ai",indices:[0]}:null;
    if(body.site){
      assert.equal(body.site,"store");
      assert.equal(body.draft,undefined);
      return r.fulfill({json:{site:"store",items:[{title:"Air humidifier",priceCents:1795}],result}});
    }
    assert.equal(body.draft[0].title,"Soap tray");
    assert(!JSON.stringify(body).includes("goodsCents"));
    return r.fulfill({json:{site:"",result}});
  };
  await page.route(route,handler);
  const origin=client==="ChatGPT"?"https://chatgpt.com":"https://claude.ai";
  await page.addScriptTag({content:`
    root.render(h(modules["./build/Builder"].default,{
      links:[{id:"store",name:"Connected shop",country:"GB"}],
      loadAction:async()=>[{id:"abc",title:"Soap tray",category:"Kitchen",goodsCents:800,handlingCents:50,delivery:250}],
      createAction:async plan=>plan.consent && plan.selected.length===1 && plan.selected[0].price===2342 && plan.selected[0].target===null
        ? {id:"demo",handle:"${handle}",count:1} : {error:"Wrong selection"}
    }));
  `});
  // StoreChoices also has a heading with the same text. Wait for the builder mount.
  await page.getByRole("heading",{name:"MCP AI Store Builder",level:1}).waitFor({timeout:5000});
  const tools=page.getByRole("navigation",{name:"Website tools"});
  await tools.getByRole("link",{name:"Find products"}).waitFor({timeout:5000});
  assert.deepEqual(await tools.locator("a").evaluateAll(links=>links.map(link=>link.getAttribute("href"))),
    ["/dropship/connected-sites","/dropship/pushed?tab=import","/dropshipping?view=products"]);
  await fit();
  const picker=page.getByRole("button",{name:/^Selling country,/});
  await picker.click();
  const options=page.getByRole("listbox",{name:"Countries"});
  assert.deepEqual((await options.locator(".ob-country-code").allTextContents()).slice(0,5),["US","GB","AU","NZ","CA"]);
  assert.equal(await options.locator(".ob-country-flag").count(),249);
  await fit();
  const search=page.getByRole("combobox",{name:"Search countries"});
  await search.fill("UAE");
  assert.equal(await options.locator(".ob-country-code").first().textContent(),"AE");
  await search.fill("UK");
  await search.press("Enter");
  assert.match(await picker.innerText(),/United Kingdom/);
  await page.getByLabel("Store name").fill("Cove");
  await fit();
  assert.equal(await page.getByRole("button",{name:/Choose theme|Paid themes/}).count(),0);
  await page.getByRole("button",{name:/Choose products/}).click();
  await page.getByRole("button",{name:"Available only"}).click();
  await page.getByRole("button",{name:"Include unavailable"}).click();
  await page.getByRole("checkbox",{name:/Soap tray/}).check();
  await page.getByLabel("Margin for Soap tray").fill("50");
  const retail=page.getByLabel("Retail price in USD for Soap tray");
  const margin=page.getByLabel("Margin for Soap tray");
  assert.equal(await retail.inputValue(),"23.42");
  const review=page.getByRole("complementary",{name:"Review products"});
  await review.getByText("$23.42",{exact:true}).waitFor({timeout:5000});
  await retail.fill("19.99");
  assert.equal(await margin.inputValue(),"41.97");
  await review.getByText("$19.99",{exact:true}).waitFor({timeout:5000});
  const card=page.locator("article");
  await card.getByText("$8.39",{exact:true}).waitFor({timeout:5000});
  await card.getByText("$0.60",{exact:true}).waitFor({timeout:5000});
  await fit();
  for(const value of ["","10","19.999","50"]){
    await retail.fill(value);
    assert.equal(await retail.getAttribute("aria-invalid"),"true");
    assert(await review.getByRole("button",{name:/Select theme/}).isDisabled());
  }
  await retail.fill("19.99");
  await page.getByRole("button",{name:"Edit market"}).click();
  await page.getByRole("button",{name:/Choose products/}).click();
  assert.equal(await retail.inputValue(),"19.99");
  await review.getByRole("button",{name:"Apply to selected"}).click();
  assert.equal(await margin.inputValue(),"30");
  await margin.fill("50");
  assert.equal(await retail.inputValue(),"23.42");
  console.log("Retail, fee, profit, margin, validation and recheck passed",width,client);
  await page.getByRole("button",{name:"Edit market"}).click();
  await page.getByRole("button",{name:/Choose products/}).click();
  assert.equal(await page.getByLabel("Margin for Soap tray").inputValue(),"50");
  await page.getByLabel("Margin for Soap tray").fill("14");
  await review.getByRole("alert").waitFor({state:"visible",timeout:5000});
  assert.equal(await page.getByLabel("Margin for Soap tray").inputValue(),"14");
  await page.getByLabel("Search products").fill("no results");
  await page.getByText("No products match this view.",{exact:true}).waitFor({timeout:5000});
  assert(await review.getByRole("alert").isVisible());
  assert(await review.getByRole("button",{name:/Select theme/}).isDisabled());
  assert.equal(await page.getByRole("button",{name:/Create MCP link/}).count(),0);
  await review.getByRole("button",{name:"Go to invalid price"}).click();
  await page.locator('input[aria-invalid="true"]:focus').waitFor({timeout:5000});
  await page.getByLabel("Margin for Soap tray").fill("50");
  // Change the value first. Re-entering the generated amount alone emits no React change.
  await retail.fill("19.99");
  await retail.fill("23.42");
  assert.equal(await margin.inputValue(),"50.00");
  await review.getByRole("alert").waitFor({state:"detached",timeout:5000});
  if(width<880) await page.getByRole("button",{name:/Review prices/}).click();
  const create=page.getByRole("button",{name:/Create MCP link/});
  assert.equal(await create.count(),0);
  await page.getByLabel("Default margin (%)").fill("71");
  assert(await review.getByRole("button",{name:/Select theme/}).isDisabled());
  await page.getByLabel("Default margin (%)").fill("30");
  await fit();
  await review.getByRole("button",{name:/Select theme/}).click();
  const gallery=page.getByRole("region",{name:"Theme Bank",exact:true});
  await gallery.getByRole("button",{name:"Paid themes"}).waitFor({timeout:5000});
  assert.equal(await page.getByRole("button",{name:/^Preview /}).count(),50);
  const paid=page.getByRole("region",{name:"Juniper paid theme"});
  await page.getByRole("button",{name:"Paid themes",exact:true}).click();
  await paid.getByRole("heading",{name:"Juniper"}).waitFor({timeout:5000});
  await paid.getByText("Test price · USD 0.00",{exact:true}).waitFor({timeout:5000});
  assert.equal(await paid.getByRole("link",{name:"Contact for pricing"}).count(),0);
  await paid.getByRole("button",{name:"Dark mode"}).click();
  await paid.getByRole("searchbox").fill("soap");
  await paid.getByRole("searchbox").press("Enter");
  await paid.getByText("$23.42",{exact:true}).waitFor({timeout:5000});
  assert(!/goodsCents|handlingCents|delivered cost|margin/i.test(await paid.innerText()));
  assert(await gallery.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await fit();
  await paid.getByText("AI search",{exact:true}).waitFor({timeout:5000});
  await paid.getByLabel("Search catalogue").selectOption("store");
  await paid.getByText(/Live MCP/).waitFor({timeout:5000});
  await paid.getByRole("searchbox").fill("something for dry air under $20");
  await paid.getByRole("button",{name:"Search selected products"}).click();
  await paid.getByText("Air humidifier",{exact:true}).waitFor({timeout:5000});
  assert.equal(await paid.getByText("Soap tray",{exact:true}).count(),0);
  await fit();
  revoked=true;
  await paid.getByRole("button",{name:"Refresh"}).click();
  await paid.getByText(/Could not verify this MCP/).waitFor({timeout:5000});
  assert.equal(await paid.getByText("Air humidifier",{exact:true}).count(),0);
  await page.unroute(route,handler);
  await paid.getByRole("button",{name:"Use Juniper"}).click();
  await page.getByText(/· Juniper ·/).waitFor({timeout:5000});
  await page.getByRole("button",{name:/Change theme/}).click();
  await page.getByRole("button",{name:/Free themes/}).click();
  assert.equal(await page.getByRole("button",{name:/^Preview /}).count(),50);
  await page.getByRole("button",{name:"Favourite Linen",exact:true}).click();
  await page.getByLabel("Theme category").selectOption("Favourites");
  assert.equal(await page.getByRole("button",{name:/^Preview /}).count(),1);
  await page.getByLabel("Search themes").fill("linen");
  await page.getByRole("button",{name:"Preview Linen"}).click();
  await page.getByRole("button",{name:"Mobile",exact:true}).click();
  const mobile=page.getByRole("button",{name:"Mobile",exact:true});
  await mobile.hover();
  await page.getByRole("button",{name:"Mobile",pressed:true,exact:true}).waitFor({timeout:5000});
  const colours=await mobile.evaluate(async el=>{
    await Promise.allSettled(el.getAnimations().map(a=>a.finished));
    return [getComputedStyle(el).backgroundColor,getComputedStyle(el).color];
  });
  assert(["rgb(23, 84, 191)","rgb(17, 42, 85)"].includes(colours[0])&&colours[1]==="rgb(255, 255, 255)",JSON.stringify(colours));
  await gallery.getByText("Soap tray",{exact:true}).waitFor({timeout:5000});
  await fit();
  for(const tab of ["Product","Cart","Checkout"]){
    await gallery.getByRole("button",{name:tab,exact:true}).click();
    await fit();
  }
  await page.getByRole("button",{name:"Use this theme"}).click();
  assert(await create.isDisabled());
  await page.getByRole("heading",{name:"Review your catalogue"}).waitFor({timeout:5000});
  await fit();
  await page.getByRole("checkbox",{name:/Anyone with this link/}).check();
  await create.click();
  const url=await page.getByRole("textbox",{name:"MCP link"}).inputValue({timeout:5000});
  await page.getByText(/Your website has not been published/).waitFor({timeout:5000});
  const prompt=await page.getByRole("textbox",{name:"complete prompt"}).inputValue();
  assert(prompt.includes("Theme Bank · Linen"));
  await page.locator("summary").filter({hasText:"Copy the theme"}).click();
  await page.getByRole("heading",{name:"4. Check before publishing"}).waitFor({timeout:5000});
  assert.equal(url,"https://app.octopusb2b.com/api/storefront/mcp/"+handle);
  assert(prompt.includes("Add to Cart")&&prompt.includes("Buy Now")&&prompt.includes("Guest checkout"));
  assert(prompt.includes("Payment gateway")&&prompt.includes("live payments and order submission off"));
  assert(prompt.includes(url)&&prompt.includes("Cove")&&!prompt.includes("goodsCents"));
  await page.getByLabel("Prompt style").selectOption("Editorial");
  assert((await page.getByRole("textbox",{name:"website prompt"}).inputValue()).includes("editorial"));
  assert.equal(await page.getByRole("link",{name:"Open "+client}).getAttribute("href"),origin+"/");
  assert.equal(await page.getByRole("button",{name:/order|checkout|pay now/i}).count(),0);
  await fit();
  const endpoint="http://localhost:3000"+new URL(url).pathname;
  async function call(method,params){
    const res=await page.request.post(endpoint,{headers:{origin},data:{jsonrpc:"2.0",id:1,method,params}});
    assert.equal(res.status(),200);
    return res.json();
  }
  const version=client==="ChatGPT"?"2025-06-18":"2025-11-25";
  assert.equal((await call("initialize",{protocolVersion:version,clientInfo:{name:client,version:"1"},capabilities:{}})).result.protocolVersion,version);
  assert.deepEqual((await call("tools/list",{})).result.tools.map(x=>x.name),["get_storefront","build_site_brief"]);
  const tool=name=>call("tools/call",{name,arguments:{}});
  const data=JSON.parse((await tool("get_storefront")).result.content[0].text);
  assert.equal(data.checkoutEnabled,false);
  assert.deepEqual(data.products,[{id:"abc",title:"Soap tray",available:true,priceCents:2342}]);
  assert.equal((await tool("build_site_brief")).result.content[0].text,prompt);
  for(const name of ["checkout","submit_order","charge"])assert((await tool(name)).error);
  await page.getByRole("button",{name:/Change theme/}).click();
  const modal=page.getByRole("dialog");
  await modal.evaluate(el=>el.scrollTop=el.scrollHeight);
  await page.keyboard.press("Escape");
  await modal.waitFor({state:"hidden"});
  await page.getByRole("button",{name:/Change theme/}).click();
  await modal.getByRole("button",{name:"Cancel"}).waitFor({state:"visible"});
  assert.equal(await modal.evaluate(el=>el.scrollTop),0);
  await page.getByRole("button",{name:"Preview Circuit",exact:true}).click();
  await page.getByLabel("Monogram").fill("CV");
  await page.getByRole("button",{name:/Save theme/}).click();
  await page.getByText(/Prompt updated/).waitFor({timeout:5000});
  const revised=await page.getByRole("textbox",{name:"complete prompt"}).inputValue();
  assert(revised.includes("Circuit")&&revised.includes("CV")&&revised.includes(url));
  assert.equal(await page.getByRole("textbox",{name:"MCP link"}).inputValue(),url);
  console.log("MCP builder and protocol fixture passed",client,width);
};
