import test,{before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes,randomUUID} from 'node:crypto';
import {createStoreFixture,setupZayadPilot} from './store-db-fixture.mjs';
import {configuration,paymentSession,open,seal,callbackPath} from '../src/lib/merchant-sandbox.ts';
import {NAV,sectionFor} from '../src/components/shell/nav.ts';

let db,org,user,config,env,requests,scopes,responsePatch,account;
const sql=async(q,args=[])=> (await db.query(q,args)).rows[0]?.r;
const rpc={rpc: async(name,args)=> {
  if(name==='ds_zayad_sandbox_units') return {data:(await db.query('select ds_zayad_sandbox_units() as units')).rows[0].units,error:null};
  assert.equal(name,'ds_payment_sandbox');
  const data=await sql('select public.ds_payment_sandbox($1,$2) as r',[args.p_revision??null,args.p_sealed??null]);
  return {data,error:null};
}};
const provider=async(url,init)=>{
  assert.equal(new URL(url).origin,'https://api.sandbox.airwallex.com');
  assert.equal(init.redirect,'error');
  requests.push({url,init});
  if (url.endsWith('/oauth/token')) return Response.json({access_token:'test-access',refresh_token:'test-refresh',
    expires_in:300,refresh_token_expires_in:86400,account_id:account,scope:scopes,token_type:'bearer',...responsePatch});
  assert.equal(init.headers.Authorization,'Bearer test-access');
  const request=JSON.parse(requests.findLast(r=>r.url.endsWith('/create')).init.body);
  return Response.json({merchant_order_id:request.merchant_order_id,amount:request.amount,currency:request.currency,
    id:'int_'+request.merchant_order_id,client_secret:'test-ui',status:init.method==='GET'?'SUCCEEDED':'REQUIRES_PAYMENT_METHOD',...responsePatch});
};
const session=(actor=user,c=config)=>paymentSession(rpc,org,actor,c,provider);
const connect=async()=>{
  const {nonce,url}=await (await session()).begin();
  const auth=new URL(url);
  assert.equal(auth.origin,'https://www.sandbox.airwallex.com');
  assert.equal(auth.searchParams.get('redirect_uri'),config.origin+callbackPath);
  assert.equal(auth.searchParams.get('scope'),'payment_acceptance:read payment_acceptance:write');
  assert.equal(auth.searchParams.has('client_secret'),false);
  await (await session()).finish(new URLSearchParams({state:nonce,code:'synthetic'}),nonce);
};
before(async()=>{
  const fixture=await createStoreFixture();
  ({db,org,user}=fixture);
  await setupZayadPilot(fixture);
  env={VERCEL_ENV:'preview',NEXT_PUBLIC_SUPABASE_URL:'https://ydbxqrizjxpduqbgnwxg.supabase.co',
    AW_PARTNER_SANDBOX_CLIENT_ID:'test-client',AW_PARTNER_SANDBOX_CLIENT_SECRET:'test-secret',
    AW_PARTNER_SANDBOX_KEY:randomBytes(32).toString('hex'),AW_ZAYAD_TEST_ORG:org,
    AW_PARTNER_SANDBOX_ORIGIN:'https://app.staging.hostoctopus.com',MERCHANT_PAYMENT_SANDBOX:'true'};
  config=configuration(env);
});
after(async()=>db.close());
beforeEach(async()=>{
  requests=[];scopes='payment_acceptance:write payment_acceptance:read';responsePatch={};account='acct_fake';
  await db.exec('reset role;truncate merchant_sandbox.connections;set role authenticated');
});

test('merchant settings are under Dropshipping Management and separate from finance',()=>{
  assert(NAV.find(n=>n.group==='Dropshipping Management').items.some(i=>i.href==='/dropship/payment-settings'));
  assert.equal(sectionFor('/dropship/payment-settings').label,'Payment Settings');
  assert.equal(sectionFor('/pay').label,'Payments');
});
test('no production or unconfigured provider can start',()=>{
  assert(config);
  for(const patch of [{VERCEL_ENV:'production'},{MERCHANT_PAYMENT_SANDBOX:'false'},{AW_PARTNER_SANDBOX_KEY:'short'},
    {AW_PARTNER_SANDBOX_CLIENT_SECRET:''},{NEXT_PUBLIC_SUPABASE_URL:'https://qrawnqpxvtjmgncxmffu.supabase.co'},
    {AW_PARTNER_SANDBOX_ORIGIN:'https://app.octopusb2b.com'}])assert.equal(configuration({...env,...patch}),null);
});
test('unauthenticated and direct access denied',async()=>{
  await assert.rejects(db.query('select * from merchant_sandbox.connections'),/permission denied/);
  await db.exec('set role anon');
  await assert.rejects(session(),/permission denied/);
});
for(const [name,change] of [['pilot removed','delete from merchant_sandbox.pilots'],['owner',"update org_members set member_role='viewer'"],
  ['kyc',"update organizations set kyc_status='pending'"],['session','delete from auth.sessions'],
  ['service',"update company_services set status='off'"],['MFA',"insert into auth.mfa_factors select id,'verified' from auth.users"],
  ['supplier',"insert into suppliers select id from auth.users"]])
  test('rechecks '+name+' on write',async()=>{
    const s=await session();
    await db.exec('reset role;begin;'+change+';set role authenticated');
    try{await assert.rejects(s.begin(),/access/);}finally{await db.exec('rollback');}
  });
