// Use the production CSS and React harness from product-summary.cjs, with no account or writes.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const ts = require("typescript");

module.exports = async (page, width, define) => {
  for (const [id, file] of Object.entries({
    "./numbers": "app/rfq/numbers.ts",
    "./projects": "app/turnkey-projects/new/projects.ts",
    "@/lib/sample-route": "lib/sample-route.ts",
    "@/lib/sample-quote-handoff": "lib/sample-quote-handoff.ts",
    "@/lib/shipping-parcel": "lib/shipping-parcel.ts",
  })) await define(id, ts.transpileModule(fs.readFileSync("src/"+file,"utf8"), {
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
  }).outputText);
  await page.addScriptTag({content:`
    Object.assign(modules,{
      "./gallery.module.css":{}, "./actions":{sendRfq:()=>{throw Error("Unexpected send")}},
      "@/components/SourcingSteps":{SourcingSteps:()=>null},
      "@/components/country":{CountryField:()=>h("span",null,"Country"),PortField:()=>null,Flag:()=>null},
      "@/components/forms":{Field:({children})=>children},
      "@/components/catalogue/Photo":modules["./Photo"],
      "@/app/verification/countries":{countryName:code=>code},
      "@/lib/duty-terms":{DUTY_CHIP:{},dutyLabel:()=>({short:"DAP",long:"Duty may apply"})},
      "@/lib/sample-mode":{sampleSandboxOnly:true},
      "@/lib/quality":{record:()=>{},afterPaint:()=>{}}
    });
    window.fetch=async (url,opts)=>{
      if(url!=="/api/dropship-sample/quote")throw Error("Unexpected network request");
      const {variant,country,qty,postcode}=JSON.parse(opts.body);
      return {ok:true,json:async()=>({country,qty,postcode,variant:{id:variant},quoteId:"fixture",
        processing:25,goods:20,sampleFee:200,options:[{serviceName:"Saver",serviceCode:"OCT-AA",
        shipping:976,vat:0,subtotal:1221,total:1221}]})};
    };
    const mountPoint=document.createElement("div");
    document.querySelector("main").replaceChildren(mountPoint);
    const root=modules["react-dom/client"].createRoot(mountPoint);
  `});
  for(const [id,path] of Object.entries({
    rfq:"app/rfq/client",turnkey:"app/turnkey-projects/new/EnquiryForm",drop:"components/catalogue/SampleCheckout"
  })) await define(id,ts.transpileModule('import * as React from "react";\n'+fs.readFileSync("src/"+path+".tsx","utf8"),{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}
  }).outputText);
  const mount = content=>page.addScriptTag({content:"root.render("+content+");"});
  const fit = async name=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+" overflow "+width);
  page.setDefaultTimeout(5000);
  page.on("pageerror", error=>console.error("Journey render", error.message));
  await mount('h(modules.rfq.RfqForm,{product:{id:"demo",title:"Sample cable",moq:10,unit:"pcs",specs:[],tiers:[{min_qty:10,cents:150},{min_qty:25,cents:100}]},draft:{},countries:[],idem:"fixture"})');
  await page.getByRole("button",{name:/Use 25 pcs/}).click();
  assert.equal(await page.locator("#qty").inputValue(),"25");
  assert(!await page.locator("#spec").isVisible());
  await page.locator("summary").filter({hasText:"Customisation"}).click();
  assert(await page.locator("#spec").isVisible());
  await fit("RFQ");
  await mount('h(modules.turnkey.ProjectPicker,{preset:"cafe",projects:[{project_id:"cafe",title:"Cafe",category:"Food"}],className:"w-full"})');
  await page.getByRole("button",{name:"Rename project"}).waitFor();
  assert.equal(await page.locator('[name=title]').inputValue(),"Cafe");
  await page.getByRole("button",{name:"Rename project"}).click();
  await page.locator('[name=title]').fill("New cafe");
  assert.equal(await page.locator('[name=catalogue_project]').inputValue(),"cafe");
  await fit("Turnkey");
  const checkout=(country,sandbox)=>mount('h(modules.drop.SampleCheckout,'+JSON.stringify({
    key:country+String(sandbox),country,countryLabel:country,postcode:"",qty:1,variant:"demo",productId:"demo",
    productHref:"/dropshipping/demo",service:"",scope:"test",wallet:{available:null},addresses:[],companyName:"",remembered:null,email:null,onlinePayments:false,sandbox,verified:true
  })+')');
  await checkout("AE",true);
  const pay=page.getByRole("button",{name:/Continue to Airwallex sandbox/});
  await page.getByRole("radiogroup",{name:"Delivery service"}).getByText("Saver").waitFor();
  await page.waitForFunction(()=>document.querySelector("#checkout-summary button:not(:disabled)")?.textContent.includes("12.21"));
  assert(await pay.isEnabled());
  assert.equal(await page.getByText("Recipient name").count(),0);
  await fit("Checkout");
  await checkout("AU",true);
  await page.getByText(/Enter a postcode to see/).waitFor();
  assert(await pay.isDisabled());
  await checkout("AE",false);
  await page.getByText(/Payment testing is unavailable/).waitFor();
  assert.equal(await pay.count(),0);
  // Exercise the actual Personal form without a signed-in customer or a live write.
  await page.addScriptTag({content:`
    window.deliveryCalls=[];
    modules["@/components/country"].CountryPicker=()=>h("span",null,"India");
    modules["./phone"]={callingPrefix:()=>"+91",localInput:(_,p)=>p,internationalPhone:(_,p)=>p.length===10?"+91"+p:null};
    modules["@/lib/supabase/client"]={createClient:()=>({rpc:async(name,a)=>{
      deliveryCalls.push(a);
      return {data:a.p_action==="read"?{owner:true,editable:true,status:"not_started",details:{country:"IN"}}:
        a.p_action==="save"?{revision:"fixture"}:{status:"delivery_saved"}};
    }})};
    window.fetch=async()=>({ok:false});
  `});
  for (const name of ["countries.ts","requirements.ts","PostalAddress.tsx","Centre.tsx"]) {
    await define("./"+name.split(".")[0],ts.transpileModule('import * as React from "react";\\n'+fs.readFileSync("src/app/verification/"+name,"utf8"),{
      fileName:name,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}
    }).outputText);
  }
  await mount('h(modules["./Centre"].default,{user:"fixture",org:"fixture",email:"test@example.invalid"})');
  await page.locator('input[autocomplete=name]').fill("Test Recipient");
  assert.equal(await page.locator("form input[type=file], form input[type=checkbox]").count(),0);
  await page.locator('select[autocomplete=address-level1]').selectOption({label:"Kerala"});
  const pin=page.locator('input[autocomplete=postal-code]');
  await pin.fill("123");
  assert.equal(await pin.evaluate(el=>el.checkValidity()),false);
  await pin.fill("680001");
  await page.locator('input[autocomplete=address-level2]').fill("Test City");
  await page.locator('input[autocomplete=street-address]').fill("Test Street");
  await page.locator('input[type=tel]').fill("9999999999");
  await page.getByRole("button",{name:"Save delivery details"}).click();
  await page.getByText("Delivery details saved for checkout").waitFor();
  assert.equal(await page.evaluate(()=>window.deliveryCalls.at(-1).p_declare),false);
  await fit("Personal delivery");
  await page.locator('input[value=company]').check();
  await page.getByText(/3[.] Documents/).waitFor();
  console.log("Journey forms passed",width);
};
