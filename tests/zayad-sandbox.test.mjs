import {test, before, after, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sandbox} from './zayad-sandbox.mjs';
import {sku} from '../src/lib/store-mcp.ts';

const basket={item:sku,country:'GB',qty:1};
const event=(row,status)=>({mode:'sandbox',id:randomUUID(),orderId:row.id,status,cents:row.cents,currency:'USD'});
let lab;
before(async()=>{lab=await sandbox()});
after(async()=>{await lab.db.close()});
beforeEach(async()=>{
  await lab.db.exec(`
    truncate simulation_orders, simulation_receipts;
    update simulated_inventory set units=5;
    update simulation_publication set delivery=300,price=2599,published=true;
    update organizations set kyc_status='verified';
    update dropship_products set sourced_from_rfq_id=null;
    update dropship_import_list set org_id=(select id from organizations);
    update company_services set status='on';
  `);
});

test('UK retail includes delivery once, no reservation at quote time',async()=>{
  assert.deepEqual(await lab.quote({...basket,qty:2}),{qty:2,unit:2599,cents:5198,currency:'USD',deliveryIncluded:true});
  assert.equal(await lab.stock(),5);
});

test('wrong country, SKU, quantity, caller-supplied price or merchant cannot create an order',async()=>{
  for(const patch of [{item:'DS-000014-01'},{country:'US'},{qty:0},{qty:-1},{qty:0.5},{qty:'1'},
    {qty:6},{cents:1},{merchant:'other'},{feeBp:0}]){
    await assert.rejects(lab.checkout({...basket,...patch},randomUUID(),2599),/invalid basket|unavailable/);
  }
  await assert.rejects(lab.checkout(basket,randomUUID(),1),/review price/);
  assert.equal(await lab.stock(),5);
  assert.equal((await lab.db.query('select * from simulation_orders')).rows.length,0);
});

for(const [reason,sql] of [
  ['removed from My Products','update dropship_import_list set org_id=gen_random_uuid()'],
  ['sourcing item','update dropship_products set sourced_from_rfq_id=gen_random_uuid()'],
  ['KYC revoked',"update organizations set kyc_status='pending'"],
  ['dropshipping paused',"update company_services set status='paused'"],
  ['unpublished','update simulation_publication set published=false'],
  ['price changed','update simulation_publication set price=2699'],
  ['delivery missing','update simulation_publication set delivery=null'],
  ['margin too low','update simulation_publication set delivery=1900'],
  ['stock depleted','update simulated_inventory set units=0']
]) test('checkout rechecks after quote: '+reason,async()=>{
  const quote=await lab.quote(basket);
  await lab.db.exec(sql);
  const stock=await lab.stock();
  await assert.rejects(lab.checkout(basket,randomUUID(),quote.cents),/unavailable|review price|pricing blocked/);
  assert.equal(await lab.stock(),stock);
  assert.equal((await lab.db.query('select * from simulation_orders')).rows.length,0);
});

test('duplicate checkout and paid event consume only one reservation',async()=>{
  const key=randomUUID();
  const row=await lab.checkout(basket,key,2599);
  assert.equal(row.status,'pending');
  assert.deepEqual(await lab.checkout(basket,key,2599),row);
  await assert.rejects(lab.checkout({...basket,qty:2},key,5198),/conflicting retry/);
  const paid=event(row,'paid');
  assert.equal((await lab.simulate(paid)).status,'paid');
  assert.equal((await lab.simulate(paid)).status,'paid');
  await assert.rejects(lab.simulate(event(row,'declined')),/conflicting event/);
  assert.equal(await lab.stock(),4);
  assert.equal((await lab.db.query('select * from simulation_receipts')).rows.length,1);
});

for (const status of ['cancelled','declined','expired']) test(status+' returns reserved units exactly once',async()=>{
  const row=await lab.checkout({...basket,qty:5},randomUUID(),12995);
  assert.equal(await lab.stock(),0);
  const outcome=event(row,status);
  await lab.simulate(outcome);
  await lab.simulate(outcome);
  await assert.rejects(lab.simulate(event(row,'paid')),/conflicting event/);
  assert.equal(await lab.stock(),5);
});

test('mismatched or production events cannot mark the order paid',async()=>{
  const row=await lab.checkout(basket,randomUUID(),2599);
  const paid=event(row,'paid');
  for(const patch of [{mode:'production'},{currency:'GBP'},{orderId:randomUUID()},{cents:1},{status:'invalid'}])
    await assert.rejects(lab.simulate({...paid,...patch}),/unmatched event|invalid simulation/);
  assert.equal((await lab.db.query('select status from simulation_orders')).rows[0].status,'pending');
  assert.equal(await lab.stock(),4);
});

test('a receipt cannot settle a second order',async()=>{
  const a=await lab.checkout(basket,randomUUID(),2599);
  const b=await lab.checkout(basket,randomUUID(),2599);
  const paid=event(a,'paid');
  await lab.simulate(paid);
  await assert.rejects(lab.simulate({...paid,orderId:b.id}),/conflicting event/);
});

test('two requests for the last unit cannot oversell in the local database',async()=>{
  await lab.db.exec('update simulated_inventory set units=1');
  const outcomes=await Promise.allSettled([1,2].map(()=>lab.checkout(basket,randomUUID(),2599)));
  assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);
  assert.match(outcomes.find(o=>o.status==='rejected').reason.message,/unavailable|short stock/);
  assert.equal(await lab.stock(),0);
});
