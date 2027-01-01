import test from 'node:test';
import assert from 'node:assert/strict';
import {GET} from '../../src/app/dropship/connected-sites/starter/route.ts';
import {website} from './server.mjs';
import {reply} from '../../src/lib/site-tools.ts';
const store={name:'Demo',country:'GB',currency:'USD',checkoutEnabled:false,products:[{title:'A',available:true,priceCents:1299}]};
const call=(method,params)=>reply({jsonrpc:'2.0',id:1,method,params},store);
test('MCP discovery, read and unsupported writes',()=>{
 assert.equal(call('initialize',{}).result.capabilities.tools.constructor,Object);
 assert.equal(call('tools/list').result.tools.length,2);
 assert.deepEqual(JSON.parse(call('tools/call',{name:'get_storefront'}).result.content[0].text),store);
 assert.match(call('tools/call',{name:'build_site_brief'}).result.content[0].text,/OCTOPUS_STORE_KEY/);
 assert.equal(call('tools/call',{name:'publish'}).error.code,-32602);
 assert.equal(call('tools/call',{name:'get_storefront',arguments:{org:'x'}}).error.code,-32602);
 assert.equal(reply({jsonrpc:'2.0',method:'notifications/initialized'},store),null);
});
test('server keeps key private and replaces the entire collection',async t=>{
 const key='d'.repeat(64);
 let source=store;
 const server=website(key,async(url,options)=>{
   assert.equal(options.headers.Authorization,'Bearer '+key);
   return source?Response.json(source):new Response(null,{status:401});
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port;
 const get=()=>fetch(url+'/catalogue');
 try{
  const html=await (await fetch(url)).text();
  assert(!html.includes(key));
  assert.doesNotMatch(html,/export function website|OCTOPUS_STORE_KEY|createServer|api\/storefront/);
  assert.match(html,/price[.]textContent='US\
  assert.deepEqual((await (await get()).json()).products,[{title:'A',priceCents:1299}]);
  const now=Date.now();
  source={...store,products:[]};t.mock.method(Date,'now',()=>now+16000);
  assert.deepEqual((await (await get()).json()).products,[]);
  source=null;Date.now.mock.mockImplementation(()=>now+32000);
  assert.equal((await get()).status,503);
 }finally{server.close()}
});
test('starter download includes no merchant data or API keys',async()=>{
 const r=GET();
 assert.equal(r.headers.get('content-disposition'),'attachment; filename="octopus-store.mjs"');
 const file=await r.text();
 assert.match(file,/OCTOPUS_STORE_KEY/);
 assert.doesNotMatch(file,/readFileSync|[a-f0-9]{64}|SUPABASE|ds_site_|api\/storefront\/assistant/);
});
test('starter hides unpriced items and refuses checkout, unavailable stock and wrong currency',async()=>{
 let source;
 const server=website('a'.repeat(64),async()=>Response.json(source));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
   const url='http://127.0.0.1:'+server.address().port;
   const item=store.products[0];
   for(const patch of [{currency:'GBP'},{checkoutEnabled:true},{checkoutEnabled:null},{products:null},
     ...[0,-1,1.2,'99'].map(priceCents=>({products:[{...item,priceCents}]})),
     {products:[{...item,available:false}]}]){
     source={...store,...patch};
     const res=await fetch(url+'/catalogue');
     assert.equal(res.status,503);
   }
   for(const path of ['/checkout','/catalogue?key=x','/order','/server.mjs'])
     assert.equal((await fetch(url+path)).status,404);
   source={...store,products:[{...item,priceCents:null}]};
   assert.deepEqual((await (await fetch(url+'/catalogue')).json()).products,[]);
 }finally{server.close()}
});
/);
  assert.deepEqual((await (await get()).json()).products,[{title:'A',priceCents:1299}]);
  const now=Date.now();
  source={...store,products:[]};t.mock.method(Date,'now',()=>now+16000);
  assert.deepEqual((await (await get()).json()).products,[]);
  source=null;Date.now.mock.mockImplementation(()=>now+32000);
  assert.equal((await get()).status,503);
 }finally{server.close()}
});
test('starter download includes no merchant data or API keys',async()=>{
 const r=GET();
 assert.equal(r.headers.get('content-disposition'),'attachment; filename="octopus-store.mjs"');
 const file=await r.text();
 assert.match(file,/OCTOPUS_STORE_KEY/);
 assert.doesNotMatch(file,/readFileSync|[a-f0-9]{64}|SUPABASE|ds_site_|api\/storefront\/assistant/);
});
test('starter hides unpriced items and refuses checkout, unavailable stock and wrong currency',async()=>{
 let source;
 const server=website('a'.repeat(64),async()=>Response.json(source));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
   const url='http://127.0.0.1:'+server.address().port;
   const item=store.products[0];
   for(const patch of [{currency:'GBP'},{checkoutEnabled:true},{checkoutEnabled:null},{products:null},
     ...[0,-1,1.2,'99'].map(priceCents=>({products:[{...item,priceCents}]})),
     {products:[{...item,available:false}]}]){
     source={...store,...patch};
     const res=await fetch(url+'/catalogue');
     assert.equal(res.status,503);
   }
   for(const path of ['/checkout','/catalogue?key=x','/order','/server.mjs'])
     assert.equal((await fetch(url+path)).status,404);
   source={...store,products:[{...item,priceCents:null}]};
   assert.deepEqual((await (await fetch(url+'/catalogue')).json()).products,[]);
 }finally{server.close()}
});
