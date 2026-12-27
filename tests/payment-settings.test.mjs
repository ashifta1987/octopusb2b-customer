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
  const session={summary:()=>summary,dashboard:async()=>summary.queue??{
    orders:[summary.order,...summary.history].filter(Boolean).map(o=>({...o,steps:[]})),
    available:summary.remaining,reserved:0,held:false,blocked:false},begin:async()=>({url:'https://www.sandbox.airwallex.com/oauth/authorize',nonce:'test-nonce'})};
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
  mocks['@/lib/zayad-preview']=load('../lib/zayad-preview.ts',{});
  mocks['./Rehearsal']=load('dropship/payment-settings/Rehearsal.tsx',mocks);
  mocks['./OrderQueue']=load('dropship/payment-settings/OrderQueue.tsx',mocks);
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
  assert.match(paid,/Airwallex verified/);assert.match(paid,/Live fulfilment is off/);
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
  const {createStoreFixture,setupZayadPilot}=await import('./store-db-fixture.mjs');
  const gateway=await import('../src/lib/merchant-sandbox.ts');
  const fixture=await createStoreFixture();
  const {db,org,user}=fixture;
  t.after(()=>db.close());
  await setupZayadPilot(fixture);
  await db.exec('set role authenticated');
  const supabase={async rpc(name,args){
    if(name==='ds_zayad_sandbox_units') return {data:(await db.query('select ds_zayad_sandbox_units() as units')).rows[0].units,error:null};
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
  const read=async()=>{
    const s=await gateway.paymentSession(supabase,org,user,cfg,transport);
    return {...s.summary(),queue:await s.dashboard()};
  };
  const summary=await read();
  assert.equal(summary.remaining,4);assert.equal(summary.history[0].status,'cancelled');
  const html=await render(viewer,summary,true);
  assert.match(html,/Airwallex verified/);assert.match(html,/Live fulfilment is off/);
  assert(html.includes(first.id)&&html.includes(retry.id));
  assert.doesNotMatch(html,/fake-access|fake-refresh|fake-card-session/);
  assert.match(html,/Approve test fulfilment/);
  assert.doesNotMatch(html,/Remove local connection/);
  assert.equal(summary.queue.reserved,1);
  assert.equal(summary.queue.orders[0].steps.length,1);
  assert.match((await invoke('unlink')).headers.get('location'),/result=failed$/);
  let expected='awaiting_approval';
  const advance=(target,extra={})=>invoke('fulfil',{expected,target,id:retry.id,...extra});
  assert.equal((await advance('dispatched')).status,409);
  assert.equal((await advance('queued',{id:first.id})).status,409);
  for(const key of ['tracking','status','merchant','amount','sku','address'])
    assert.equal((await advance('queued',{[key]:'forged'})).status,400);
  for(const [target,button] of [['queued','Simulate picking'],['picked','Simulate packing'],
      ['packed','Simulate dispatch'],['dispatched','Simulate delivery'],['delivered','Delivered']]){
    assert.deepEqual(await (await advance(target)).json(),{stage:target});
    assert.equal((await advance(target)).status,200);
    expected=target;
    const state=await read();
    const view=await render(viewer,state,true);
    assert(view.includes(button));
    assert(!view.includes('fake-access')&&!view.includes('fake-refresh')&&!view.includes('acct_mock'));
    if(target==='dispatched'){
      assert.equal((await advance('cancelled')).status,409);
      assert(view.includes('TEST-GB-'+retry.id.toUpperCase()));
    }
  }
  const finished=await read();
  assert.equal(finished.queue.reserved,0);
  assert.equal(finished.queue.available,4);
  assert.equal(finished.queue.orders[0].steps.length,6);
  assert.equal(finished.queue.orders[0].stage,'delivered');
  const finalPage=await render(viewer,finished,true);
  assert.match(finalPage,/Remove local connection/);
  assert.doesNotMatch(finalPage,/Simulate delivery|Cancel fulfilment/);
  assert.equal(intents.size,2);
  assert.match((await invoke('unlink')).headers.get('location'),/result=removed$/);
  assert.equal((await invoke('start',{previous:retry.id})).status,409);
});

test('private pre-approval drill is restricted to the sandbox branch, discards state and makes no network calls',async t=>{
  const gateway=await import('../src/lib/merchant-sandbox.ts');
  const {rehearsalEnabled,Rehearsal}=load('dropship/payment-settings/Rehearsal.tsx',{'@/lib/merchant-sandbox':gateway,'@/lib/zayad-preview':load('../lib/zayad-preview.ts',{})});
  const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'sandbox-zayad-payments-6c',
    NEXT_PUBLIC_SUPABASE_URL:'https://ydbxqrizjxpduqbgnwxg.supabase.co'};
  const host='octopusb2b-customer-git-sandbox-zayad-payments-6c-sanford1.vercel.app';
  assert(rehearsalEnabled(env,host));
  for(const patch of [{VERCEL_ENV:'production'},{VERCEL_GIT_COMMIT_REF:'main'},{NEXT_PUBLIC_SUPABASE_URL:'other'}])
    assert(!rehearsalEnabled({...env,...patch},host));
  assert(!rehearsalEnabled(env,'zayad.ygasoap.com'));
  const network=t.mock.method(globalThis,'fetch',async()=>{throw Error('No external calls');});
  const rpc=t.mock.fn(async(name,args)=>{
    assert.equal(name,'ds_zayad_sandbox_units');assert.deepEqual(args,{});
    return {data:5,error:null};
  });
  const renderDrill=async()=>renderToStaticMarkup(await Rehearsal({db:{rpc},run:true}));
  const first=await renderDrill(),second=await renderDrill();
  assert.match(first,/5 eligible staging units/);
  assert.match(first,/Reserved 1 of 5 test units/);
  assert.match(first,/4 available in simulation/);
  const empty=renderToStaticMarkup(await Rehearsal({db:{rpc:async()=>({data:0})},run:true}));
  assert.match(empty,/Checkout blocked/);assert.doesNotMatch(empty,/Run order rehearsal|Simulation complete|TEST-GB/);
  assert.match(first,/Simulation complete/);assert.match(first,/TEST-GB-/);
  assert.doesNotMatch(first,/unused|acct_drill|access_token|client_secret/);
  assert.notEqual(first,second);
  assert.equal(network.mock.callCount(),0);
  assert.equal(rpc.mock.callCount(),2);
  for(const data of [null,-1,6,'5'])assert.equal(await Rehearsal({db:{rpc:async()=>({data})},run:true}),null);
});

