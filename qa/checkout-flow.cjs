// Run with a local Next production build configured against the loopback fixture only.
const http=require("node:http");
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const id="00000000-0000-4000-8000-000000000001";
const user={id,email:"qa@example.invalid",role:"authenticated",aud:"authenticated",app_metadata:{},user_metadata:{},identities:[],created_at:new Date().toISOString()};
const row={id,org_id:id,code:"QA",currency:"USD",title:"QA cable",created_at:user.created_at};
const nextYear=new Date(Date.now()+86400000).toISOString();
const cost=qty=>({unit:577,deposit:Math.round(qty*57.7),currency:"USD"});
let order,pledge,requests;
const tables={
  organizations:[{kyc_status:"verified",kyc_valid_until:null,buyer_code:"QA"}],org_members:[{member_role:"owner"}],
  profiles:[{full_name:"Test Buyer",phone:"+12125550123"}],
  addresses:[{line1:"10 Test Street",city:"New York",region:"NY",postal_code:"10282",country:"US"}],
  quotes:[{...row,rfq_id:id,status:"sent",valid_until:nextYear,quantity:10,unit_price_cents:1000,shipping_cents:1500,lead_time_days:7,incoterm:"DAP"}],
  rfqs:[{...row,destination_city:"New York",destination_country:"US",unit:"pcs",quantity:10}],
  terms_versions:[{id,version:"test"}],
  pools:[{...row,status:"open",product_id:id,target_qty:100,min_pledge:1,filled_qty:0,pool_price_minor:577,deadline_at:nextYear,deposit_pct:10,max_buyers:25}],
  products:[{...row,unit:"pcs",slug:"test"}]
};
const server=http.createServer(async(req,res)=>{
  let body="";for await(const chunk of req)body+=chunk;
  const key=req.url.split("?")[0].split("/").pop(),args=body?JSON.parse(body):{};
  let data=tables[key]??[];
  if(key==="user")data=user;
  if(key==="customer_lists_v1")data={saved:[],recent:[],revision:0};
  if(key==="my_org_ids")data=[id];
  if(key==="is_staff")data=false;
  if(key==="current_legal_entity_id")data=id;
  if(key==="setting")data=30;
  if(key==="compute_uae_vat")data=[{total_cents:11500,vat_cents:0}];
  if(key==="customer_purchase")data={direct:true,role:"owner",pending:null,total:11500,currency:"USD",terms:id,vat:0,rate:30,stamp:"qa"};
  if(key==="portal_budget")data={active:false};
  if(key==="customer_pool_cost")data=cost(args.p_qty);
  if(key==="checkout_with_delivery"){
    requests.push(args);
    if(args.p_action==="order"){order={...row,code:"QA-ORDER",quantity:10,unit_price_cents:1000,shipping_cents:1500,paid_cents:0,total_cents:11500,deposit_cents:3450,status:"deposit_pending"};data={order_code:order.code};}
    else {pledge={...row,qty:args.p_input.qty,status:"paid",deposit_minor:args.p_input.cost.deposit};data={pledge:id};}
  }
  if(key==="orders"&&order)data=[order];
  if(key==="order_events"&&order)data=[{...row,title:"Proforma invoice issued"}];
  if(key==="pool_pledge_mine_view"&&pledge)data=[pledge];
  res.setHeader("Content-Type","application/json");
  res.end(JSON.stringify(data));
});
(async()=>{
  const origin="http://127.0.0.1:3185";
  await new Promise(resolve=>server.listen(54321,"127.0.0.1",resolve));
  const browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM||undefined});
  try{for(const width of [1440,390,320]){
    requests=[];order=pledge=null;
    const page=await browser.newPage({viewport:{width,height:900},isMobile:width<600,hasTouch:width<600});
    const fixtureToken=[{typ:"JWT"},{sub:id,aal:"aal1",exp:Math.floor(Date.now()/1000)+3600},"fixture-only"].map(v=>Buffer.from(JSON.stringify(v)).toString("base64url")).join(".");
    const session={access_token:fixtureToken,refresh_token:"fixture-only",expires_at:Math.floor(Date.now()/1000)+3600,user};
    await page.context().addCookies([{name:"sb-127-auth-token",value:"base64-"+Buffer.from(JSON.stringify(session)).toString("base64url"),url:origin}]);
    await page.route("**/*",route=>new URL(route.request().url()).hostname==="127.0.0.1"?route.continue():route.abort());
    page.setDefaultTimeout(8000);
    page.on("pageerror",e=>console.error(e.stack));
    const button=name=>page.getByRole("button",{name});
    const fit=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Overflow at "+width);
    try{
      await page.goto(origin+"/quotes/QA");
      const accept=button("Accept and create order");
      await accept.waitFor();assert(await accept.isDisabled());await fit();
      await button("Confirm delivery address").click();
      await page.getByRole("checkbox",{name:/authorized/}).check();
      await accept.click();await page.waitForURL("**/orders/QA-ORDER");
      await page.getByText("Proforma invoice issued",{exact:true}).first().waitFor();await fit();
      assert.equal(requests.length,1);assert.equal(requests[0].p_action,"order");
      await page.goto(origin+"/pools/QA");
      const join=button("Join the pool");
      await join.waitFor();assert(await join.isDisabled());
      await page.getByLabel(/Quantity/).fill("1.5");
      await page.getByText(/Enter a whole number/).waitFor();
      await page.getByLabel(/Quantity/).fill("2");
      await page.getByLabel("Product variant").fill("Standard");
      await page.getByText(/Deposit due now.*1.15/).waitFor();await fit();
      await button("Confirm delivery address").click();
      await page.getByRole("checkbox",{name:/escrow/}).check();
      await page.getByLabel(/Quantity/).fill("3");
      await page.getByText(/Deposit due now.*1.73/).waitFor();
      const agree=page.getByRole("checkbox",{name:/escrow/});
      assert(!await agree.isChecked());await agree.check();await join.click();
      await page.getByText(/Commitment confirmed|Deposit paid|Paid/i).first().waitFor();
      assert.equal(requests.length,2);
      assert.deepEqual(requests[1].p_input.cost,cost(3));
      assert.equal(requests[1].p_input.variant,"Standard");
      for(const r of requests){assert.equal(r.p_input.confirmed,"yes");assert.equal(r.p_delivery.postalCode,"10282")}
      await page.reload();await page.getByText(/1.73/).first().waitFor();assert.equal(await join.count(),0);await fit();
      console.log(width,"sourcing and group checkout passed");
    }catch(e){console.log((await page.locator("body").innerText()).slice(-1050));throw e}
    await page.close();
  }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