test('OAuth is single use and bound to browser, actor and current merchant',async()=>{
  const {nonce}=await (await session()).begin();
  const params=new URLSearchParams({state:nonce,code:'test'});
  await assert.rejects((await session()).finish(params,'wrong'),/callback/);
  await assert.rejects((await session(randomUUID())).finish(params,nonce),/callback/);
  await assert.rejects(paymentSession(rpc,randomUUID(),user,config,provider),/access/);
  await assert.rejects((await session()).finish(new URLSearchParams(params+'&state=extra'),nonce),/callback/);
  const parallel=await session();
  await (await session()).finish(params,nonce);
  await assert.rejects(parallel.finish(params,nonce),/access/);
  await assert.rejects((await session()).finish(params,nonce),/callback/);
  assert.equal(requests.length,1);
  assert.equal((await session()).summary().connected,true);
  const value=await sql('select ds_payment_sandbox() as r');
  assert(!JSON.stringify(value).includes('test-refresh'));
  assert(!JSON.stringify((await session()).summary()).includes('test-access'));
  await (await session()).unlink();
  assert.equal((await session()).summary().connected,false);
});
test('envelope cannot be reused across companies or revisions',()=>{
  const sealed=seal(config.key,'a:1',{spent:1});
  for(const context of ['a:2','b:1'])assert.throws(()=>open(config.key,context,sealed));
});
test('insufficient consent fails closed',async()=>{
  scopes='payment_acceptance:read';
  await assert.rejects(connect(),/permissions/);
  assert.equal((await session()).summary().connected,false);
});
test('only the configured test company can start a checkout',async()=>{
  await connect();
  await assert.rejects((await session(user,{...config,pilot:''})).start(''),/disabled/);
  assert.equal(requests.length,1);
});
test('Zayad test order is reserved once, verified server-side and cannot be paid twice',async()=>{
  await connect();
  const other=await session();
  const order=await (await session()).start('');
  await assert.rejects(other.start(''),/access/);
  assert.equal(requests.length,2);
  const body=JSON.parse(requests[1].init.body);
  assert.equal(body.amount,25.99);assert.equal(body.currency,'USD');assert.equal(body.merchant_order_id,order.id);
  assert.equal((await session()).summary().order.status,'pending');
  await assert.rejects((await session()).unlink(),/pending/);
  assert.equal(await (await session()).verify(),'paid');
  assert.equal(await (await session()).verify(),'paid');
  assert.equal(requests.length,3);
  assert.equal((await session()).summary().remaining,4);
  await assert.rejects((await session()).start(''),/disabled/);
});
test('mismatched payment evidence cannot confirm an order',async()=>{
  await connect();await (await session()).start('');
  for(const patch of [{id:'int_different'},{merchant_order_id:'different'},{currency:'GBP'},{amount:0.01},{account_id:'acct_wrong'}]){
    responsePatch=patch;await assert.rejects((await session()).verify(),/mismatch/);
  }
  responsePatch={status:'REQUIRES_PAYMENT_METHOD'};
  assert.equal(await (await session()).verify(),'pending');
  responsePatch={status:'CANCELLED'};
  assert.equal(await (await session()).verify(),'cancelled');
  assert.equal((await session()).summary().remaining,5);
});
test('refresh uses the same sandbox account and renewed consent',async()=>{
  responsePatch={expires_in:10};await connect();responsePatch={};
  await (await session()).start('');
  assert.equal(requests[1].init.body.get('grant_type'),'refresh_token');
});
test('late success is held for review, never released',async t=>{
  await connect();await (await session()).start('');
  const later=Date.now()+20*60*1000;
  t.mock.method(Date,'now',()=>later);
  assert.equal(await (await session()).verify(),'review');
  await assert.rejects((await session()).unlink(),/pending/);
});
test('confirmed test order history survives another checkout',async()=>{
  await connect();const first=await (await session()).start('');
  await (await session()).verify();
  const second=await (await session()).start(first.id);
  const summary=(await session()).summary();
  assert.equal(summary.order.id,second.id);
  assert.deepEqual(summary.history,[{id:first.id,status:'paid',cents:2599}]);
  assert.equal(summary.remaining,3);
});

