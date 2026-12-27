import Link from 'next/link';
import {randomBytes} from 'node:crypto';
import {paymentSession,settingsPath,type Db,type Stage} from '@/lib/merchant-sandbox';

import {zayadOrigin as origin} from '@/lib/zayad-preview';
export {rehearsalEnabled} from '@/lib/zayad-preview';

// A dry run cannot accept a client-supplied order, real configuration, network
// transport, Supabase client or session. Only this request can see its state.
export async function runRehearsal(supply:number){
  if(!Number.isInteger(supply)||supply<1||supply>5)throw Error('No eligible units');
  const merchant='drill', actor='operator';
  const config={origin,pilot:merchant,client:'drill',secret:'unused',key:randomBytes(32)};
  let revision=0,sealed:string|null=null,reference='';
  const memory={async rpc(name:string,args:{p_revision?:number;p_sealed?:string}){
    if(name==='ds_zayad_sandbox_units')return {data:supply,error:null};
    if(name!=='ds_payment_sandbox')throw Error('Unexpected rehearsal operation');
    if(args.p_sealed){
      if(args.p_revision!==revision)throw Error('Stale rehearsal');
      sealed=args.p_sealed;revision++;
    }
    return {data:{merchant,revision,sealed},error:null};
  }} as Db;
  const simulate:typeof fetch=async(url,init)=>{
    const path=new URL(String(url)).pathname;
    if(path==='/oauth/token')return Response.json({account_id:'acct_drill',access_token:'unused',
      refresh_token:'unused',expires_in:300,refresh_token_expires_in:300,token_type:'bearer',
      scope:'payment_acceptance:read payment_acceptance:write'});
    const create=path==='/api/v1/pa/payment_intents/create';
    if(create)reference=JSON.parse(String(init?.body)).merchant_order_id;
    else if(path!=='/api/v1/pa/payment_intents/int_drill')throw Error('Unexpected rehearsal step');
    return Response.json({id:'int_drill',merchant_order_id:reference,currency:'USD',amount:25.99,
      client_secret:'unused',status:create?'REQUIRES_PAYMENT_METHOD':'SUCCEEDED'});
  };
  const session=()=>paymentSession(memory,merchant,actor,config,simulate);
  const {nonce}=await (await session()).begin();
  await (await session()).finish(new URLSearchParams({state:nonce,code:'drill'}),nonce);
  const {id}=await (await session()).start('');
  const held=await (await session()).dashboard();
  if(held.available!==supply-1||held.reserved!==1||await (await session()).verify()!=='paid')throw Error('Reservation failed');
  const path:Stage[]=['awaiting_approval','queued','picked','packed','dispatched','delivered'];
  for(let i=1;i<path.length;i++)await (await session()).advance(id,path[i-1],path[i]);
  const result=await (await session()).dashboard();
  if(result.reserved!==0||result.available!==supply-1||result.orders[0]?.stage!=='delivered'||
    !result.orders[0].tracking||result.orders[0].steps.length!==path.length)throw Error('Incomplete drill');
  const order=result.orders[0];
  if(order.cents!==2599||order.status!=='paid'||order.steps.some((e,i)=>e.stage!==path[i]))throw Error('Order mismatch');
  return {tracking:order.tracking,id:order.id,available:result.available,reserved:held.reserved};
}

export async function Rehearsal({db,run}:{db:Db;run:boolean}){
  const {data,error}=await db.rpc('ds_zayad_sandbox_units',{});
  if(error||typeof data!=='number'||!Number.isInteger(data)||data<0||data>5)return null;
  const result=run&&data>0?await runRehearsal(data).catch(()=>null):null;
  return <section className="space-y-3 rounded-2xl border border-line bg-white p-5 sm:p-7">
    <h2 className="text-xl font-bold">Zayad · Order rehearsal</h2>
    <Link prefetch={false} href="/dropship/sandbox-orders" className="inline-block text-sm font-semibold text-blue-900 underline">Open saved sandbox orders →</Link>
    <p className="text-sm">Selected dispenser · {data} eligible staging units{data===0?' · Checkout blocked':''}</p>
    <p className="text-sm text-slate-600">One dish soap dispenser · US$25.99 including UK delivery. Payment, stock movements and delivery are simulated. The rehearsal saves no orders and leaves staging stock unchanged.</p>
    {result?<div className="space-y-3 rounded-xl bg-slate-50 p-4 text-sm">
      <strong>Simulation complete · DS-000056-01</strong>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Reserved {result.reserved} of {data} test units</li><li>Verified the simulated payment</li>
        <li>Simulated merchant approval</li><li>Picked and packed</li>
        <li>Dispatched with test tracking</li><li>Delivered · {result.available} available in simulation · no units reserved</li>
      </ol>
      <p className="break-all font-mono text-xs">{result.tracking}</p></div>:
      run&&data>0&&<p role="alert">Rehearsal incomplete. No changes were saved.</p>}
    {data>0&&<Link prefetch={false} href={run?settingsPath:settingsPath+'?drill=1'}
      className="inline-block rounded-lg bg-blue-900 px-4 py-3 text-sm font-semibold text-white">
      {run?'Close rehearsal':'Run order rehearsal'}</Link>}
  </section>;
}
