import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {renderToStaticMarkup} from 'react-dom/server';
import {NextRequest} from 'next/server.js';

const native=createRequire(import.meta.url);
const origin='https://app.staging.hostoctopus.com';
const load=(name,modules)=>{
  const source=readFileSync('src/app/'+name,'utf8');
  const js=ts.transpileModule(source,{fileName:name,compilerOptions:{
    module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true
  }}).outputText;
  const result={};
  Function('exports','require',js)(result,path=>modules[path]??native(path));
  return result;
};
const owner={user:{id:'test'},orgIds:['test-company'],status:'verified',membership:{data:{member_role:'owner'}}};
function modules(viewer,summary,enabled=true){
  const session={summary:()=>summary,begin:async()=>({url:'https://www.sandbox.airwallex.com/oauth/authorize',nonce:'test-nonce'})};
  return {
    '@/components/shell/Shell':{Shell:({children})=>children,loadShell:async()=>viewer},
    '@/lib/viewer':{getViewer:async()=>viewer},'@/components/states':{SignInState:()=>'Sign in'},
    'next/headers':{headers:async()=>new Headers({host:new URL(origin).host})},
    'next/navigation':{useRouter:()=>({})},
    '@/lib/merchant-sandbox':{configuration:()=>enabled?{origin}:null,paymentSession:async()=>session,settingsPath:'/dropship/payment-settings'}
  };
}
async function render(v,summary,enabled){
  const mocks=modules(v,summary,enabled);
  mocks['./TestCheckout']=load('dropship/payment-settings/TestCheckout.tsx',mocks);
  const page=load('dropship/payment-settings/page.tsx',mocks).default;
  return renderToStaticMarkup(await page({searchParams:Promise.resolve({result:'connected'})}));
}
test('signed out, unverified, non-owner, ambiguous account and disabled states do not offer access',async()=>{
  for(const v of [{...owner,user:null},{...owner,status:'expired'},{...owner,membership:null},{...owner,orgIds:['a','b']}]){
    assert.doesNotMatch(await render(v,{connected:true,pilot:true,history:[]},true),/Connect Airwallex|Open test checkout|Reconnect Airwallex/);
  }
  assert.match(await render(owner,null,false),/unavailable here/);
});
test('connection and test payment controls require server state',async()=>{
  const basic={connected:false,history:[],remaining:5};
  const html=await render(owner,basic,true);
  assert.match(html,/Connect Airwallex/);assert.match(html,/Live checkout is off/);
  assert.doesNotMatch(html,/Open test checkout|type="password"/);
  const connected={...basic,connected:true,account:'ending'};
  assert.doesNotMatch(await render(owner,connected,true),/Open test checkout/);
  const pilot=await render(owner,{...connected,pilot:true},true);
  assert.match(pilot,/Open test checkout/);assert.match(pilot,/DS-000056-01/);
  assert.match(pilot,/US\$25.99/);assert.match(pilot,/simulated stock/);
  const paid=await render(owner,{...connected,pilot:true,order:{id:'test-id',status:'paid'}},true);
  assert.match(paid,/Airwallex verified/);assert.match(paid,/Fulfilment is off/);
});
const post=async(action,overrides={},v=owner,enabled=true)=>{
  const route=load('api/merchant-sandbox/[action]/route.ts',modules(v,null,enabled));
  const req=new NextRequest(origin+'/api/merchant-sandbox/'+action,{method:'POST',headers:{
    host:new URL(origin).host,origin,'content-type':'application/json',...overrides},body:'{"cents":1,"account":"unsolicited"}'});
  return route.POST(req,{params:Promise.resolve({action})});
};
test('route blocks wrong origin, wrong host, signed-out users, price injection and disabled deployment',async()=>{
  assert.equal((await post('connect',{origin:'https://example.org'})).status,403);
  assert.equal((await post('connect',{host:'zayad.ygasoap.com'})).status,404);
  assert.equal((await post('connect',{}, {...owner,user:null})).status,403);
  assert.equal((await post('connect',{},owner,false)).status,404);
  assert.equal((await post('start')).status,400);
});
test('browser authorization uses a short-lived secure binding and prevents referrer leaks',async()=>{
  const response=await post('connect');
  assert.equal(response.status,303);
  assert.equal(new URL(response.headers.get('location')).origin,'https://www.sandbox.airwallex.com');
  const cookie=response.headers.get('set-cookie');
  for(const expected of ['HttpOnly','Secure','SameSite=lax','Max-Age=600'])assert(cookie.includes(expected));
  assert.equal(response.headers.get('referrer-policy'),'no-referrer');
});