const dashboard=async()=> (await session()).dashboard();
const advance=async(id,from,to)=> (await session()).advance(id,from,to);
const pay=async(previous='')=>{
  const {id}=await (await session()).start(previous);
  assert.equal(await (await session()).verify(),'paid');
  return id;
};
async function temporarily(change,check){
  await db.exec('reset role;begin;'+change+';set role authenticated');
  try{await check();}finally{await db.exec('rollback');}
}
for(const [name,change] of [
  ['zero sellable units','update simulated_inventory set units=0'],
  ['removed from My Products','delete from dropship_import_list'],
  ['wrong merchant','update dropship_import_list set org_id=gen_random_uuid()'],
  ['wrong variant','update dropship_import_list set variant_id=gen_random_uuid()'],
  ['sourcing request','update dropship_products set sourced_from_rfq_id=gen_random_uuid()'],
  ['unapproved sourcing stock',"update dropship_products set source_type='sourcing'"],
  ['inactive product',"update dropship_products set status='inactive'"],
  ['different SKU',"update dropship_variants set model_no='DS-000014-01'"],
  ['non-test listing','update dropship_products set is_test=false'],
  ['private pool of another company','update dropship_variants set private_owner_id=gen_random_uuid()'],
  ['excluded variant',`insert into dropship_listings select gen_random_uuid(),org_id,product_id from dropship_import_list;
    insert into dropship_listing_variants select l.id,l.org_id,i.variant_id,false from dropship_listings l cross join dropship_import_list i`]
])test(name+' blocks reservation before a payment intent',async()=>{
  await connect();
  await temporarily(change,async()=>{
    const d=await dashboard();
    assert.equal(d.available,0);
    await assert.rejects((await session()).start(''),/stock/);
    assert.equal(requests.length,1);
    assert.equal((await dashboard()).orders.length,0);
  });
});

test('stock lost during payment holds the paid order and releases only a simulated reservation on cancellation',async()=>{
  await connect();
  const {id}=await (await session()).start('');
  await assert.rejects(advance(id,'awaiting_approval','queued'),/order/);
  await temporarily('update simulated_inventory set units=0',async()=>{
    assert.equal(await (await session()).verify(),'paid');
    assert.equal((await dashboard()).held,true);
    await assert.rejects(advance(id,'awaiting_approval','queued'),/stock/);
    assert.equal(await advance(id,'awaiting_approval','cancelled'),'cancelled');
    assert.equal(await advance(id,'awaiting_approval','cancelled'),'cancelled');
    const view=await dashboard();
    assert.equal(view.reserved,0);assert.equal(view.available,0);
    assert.equal(view.orders[0].status,'paid');
    assert.equal(view.orders[0].steps.length,2);
    assert.equal(requests.length,3);
  });
});

test('two operators cannot dispatch twice or act after permission loss',async()=>{
  await connect();
  const id=await pay();
  await assert.rejects((await session(randomUUID())).advance(id,'awaiting_approval','queued'),/order/);
  await assert.rejects((await session(user,{...config,pilot:'other'})).dashboard(),/disabled/);
  await advance(id,'awaiting_approval','queued');
  await advance(id,'queued','picked');
  await advance(id,'picked','packed');
  const first=await session(),other=await session();
  await temporarily('delete from merchant_sandbox.pilots',async()=>{
    await assert.rejects(advance(id,'packed','dispatched'),/access/);
  });
  await temporarily('delete from dropship_import_list',async()=>{
    await assert.rejects(advance(id,'packed','dispatched'),/stock/);
  });
  assert.equal(await first.advance(id,'packed','dispatched'),'dispatched');
  await assert.rejects(other.advance(id,'packed','dispatched'),/access/);
  await assert.rejects(advance(id,'dispatched','cancelled'),/stage/);
  const view=await dashboard();
  assert.equal(view.orders[0].tracking,'TEST-GB-'+id.toUpperCase());
  assert.equal(view.orders[0].steps.length,5);
  assert.equal(requests.length,3);
});

test('an open order survives history rotation and cannot be reassigned to a different payment account',async()=>{
  await connect();
  const id=await pay();
  account='acct_other';
  await assert.rejects(connect(),/pending/);
  account='acct_fake';
  let previous=id;
  for(let i=0;i<22;i++){
    responsePatch={};
    const started=await (await session()).start(previous);
    responsePatch={status:'CANCELLED'};
    assert.equal(await (await session()).verify(),'cancelled');
    previous=started.id;
  }
  const snapshot=await dashboard();
  assert.equal(snapshot.orders.length,21);
  assert.equal(snapshot.reserved,1);
  assert.equal(await advance(id,'awaiting_approval','queued'),'queued');
  assert.equal(await advance(id,'queued','cancelled'),'cancelled');
  assert.equal((await dashboard()).available,5);
  await assert.rejects(advance(id,'cancelled','picked'),/stale/);
});

test('limited test stock is consumed once across multiple orders, without warehouse writes',async()=>{
  await connect();
  await temporarily('update simulated_inventory set units=2',async()=>{
    const a=await pay(),b=await pay(a);
    await assert.rejects((await session()).start(b),/stock/);
    assert.equal((await dashboard()).reserved,2);
    await advance(a,'awaiting_approval','cancelled');
    const c=await pay(b);
    assert.equal((await dashboard()).available,0);
    assert.equal((await dashboard()).orders[0].id,c);
    await db.exec('reset role');
    assert.equal(await sql('select units as r from simulated_inventory'),2);
  });
});