test('sandbox sign-in requires staging, the dedicated preview, exact origin and the enrolled demo login',async()=>{
  const guard=load('../lib/zayad-preview.ts',{});
  const site=guard.zayadOrigin;
  const email='octopus-mcp-b@example.com';
  let signedIn=false,attempts=0,enabled=true;
  const auth={
    getUser:async()=>({data:{user:signedIn?{email}:null}}),
    signInWithPassword:async input=>{
      attempts++;
      assert.equal(input.email,email);
      signedIn=input.password==='test-fixture';
      return signedIn?{data:{session:{},user:{email}}}:{error:'invalid'};
    },
    signOut:async({scope})=>{assert.equal(scope,'local');signedIn=false;return {};}
  };
  const handler=load('api/merchant-sandbox/demo-session/route.ts',{
    '@/lib/supabase/server':{createClient:async()=>({auth})},
    '@/lib/zayad-preview':{...guard,rehearsalEnabled:(_,host)=>enabled&&guard.rehearsalEnabled({
      VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'sandbox-zayad-payments-6c',
      NEXT_PUBLIC_SUPABASE_URL:'https://ydbxqrizjxpduqbgnwxg.supabase.co'},host)}
  });
  const fields={email,password:'test-fixture'};
  const post=(body=fields,headers={},suffix='')=>handler.POST(new NextRequest(site+'/api/merchant-sandbox/demo-session'+suffix,{
    method:'POST',headers:{host:new URL(site).host,origin:site,...headers},body:new URLSearchParams(body)}));
  enabled=false;assert.equal((await post()).status,404);enabled=true;
  assert.equal((await post(fields,{origin:'https://zayad.ygasoap.com'})).status,403);
  assert.equal((await post(fields,{host:'app.octopusb2b.com'})).status,404);
  assert.equal((await post(fields,{},'?next=/admin')).status,403);
  const json={accept:'application/json'};
  assert.equal((await post({...fields,email:'other@example.com'},json)).status,401);
  assert.equal((await post({...fields,merchant:'other'},json)).status,401);
  assert.equal(attempts,0);
  const invalid=await post({...fields,password:'bad'});
  assert.match(invalid.headers.get('location'),/error=demo$/);
  const success=await post();
  assert.equal(success.status,303);
  assert.equal(success.headers.get('location'),site+guard.zayadPath);
  assert.match(success.headers.get('cache-control'),/no-store/);
  assert.equal((await post()).status,409);
  assert.equal((await post({logout:'local'},json)).status,200);
  assert.equal(signedIn,false);
  assert.deepEqual(await (await post(fields,json)).json(),{ok:true});
});

test('saved orders require the exact preview and show tracking without dispatch controls',async()=>{
  const row={ref:'ZYT-123',created_at:new Date().toISOString(),sku:'DS-000056-01',stage:'delivered',
    cents:2599,tracking:'TEST-GB-ZYT-123',events:[]};
  const mocks=modules(owner,null);
  let calls=0,allowed=false;
  mocks['next/cache']={revalidatePath:()=>{}};
  mocks['@/lib/zayad-preview']={rehearsalEnabled:()=>allowed};
  mocks['next/navigation']={notFound:()=>{throw Error('not found')}};
  mocks['@/lib/viewer']={getViewer:async()=>({...owner,supabase:{rpc:async(name,args)=>{
    assert.equal(name,'ds_zayad_orders');assert.deepEqual(args,{});calls++;
    return {data:{available:0,reserved:0,orders:[row]}};
  }}})};
  const view=load('dropship/sandbox-orders/page.tsx',mocks).default;
  const renderPage=async()=>renderToStaticMarkup(await view({searchParams:Promise.resolve({})}));
  await assert.rejects(renderPage(),/not found/);
  assert.equal(calls,0);
  allowed=true;
  const html=await renderPage();
  assert.match(html,/TEST-GB-ZYT-123/);
  assert.match(html,/disabled=""/);
  assert.doesNotMatch(html,/Cancel order|Approve for fulfilment/);
  row.stage='awaiting_approval';row.tracking=null;
  const open=await renderPage();
  assert.match(open,/Cancel order/);assert.match(open,/Approve for fulfilment/);
  assert.equal(calls,2);
});
