import Link from 'next/link';
import {randomBytes} from 'node:crypto';
import {paymentSession,settingsPath,type Db,type Stage} from '@/lib/merchant-sandbox';

const origin='https://octopusb2b-customer-git-sandbox-zayad-payments-6c-sanford1.vercel.app';
export function rehearsalEnabled(env:NodeJS.ProcessEnv,host:string|null){
  return env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF==='sandbox-zayad-payments-6c'&&
    env.NEXT_PUBLIC_SUPABASE_URL==='https://ydbxqrizjxpduqbgnwxg.supabase.co'&&host===new URL(origin).host;
}

// A dry run cannot accept a client-supplied order, real configuration, network
// transport, Supabase client or session. Only this request can see its state.
export async function runRehearsal(){
  const merchant='drill', actor='operator';
  const config={origin,pilot:merchant,client:'drill',secret:'unused',key:randomBytes(32)};
  let revision=0,sealed:string|null=null,reference='';
  const memory={async rpc(name:string,args:{p_revision?:number;p_sealed?:string}){
    if(name==='ds_zayad_sandbox_units')return {data:1,error:null};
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
  if(held.available!==0||held.reserved!==1||await (await session()).verify()!=='paid')throw Error('Reservation failed');
  const path:Stage[]=['awaiting_approval','queued','picked','packed','dispatched','delivered'];
  for(let i=1;i<path.length;i++)await (await session()).advance(id,path[i-1],path[i]);
  const result=await (await session()).dashboard();
  if(result.reserved!==0||result.available!==0||result.orders[0]?.stage!=='delivered'||
    !result.orders[0].tracking||result.orders[0].steps.length!==path.length)throw Error('Incomplete drill');
  return result.orders[0].tracking;
}

export async function Rehearsal({db,run}:{db:Db;run:boolean}){
  const {data,error}=await db.rpc('ds_zayad_sandbox_units',{});
  if(error||typeof data!=='number'||!Number.isInteger(data)||data<0||data>5)return null;
  const tracking=run?await runRehearsal().catch(()=>null):null;
  return <section className="space-y-3 rounded-2xl border border-line bg-white p-5 sm:p-7">
    <h2 className="text-xl font-bold">Zayad · Order rehearsal</h2>
    <p className="text-sm">Selected dispenser · {data} eligible staging units{data===0?' · Checkout blocked':''}</p>
    <p className="text-sm text-slate-600">This rehearsal uses one simulated unit, a simulated payment and UK delivery at US$25.99. It saves no order, uses no Airwallex account and sends no shipment.</p>
    {tracking?<div className="space-y-3 rounded-xl bg-slate-50 p-4 text-sm">
      <strong>Simulation complete · DS-000056-01</strong>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Reserved one test unit</li><li>Verified the simulated payment</li>
        <li>Simulated merchant approval</li><li>Picked and packed</li>
        <li>Dispatched with test tracking</li><li>Delivered · no units reserved</li>
      </ol>
      <p className="break-all font-mono text-xs">{tracking}</p></div>:
      run&&<p role="alert">Rehearsal incomplete. No changes were saved.</p>}
    <Link prefetch={false} href={run?settingsPath:settingsPath+'?drill=1'}
      className="inline-block rounded-lg bg-blue-900 px-4 py-3 text-sm font-semibold text-white">
      {run?'Close rehearsal':'Run order rehearsal'}</Link>
  </section>;
}
