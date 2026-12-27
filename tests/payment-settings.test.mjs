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