// Exercise the actual Next route, encrypted session, PostgreSQL RPC and rendered
// order summary together. Only the viewer, network and clock-independent data
// are fixtures. This is not evidence of an Airwallex account connection.
test('Zayad checkout through the HTTP handlers and payment history, simulated Airwallex',async t=>{
  const {createStoreFixture}=await import('./store-db-fixture.mjs');
  const gateway=await import('../src/lib/merchant-sandbox.ts');
  const {db,org,user}=await createStoreFixture();
  t.after(()=>db.close());
  await db.exec("create function public.ds_org_read() returns uuid language sql as $$select '"+org+"'::uuid$$");
  await db.exec(readFileSync('sandbox/payment-settings.sql','utf8'));
  await db.query('insert into merchant_sandbox.pilots values ($1)',[org]);
  await db.exec('set role authenticated');
  const supabase={async rpc(name,args){
    assert.equal(name,'ds_payment_sandbox');
    const result=await db.query('select ds_payment_sandbox($1,$2) as data',[args.p_revision??null,args.p_sealed??null]);
    return result.rows[0];
  }};
  const viewer={...owner,user:{id:user},orgIds:[org],supabase};
  const cfg=gateway.configuration({VERCEL_ENV:'preview',MERCHANT_PAYMENT_SANDBOX:'true',
    NEXT_PUBLIC_SUPABASE_URL:'https://ydbxqrizjxpduqbgnwxg.supabase.co',AW_PARTNER_SANDBOX_ORIGIN:origin,
    AW_PARTNER_SANDBOX_CLIENT_ID:'test',AW_PARTNER_SANDBOX_CLIENT_SECRET:'test-only',AW_ZAYAD_TEST_ORG:org,
    AW_PARTNER_SANDBOX_KEY:'17'.repeat(32)});
  const intents=new Map();
  const transport=async(url,init)=>{
    const {origin:host,pathname}=new URL(url);
    assert.equal(host,'https://api.sandbox.airwallex.com');
    if(pathname==='/oauth/token'){
      assert.equal(init.body.get('redirect_uri'),origin+gateway.callbackPath);
      assert.equal(init.body.get('code'),'verified-test-code');
      return Response.json({account_id:'acct_mock',token_type:'bearer',scope:'payment_acceptance:read payment_acceptance:write',
        access_token:'fake-access',refresh_token:'fake-refresh',expires_in:300,refresh_token_expires_in:86400});
    }
    assert.equal(init.headers.Authorization,'Bearer fake-access');
    if(pathname==='/api/v1/pa/payment_intents/create'){
      const order=JSON.parse(init.body);
      assert.equal(order.amount,25.99);assert.equal(order.currency,'USD');
      const id='int_'+order.request_id;
      if(!intents.has(id))intents.set(id,{...order,id,status:'REQUIRES_PAYMENT_METHOD'});
      return Response.json({...intents.get(id),client_secret:'fake-card-session'});
    }
    assert.equal(init.method,'GET');
    return Response.json(intents.get(pathname.split('/').at(-1)));
  };
  const mocks=modules(viewer,null);
  mocks['@/lib/merchant-sandbox']={...gateway,configuration:()=>cfg,
    paymentSession:(...args)=>gateway.paymentSession(...args,transport)};
  const route=load('api/merchant-sandbox/[action]/route.ts',mocks);
  const invoke=(action,body={},query='',cookie='')=>{
    const method=action==='callback'?'GET':'POST';
    const request=new NextRequest(origin+'/api/merchant-sandbox/'+action+query,{method,
      headers:{origin,host:new URL(origin).host,cookie,'content-type':'application/json'},
      body:method==='POST'?JSON.stringify(body):undefined});
    return route[method](request,{params:Promise.resolve({action})});
  };
  const begin=await invoke('connect');
  const authorize=new URL(begin.headers.get('location'));
  const cookie=begin.headers.get('set-cookie').split(';')[0];
  const query='?code=verified-test-code&state='+authorize.searchParams.get('state');
  const done=await invoke('callback',{},query,cookie);
  assert.equal(done.headers.get('location'),origin+gateway.settingsPath+'?result=connected');
  assert.match((await invoke('callback',{},query,cookie)).headers.get('location'),/result=failed$/);
  const first=await (await invoke('start',{previous:''})).json();
  const intent=intents.get(first.intent_id);
  assert.equal(intent.merchant_order_id,first.id);
  assert.equal((await invoke('start',{previous:''})).status,409);
  assert.equal((await (await invoke('verify',{status:'paid'})).json()).status,'pending');
  intent.status='CANCELLED';
  assert.equal((await (await invoke('verify')).json()).status,'cancelled');
  const retry=await (await invoke('start',{previous:first.id})).json();
  intents.get(retry.intent_id).status='SUCCEEDED';
  for(let i=0;i<2;i++)assert.equal((await (await invoke('verify')).json()).status,'paid');
  assert.equal(intents.size,2);
  const summary=(await gateway.paymentSession(supabase,org,user,cfg,transport)).summary();
  assert.equal(summary.remaining,4);assert.equal(summary.history[0].status,'cancelled');
  const html=await render(viewer,summary,true);
  assert.match(html,/Airwallex verified/);assert.match(html,/Fulfilment is off/);
  assert(html.includes(first.id)&&html.includes(retry.id));
  assert.doesNotMatch(html,/fake-access|fake-refresh|fake-card-session/);
  assert.match((await invoke('unlink')).headers.get('location'),/result=removed$/);
  assert.equal((await invoke('start',{previous:retry.id})).status,409);
});
