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
