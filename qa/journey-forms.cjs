// Use the production CSS and React harness from product-summary.cjs, with no account or writes.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const ts = require("typescript");

module.exports = async (page, width, define) => {
  await define("libphonenumber-js",fs.readFileSync("node_modules/libphonenumber-js/bundle/libphonenumber-js.min.js","utf8"));
  for (const [id, file] of Object.entries({
    "@/app/verification/phone":"app/verification/phone.ts",
    "./shipping-parcel":"lib/shipping-parcel.ts",
    "@/lib/delivery":"lib/delivery.ts",
    "@/lib/address-policy":"lib/address-policy.ts",
    "@/lib/postal-memory": "lib/postal-memory.ts",
    "./numbers": "app/rfq/numbers.ts",
    "./timing": "app/rfq/timing.ts",
    "./projects": "app/turnkey-projects/new/projects.ts",
    "@/lib/sample-route": "lib/sample-route.ts",
    "@/lib/sample-quote-handoff": "lib/sample-quote-handoff.ts",
    "@/lib/shipping-parcel": "lib/shipping-parcel.ts",
  })) await define(id, ts.transpileModule(fs.readFileSync("src/"+file,"utf8"), {
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
  }).outputText);
  await page.addScriptTag({content:`
    Object.assign(modules,{
      "@/lib/viewer":{getViewer:async()=>({user:{id:"demo"},orgIds:["fixture"],supabase:{rpc:async(name,args)=>{
        if(name!=="my_sample_test_documents")throw Error("unexpected history RPC");
        const ref="11111111-2222-4333-8444-555555555555";
        return {data:args.p_ref&&args.p_ref!==ref?[]:[{ref,item:"USB-A to USB-C Braided Charging Cable, 1m, Aluminium Shell · DS-000014-01 · Colour Black, Size 1m",amount:553,mailed_at:"2026-12-23T15:12:26Z",paid_at:"2026-12-23T14:16:02Z",country:"IN",service:"Octopus Tracked Packet",qty:1,goods:88,packing:25,fee:200,shipping:240,vat:0}]};
      }}})},
      "./gallery.module.css":{}, "./actions":{sendRfq:()=>{throw Error("Unexpected send")}},
      "@/components/SourcingSteps":{SourcingSteps:()=>null},
      "@/components/country":{CountryField:()=>h("span",null,"Country"),PortField:()=>null,Flag:()=>null},
      "@/components/forms":{DeliveryGate:modules.react.createContext(null),Field:({children})=>children},
      "@/components/catalogue/Photo":modules["./Photo"],
      "@/app/verification/countries":{countryName:code=>code},
      "@/lib/duty-terms":{DUTY_CHIP:{},dutyLabel:()=>({short:"DAP",long:"Duty may apply"})},
      "@/lib/sample-mode":{sampleSandboxOnly:true},
      "@/lib/quality":{record:()=>{},afterPaint:()=>{}}
    });
    // about:blank has no origin storage. Supply just the test checkout attempt.
    Object.defineProperty(window,"sessionStorage",{configurable:true,value:{
      getItem:key=>key.startsWith('["sample-sandbox-v3"')?"fixture-attempt":null,
      setItem(){},removeItem(){}
    }});
    window.fetch=async (url,opts)=>{
      if(url.startsWith("/api/locations?"))return {ok:true,json:async()=>({regions:["Kerala","Goa"],cities:[["Thrissur","Kerala","Trichur"],["Panaji","Goa","Panjim"]]})};
      if(url.startsWith("/api/postal?")){
        const code=new URL(url,"https://test.invalid").searchParams.get("code");
        const places=code==="K1A 0B1"?[{city:"Ottawa",state:"Ontario"}]:
          code==="10001"?[{city:"New York",state:"New York"}]:
          code==="680001"?[{city:"Thrissur",state:"Kerala"},{city:"Locality",state:"Kerala"}]:[];
        return {ok:true,json:async()=>({places,area:code==="K1A 0B1"})};
      }
      if(url==="/api/sample-demo/resume" && JSON.parse(opts.body).attempt==="fixture-attempt")
        return {ok:true,json:async()=>({confirmed:true,ref:"11111111-2222-4333-8444-555555555555",amount:1421})};
      if(url!=="/api/dropship-sample/quote")throw Error("Unexpected network request");
      const {variant,country,qty,postcode}=JSON.parse(opts.body);
      const shipping=postcode==="10001" ? 1176 : 976;
      return {ok:true,json:async()=>({country,qty,postcode,title:"Sample cable",variant:{id:variant,label:"Black"},quoteId:"fixture",
        processing:25,goods:20,sampleFee:200,options:[{serviceName:"Saver",serviceCode:"OCT-AA",
        shipping,vat:0,subtotal:245+shipping,total:245+shipping}]})};
    };
    const mountPoint=document.createElement("div");
    document.querySelector("main").replaceChildren(mountPoint);
    const root=modules["react-dom/client"].createRoot(mountPoint);
  `});
  for(const [id,path] of Object.entries({
    "@/components/PlaceInput":"components/PlaceInput",
    "@/components/PostalInput":"components/PostalInput",
    "@/components/PostalLookup":"components/PostalLookup",
    "@/components/Delivery":"components/Delivery",
    historyView:"components/SandboxHistory",
    "./SampleInvoice":"components/catalogue/SampleInvoice",
    "./SampleDemoCard":"components/catalogue/SampleDemoCard",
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
  const timing = page.locator("#needed_timing");
  assert.equal(await page.locator("#needed_by").count(),0);
  await timing.selectOption({label:"Custom date"});
  assert.equal(await page.locator("#needed_by").evaluate(e=>e.required),true);
  await fit("RFQ custom date");
  await timing.selectOption({label:"Immediate"});
  assert.equal(await page.locator("#needed_by").count(),0);
  await fit("RFQ");
  // This form is mounted locally with a stub action. No files leave the browser.
  const upload = page.locator("#rfq-files");
  const fileStatus = page.locator("#file-note");
  const png = {name:"drawing-"+"x".repeat(130)+".png", mimeType:"image/png",
    buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64")};
  const clearFiles = page.getByRole("button",{name:"Clear files"});
  const sendQuote = page.getByRole("button",{name:"Send quote request"});
  await upload.setInputFiles(png);
  await fileStatus.filter({hasText:png.name}).waitFor();
  assert(await page.getByText("Replace files",{exact:true}).isVisible());
  assert(await clearFiles.isVisible());
  await fit("RFQ long filename");
  const disclosure = page.locator("summary").filter({hasText:"Customisation"});
  await disclosure.click();
  assert((await disclosure.innerText()).includes("1 file selected"));
  await disclosure.click();
  await upload.setInputFiles(Array(5).fill(png));
  await fileStatus.filter({hasText:"up to four files"}).waitFor();
  assert(await sendQuote.isDisabled());
  await upload.setInputFiles([{...png,name:"first.png"},{...png,name:"second.png"}]);
  await fileStatus.filter({hasText:"2 files selected"}).waitFor();
  assert(await sendQuote.isEnabled());
  await fit("RFQ replacement");
  await clearFiles.click();
  await clearFiles.waitFor({state:"detached"});
  assert.equal(await upload.inputValue(),"");
  assert.equal(await fileStatus.textContent(),"");
  assert.equal(await page.locator("#qty").inputValue(),"25");
  console.log("RFQ attachment selection, replacement and clearing passed",width);
  await mount('h(modules.turnkey.ProjectPicker,{preset:"cafe",projects:[{project_id:"cafe",title:"Cafe",category:"Food"}],className:"w-full"})');
  await page.getByRole("button",{name:"Rename project"}).waitFor();
  assert.equal(await page.locator('[name=title]').inputValue(),"Cafe");
  await page.getByRole("button",{name:"Rename project"}).click();
  await page.locator('[name=title]').fill("New cafe");
  assert.equal(await page.locator('[name=catalogue_project]').inputValue(),"cafe");
  await fit("Turnkey");
  const checkout=(country,sandbox)=>mount('h(modules.drop.SampleCheckout,'+JSON.stringify({
    key:country+String(sandbox),country,countryLabel:country,postcode:"",qty:1,variant:"demo",productId:"demo",
    productHref:"/dropshipping/demo",service:"",scope:"test",wallet:{available:null},book:{entries:country==="US"?[{country,name:"Test Buyer",phone:"+12125550123",line1:"10 Test St",line2:"",city:"New York",region:"NY",postalCode:"10282"}]:[],name:"",phone:""},email:null,onlinePayments:false,sandbox,verified:true
  })+')');
  await checkout("AE",true);
  const pay=page.getByRole("button",{name:/Enter test card details/});
  await page.getByRole("radiogroup",{name:"Delivery service"}).getByText("Saver").waitFor();
  assert(await pay.isDisabled());
  const confirm=page.getByRole("button",{name:"Confirm delivery address"});
  await confirm.click();
  assert(await pay.isDisabled());
  await page.getByLabel("Recipient name").fill("Test Buyer");
  await page.getByLabel("Phone").fill("+971501234567");
  await page.getByLabel("Street address").fill("Test Street");
  const emirate=page.locator('input[autocomplete="shipping address-level1"]');
  const cityInput=page.locator('input[autocomplete="shipping address-level2"]');
  assert.equal(await page.locator('input[autocomplete="postal-code"]').count(),0);
  await emirate.click();
  assert.equal(await page.getByRole("option").count(),7);
  await emirate.fill("shar");
  await page.getByRole("option",{name:"Sharjah"}).click();
  await cityInput.click();
  assert.equal(await page.getByRole("option",{name:/Hatta/}).count(),0);
  await cityInput.fill("khorf");
  await cityInput.press("ArrowDown");
  await cityInput.press("Enter");
  assert.equal(await cityInput.inputValue(),"Khor Fakkan");
  await emirate.fill("");
  await cityInput.fill("alain");
  await page.getByRole("option",{name:/Al Ain/}).click();
  assert.equal(await emirate.inputValue(),"Abu Dhabi");
  await emirate.fill("Dub");
  await page.getByRole("option",{name:"Dubai"}).click();
  assert.equal(await cityInput.inputValue(),"");
  await cityInput.fill("Dubai");
  await fit("Emirate and city search");
  await confirm.click();
  assert(await pay.isEnabled());
  assert.equal(await page.getByText("Recipient name").count(),0);
  await fit("Checkout");
  await checkout("US",true);
  await page.getByText("10 Test St",{exact:false}).waitFor();
  assert(await pay.isDisabled());
  await confirm.click();
  assert(await pay.isEnabled());
  await page.getByRole("button",{name:"Edit address"}).click();
  assert(await pay.isDisabled());
  await page.getByLabel("Postcode").fill("10001");
  assert.equal(await page.getByRole("radiogroup").count(),0);
  await confirm.click();
  await page.getByRole("radiogroup").waitFor();
  assert(await pay.isEnabled());
  assert.match(await pay.innerText(),/14\.21/);
  await pay.click();
  const receipt=page.locator("#sample-receipt");
  await receipt.getByRole("heading",{name:"Test payment confirmed"}).waitFor();
  const invoice=await receipt.innerText();
  for(const field of ["11111111-2222-4333-8444-555555555555","14.21","Sanford China","Hong Kong","Sample cable","Black","Thank you","Terms and conditions"])
    assert(invoice.includes(field),field);
  assert.equal(await page.locator("#octo-sample-card").count(),0);
  assert.equal(await receipt.locator("img").getAttribute("src"),"/octopus-b2b-logo.jpg");
  const print=receipt.getByRole("button",{name:"Print or save PDF"});
  assert(await print.isVisible());
  await fit("Sample receipt");
  if(page.context().browser()?.browserType().name()==="chromium"){
    await page.emulateMedia({media:"print"});
    assert(await print.isHidden());
    assert(await receipt.isVisible());
    await page.emulateMedia({media:"screen"});
  }
  console.log("Sandbox receipt and invoice passed",width);
  for (const orders of [true,false]) {
    await page.addScriptTag({content:'modules.historyView.SandboxHistory({orders:'+orders+'}).then(view=>root.render(view))'});
    const link=page.getByRole("link",{name:orders?"View receipt":"View invoice",exact:true});
    await link.waitFor();
    assert.equal(await link.getAttribute("href"),"/invoices/sandbox/11111111-2222-4333-8444-555555555555");
    assert.match(await page.locator("main").innerText(),/5\.53/);
    assert(await page.getByText("Confirmation email sent",{exact:true}).isVisible());
    await fit(orders?"Orders history":"Invoices history");
    await page.addScriptTag({content:'modules.historyView.readTestInvoices("11111111-2222-4333-8444-555555555555").then(rows=>root.render(h(modules["./SampleInvoice"].SampleInvoice,{receipt:modules.historyView.testInvoice(rows[0])})))'});
    await receipt.getByText("Octopus Tracked Packet",{exact:true}).waitFor();
    assert.match(await receipt.innerText(),/5\.53/);
    assert(await receipt.getByRole("link",{name:"All invoices"}).isVisible());
    await fit("Saved invoice");
  }
  console.log("Saved sample order, invoice and private link passed",width);
  await checkout("CA",true);
  const postal=page.locator('input[autocomplete="postal-code"]');
  await postal.fill("k1a0b1");
  await postal.press("Tab");
  assert.equal(await postal.inputValue(),"K1A 0B1");
  const options=page.getByLabel("Postal code suggestions");
  await options.waitFor();
  const state=page.locator('input[autocomplete="shipping address-level1"]');
  const city=page.locator('input[autocomplete="shipping address-level2"]');
  assert.equal(await state.inputValue(),"Ontario");
  assert.equal(await city.inputValue(),"");
  await options.selectOption("0");
  assert.equal(await city.inputValue(),"Ottawa");
  await fit("Canadian checkout");
  await checkout("US",false);
  await page.getByRole("button",{name:"Edit address"}).click();
  await city.fill("");
  await state.fill("");
  await postal.fill("10001");
  await page.waitForFunction(()=>document.querySelector('input[autocomplete="shipping address-level2"]')?.value==="New York");
  assert.equal(await state.inputValue(),"New York");
  await postal.fill("00501");
  await page.getByText(/No match/).waitFor();
  assert.equal(await city.inputValue(),"");
  await postal.fill("10001");
  await city.fill("My locality");
  await options.waitFor();
  assert.equal(await city.inputValue(),"My locality");
  await checkout("IN",true);
  await postal.fill("680001");
  await options.waitFor();
  assert.equal(await state.inputValue(),"Kerala");
  assert.equal(await city.inputValue(),"");
  await fit("Multiple localities");
  await city.fill("Trichur");
  await page.getByRole("listbox",{name:"City choices"}).getByRole("option",{name:/Thrissur/}).click();
  assert.equal(await city.inputValue(),"Thrissur");
  await city.fill("Manual town");
  await city.press("Tab");
  assert.equal(await city.inputValue(),"Manual town");
  await checkout("AU",true);
  await page.getByText(/Enter a postcode to see/).waitFor();
  assert(await pay.isDisabled());
  await checkout("AE",false);
  await page.getByText(/Payment testing is unavailable/).waitFor();
  assert.equal(await pay.count(),0);
  for(const kind of ["sourcing","pool"]){
    const address={country:"US",name:"Test Buyer",phone:"+12125550123",line1:"10 Test St",line2:"",city:"New York",region:"NY",postalCode:"10282"};
    const props={key:kind,book:{entries:[address],name:"",phone:""},...(kind==="sourcing"?{country:"US",city:"New York"}:{})};
    await mount('h(modules["@/components/Delivery"].OrderDelivery,'+JSON.stringify(props)+',h("button",null,"Submit '+kind+'"))');
    const submit=page.getByRole("button",{name:"Submit "+kind});
    await submit.waitFor();
    assert(await submit.isDisabled());
    await confirm.click();
    assert(await submit.isEnabled());
    await page.getByRole("button",{name:"Edit address"}).click();
    assert(await submit.isDisabled());
    await page.getByLabel("City").fill("Boston");
    if(kind==="sourcing")await page.getByText(/Request updated freight/).waitFor();
    else await confirm.click();
    assert.equal(await submit.isEnabled(),kind==="pool");
    await fit(kind);
  }
  console.log("Journey forms passed",width);
};
