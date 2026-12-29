// Local CI only. Mount the real merchant components with an isolated RPC boundary.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
module.exports=async function stores(page,width,styles){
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
  for(const [name,file] of [["choices","components/store-builder/StoreChoices"],["sites","app/dropship/connected-sites/page"]]){
   const source='import * as React from "react";\n'+fs.readFileSync("src/"+file+".tsx","utf8");
   await define(name,ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText);
  }
  await page.addScriptTag({content:'const h=modules.react.createElement;const root=modules["react-dom/client"].createRoot(document.getElementById("stores"));root.render(h(modules.choices.StoreChoices));'});
  const fit=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),client+" overflow at "+width);
  for(const href of ["store-builder","connected-sites"])await page.locator('a[href="/dropship/'+href+'"]').waitFor({timeout:5000});
  await fit();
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
