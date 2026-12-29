import test from 'node:test';
import assert from 'node:assert/strict';
import {website} from './server.mjs';
import {reply} from '../../src/lib/site-tools.ts';
const store={name:'Demo',country:'GB',checkoutEnabled:false,products:[{title:'A',priceCents:null}]};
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
  assert(!(await (await fetch(url)).text()).includes(key));
  assert.deepEqual((await (await get()).json()).products,store.products);
  const now=Date.now();
  source={...store,products:[]};t.mock.method(Date,'now',()=>now+16000);
  assert.deepEqual((await (await get()).json()).products,[]);
  source=null;Date.now.mock.mockImplementation(()=>now+32000);
  assert.equal((await get()).status,503);
 }finally{server.close()}
});