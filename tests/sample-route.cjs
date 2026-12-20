const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

function load(path, imports, env = {}, onFetch = () => { throw Error("Unexpected network request"); }) {
  const mod = {};
  const code = ts.transpileModule(readFileSync("src/" + path + ".ts","utf8"), {
    compilerOptions: {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText;
  new Function("exports","require","process","fetch",code)(mod, key => {
    assert.ok(key in imports, key);
    return imports[key];
  },{env},onFetch);
  return mod;
}
test("sandbox mode disables both hosted payment calls without a network request",async () => {
  for (const flag of [undefined,"false","TRUE","1"]) {
    let calls=0;
    const {samplePaymentReady,startSampleOnlineCheckout}=load("lib/sample-pay.server",{
      "@/lib/hosts":{appUrl:()=>"https://example.invalid"},
    },{SAMPLE_HOSTED_PAYMENTS_ENABLED:flag},async()=>{calls++;return Response.json({available:true})});
    assert.equal(await samplePaymentReady(),false);
    const response=await startSampleOnlineCheckout("fixture","order","https://example.invalid");
    assert.equal(response.ok,false);
    assert.equal(response.code,"unavailable");
    assert.equal(calls,0);
  }
});
test("configured checkout requires a positive HQ response without sending credentials",async () => {
  const { samplePaymentReady } = load("lib/sample-pay.server", {
    "@/lib/hosts": { appUrl:(app,path) => app + path }
  },{SAMPLE_HOSTED_PAYMENTS_ENABLED:"true"});
  assert.equal(await samplePaymentReady(async (url,init) => {
    assert.equal(url,"hq/api/v1/payments/sample-checkout");
    assert.equal(init.method,"GET");
    assert.equal(init.headers,undefined);
    assert.equal(init.redirect,"error");
    assert.equal(init.cache,"no-store");
    return Response.json({available:true});
  }),true);
  for (const body of [{}, {available:"true"}, {available:false}]) {
    assert.equal(await samplePaymentReady(async()=>Response.json(body)),false);
  }
  assert.equal(await samplePaymentReady(async()=>Response.json({available:true},{status:503})),false);
  assert.equal(await samplePaymentReady(async()=>{throw Error("offline")}),false);
});
test("unavailable sample checkout creates no order, and wallet stays independent",async()=>{
  let checks=0, available=false, session=null;
  const modes=[];
  const supabase={
    rpc:async(_,args)=>{
      assert.equal(args.p_shipping_address.expected_total_cents,1250);
      modes.push(args.p_pay_mode);
      return {data:{ok:true,payment_state:"paid"}};
    },
    auth:{getSession:async()=>({data:{session}})}
  };
  const { POST } =load("app/api/dropship-sample/order/route",{
    "@/lib/viewer":{getViewer:async()=>({user:{},orgIds:["single"],supabase})},
    "@/lib/hosts":{},
    "@/lib/sample-mode":{sampleSandboxOnly:false},
    "@/lib/sample-pay.server":{samplePaymentReady:async()=>{checks++;return available}},
  });
  const id="fbdd00a2-3f23-48c5-9e59-beed2eb3ee41";
  const submit=(payMode,overrides={})=>POST(new Request("https://example.invalid/order",{method:"POST",body:JSON.stringify({
    payMode,expectedTotal:1250,...overrides,variant:id,idempotencyKey:id,quoteId:id,service:"OCT-AB",qty:1,
    name:"Fixture",address:{line1:"Street",city:"City",country:"AE"}
  })}));
  for(const payMode of ["wallet","online"]){
    for(const expectedTotal of [undefined,null,0,-1,0.2,"1250",Number.MAX_SAFE_INTEGER+1]){
      const rejected=await submit(payMode,{expectedTotal});
      assert.equal(rejected.status,409);
      assert.equal((await rejected.json()).code,"REVIEW");
    }
  }
  assert.equal(checks,0);
  assert.deepEqual(modes,[]);
  assert.equal((await submit("online")).status,503);
  assert.deepEqual(modes,[]);
  assert.equal((await submit("wallet")).status,200);
  assert.equal(checks,1);
  assert.deepEqual(modes,["wallet"]);
  available=true;
  assert.equal((await submit("online")).status,401);
  assert.deepEqual(modes,["wallet"]);
  session={access_token:"fixture"};
  assert.equal((await submit("online")).status,200);
  assert.deepEqual(modes,["wallet","online"]);
});

test("a receipt check can never disclose the card secret or trigger payment confirmation",async()=>{
 const id=crypto.randomUUID()
 const viewer={user:{},orgIds:["org"],supabase:{rpc:async()=>({data:{ticket:id,ref:id,amount:553}})}}
 const fixture={ref:id,amount:553,found:true,intent_id:"int_test",confirmed:true,client_secret:"test",proof:"test"}
 let calls=0
 const {POST}=load("app/api/sample-demo/[action]/route",{
   "@/lib/viewer":{getViewer:async()=>viewer}
 },{VERCEL_ENV:"production",VERCEL_OIDC_TOKEN:"fixture"},async(url,options)=>{
   calls++
   assert.match(url,/sample=basket$/)
   assert.deepEqual(JSON.parse(options.body),{ticket:id,lookupOnly:true})
   return Response.json(fixture)
 })
 const run=()=>POST(new Request("https://app.octopusb2b.com/api/sample-demo/resume",{
   method:"POST",headers:{host:"app.octopusb2b.com",origin:"https://app.octopusb2b.com"},
   body:JSON.stringify({attempt:id,qty:1,variant:id,quoteId:id,total:553})
 }))
 const result=await (await run()).json()
 assert.deepEqual(result,{found:true,confirmed:true,ref:id,amount:553,retry:false,cancelled:false})
 fixture.amount=554
 assert.equal((await run()).status,502)
 viewer.orgIds=[]
 assert.equal((await run()).status,403)
 assert.equal(calls,2)
})

test("a bare Airwallex return URL is never a working checkout",async()=>{
 const {startSampleOnlineCheckout}=load("lib/sample-pay.server",{
   "@/lib/hosts":{appUrl:()=>"https://example.invalid"},
 },{SAMPLE_HOSTED_PAYMENTS_ENABLED:"true"},async()=>Response.json({provider:"airwallex",redirectUrl:"https://example.invalid/?awx_intent=int_test"}))
 assert.equal((await startSampleOnlineCheckout("test","id","https://example.invalid")).code,"review")
})
test("unpaid sample list uses the customer-readable columns and excludes cancellations",()=>{
  const page=readFileSync("src/app/pay/page.tsx","utf8")
  const list=page.slice(page.indexOf('from("store_orders")'),page.indexOf("const refs="))
  assert.match(list,/\.in\("org_id",orgIds\)/)
  assert.match(list,/\.eq\("kind","sample"\)/)
  assert.match(list,/\.eq\("payment_state","unpaid"\)/)
  assert.match(list,/\.is\("cancelled_at",null\)/)
  assert.doesNotMatch(list,/is_test/)
})

test("Google sign-in returns to checkout with only the validated sample selection", () => {
  const {checkoutReturn, isSampleCheckout} = load("lib/sample-route", {});
  const id = "fbdd00a2-3f23-48c5-9e59-beed2eb3ee41";
  const variant = "1078e32b-acce-4f92-b619-16c6ac654b92";
  const base = "/dropshipping/" + id + "/sample";
  const path = base + "/checkout";
  assert.equal(isSampleCheckout(base), false);
  assert.equal(isSampleCheckout(path), true);
  const query = new URLSearchParams({variant, qty:"2", country:"au", postcode:"1234", total:"1", next:"//example.com", token:"fixture"});
  const result = path + "?variant=" + variant + "&qty=2&country=AU";
  assert.equal(checkoutReturn(path, query), result);
  query.set("service", "OCT-STD");
  assert.equal(checkoutReturn(path.replace("dropshipping","dropship-catalogue"), query),result + "&service=OCT-STD");
  query.set("qty", "0");
  assert.equal(checkoutReturn(path,query),base);
  assert.equal(checkoutReturn("//example.com",query),"/dropshipping");
});

test("sandbox rollout blocks live orders, wallet payments and payment retries before any mutation", async () => {
  const mode = load("lib/sample-mode", {});
  assert.equal(mode.sampleSandboxOnly,true);
  for (const action of ["order","pay"]) {
    const {POST} = load("app/api/dropship-sample/" + action + "/route",{
      "@/lib/viewer":{getViewer:async()=>({user:{},orgIds:["single"],supabase:{}})},
      "@/lib/hosts":{}, "@/lib/sample-pay.server":{}, "@/lib/sample-mode":mode,
    },{SAMPLE_HOSTED_PAYMENTS_ENABLED:"true"});
    for (const payMode of ["online","wallet"]) {
      const res = await POST(new Request("https://example.invalid/"+action,{method:"POST",body:JSON.stringify({payMode})}));
      assert.equal(res.status,409);
      assert.equal((await res.json()).code,"SANDBOX_ONLY");
    }
  }
});
