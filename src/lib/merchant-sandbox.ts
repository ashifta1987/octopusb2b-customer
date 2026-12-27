// Server-side Airwallex partner OAuth. No platform API-key or live-host fallback.
import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';

const api = 'https://api.sandbox.airwallex.com';
const scopes = ['payment_acceptance:read','payment_acceptance:write'];
export const settingsPath='/dropship/payment-settings';
export const callbackPath='/api/merchant-sandbox/callback';
export type Config={origin:string;client:string;secret:string;key:Buffer;pilot:string};
export function configuration(env:NodeJS.ProcessEnv): Config|null {
  const {AW_PARTNER_SANDBOX_CLIENT_ID:client,AW_PARTNER_SANDBOX_CLIENT_SECRET:secret,
    AW_PARTNER_SANDBOX_KEY:key,AW_PARTNER_SANDBOX_ORIGIN:origin,AW_ZAYAD_TEST_ORG:pilot}=env;
  if (env.VERCEL_ENV!=='preview' || env.NEXT_PUBLIC_SUPABASE_URL!=='https://ydbxqrizjxpduqbgnwxg.supabase.co'
      || env.MERCHANT_PAYMENT_SANDBOX!=='true' || !client || !secret || !key || !/^[a-f\d]{64}$/i.test(key)
      || !origin || !(origin==='https://app.staging.hostoctopus.com' ||
        /^https:\/\/octopusb2b-customer-[a-z0-9-]+-sanford1\.vercel\.app$/.test(origin))) return null;
  return {origin,client,secret,key:Buffer.from(key,'hex'),pilot:pilot||''};
}
type Grant={account:string;access:string;refresh:string;until:number;renewUntil:number};
export type Stage='awaiting_approval'|'queued'|'picked'|'packed'|'dispatched'|'delivered'|'cancelled';
type Event={stage:Stage;at:number;by:string};
type Fulfilment={stage:Stage;events:Event[];tracking?:string};
const nextStage:Partial<Record<Stage,Stage>>={
  awaiting_approval:'queued',queued:'picked',picked:'packed',packed:'dispatched',dispatched:'delivered'
};
export type SandboxOrder={
  id:string;status:Order['status'];cents:number;created:number|null;stage:Stage|null;
  steps:{stage:Stage;at:number}[];tracking:string|null;
};
type Order={created?:number;fulfilment?:Fulfilment;sku:'DS-000056-01';market:'GB';qty:1;currency:'USD';id:string;request:string;account:string;actor:string;intent?:string;expires:number;
  status:'pending'|'paid'|'cancelled'|'review'; cents:number};
export type State={pending?:{actor:string;state:string;until:number};grant?:Grant;order?:Order;history?:Order[];spent:number};
export type Db={
  rpc(name:'ds_zayad_sandbox_units',args:object):PromiseLike<{data:number|null;error:unknown}>;
  rpc(name:'ds_payment_sandbox',args:object):PromiseLike<{data:{merchant:string;revision:number;sealed:string|null}|null;error:unknown}>};
const fail=(reason:string):never=>{throw Error(reason)};
export function seal(key:Buffer,aad:string,value:State){
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(aad));
  return Buffer.concat([iv,cipher.update(JSON.stringify(value)),cipher.final(),cipher.getAuthTag()]).toString('base64url');
}
export function open(key:Buffer,aad:string,sealed:string):State{
  const b=Buffer.from(sealed,'base64url'), d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
  d.setAAD(Buffer.from(aad)); d.setAuthTag(b.subarray(-16));
  return JSON.parse(Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString());
}

export async function paymentSession(db:Db,org:string,actor:string,c:Config,send=fetch){
  const call=async(args:object)=>{
    const {data,error}=await db.rpc('ds_payment_sandbox',args);
    if(error || !data || data.merchant!==org || !Number.isSafeInteger(data.revision)) return fail('access');
    return data;
  };
  const row=await call({});
  let revision=row.revision;
  const aad=(n:number)=>JSON.stringify(['aw-sandbox',c.client,org,n]);
  const state:State=revision?open(c.key,aad(revision),row.sealed||''):{spent:0};
  async function save(){
    const sealed=seal(c.key,aad(revision+1),state);
    const updated=await call({p_revision:revision,p_sealed:sealed});
    if(updated.revision!==revision+1 || updated.sealed!==sealed) fail('conflict');
    revision++;
  }
  const post=async(path:string,init:RequestInit)=>{
    const res=await send(api+path,{...init,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
    if(!res.ok) return fail('provider');
    return res.json();
  };
  async function token(fields:Record<string,string>,previous?:Grant):Promise<Grant>{
    const t=await post('/oauth/token',{method:'POST',body:new URLSearchParams({
      client_id:c.client,client_secret:c.secret,...fields
    })});
    const account=t.account_id??previous?.account;
    const allowed=typeof t.scope==='string'?t.scope.split(/\s+/):[];
    if(typeof account!=='string'||!/^acct_[a-zA-Z0-9_-]+$/.test(account)||
        (previous && previous.account!==account) || typeof t.access_token!=='string'||!t.access_token||
        typeof t.refresh_token!=='string'||!t.refresh_token||!Number.isSafeInteger(t.expires_in)||t.expires_in<=0||
        !Number.isSafeInteger(t.refresh_token_expires_in)||t.refresh_token_expires_in<=0||
        t.token_type?.toLowerCase()!=='bearer'||!scopes.every(s=>allowed.includes(s))||
        allowed.some((s:string)=>!scopes.includes(s))) fail('permissions');
    return {account,access:t.access_token,refresh:t.refresh_token,until:Date.now()+1000*t.expires_in,
      renewUntil:Date.now()+1000*t.refresh_token_expires_in};
  }
  const connected=()=>!!state.grant && state.grant.renewUntil>Date.now();
  const waiting=()=>state.order?.status==='pending'||state.order?.status==='review';
  // This cap is local to the pilot. No warehouse quantity or wallet is written.
  const units=async()=>{
    if(org!==c.pilot)return 0;
    const {data,error}=await db.rpc('ds_zayad_sandbox_units',{});
    if(error || typeof data!=='number'||!Number.isSafeInteger(data)||data<0||data>5)return 0;
    return data;
  };
  const orders=()=>[...(state.order?[state.order]:[]),...state.history??[]];
  const active=(o:Order)=>!!o.fulfilment&&!['delivered','cancelled'].includes(o.fulfilment.stage);
  const hasWork=()=>waiting()||orders().some(active);
  const callback=c.origin+callbackPath;
  async function access(){
    if(!connected()||!state.grant) return fail('connect');
    if(state.grant.until<=Date.now()+30000){
      await save(); // serialize refresh attempts before using a rotating token
      state.grant=await token({grant_type:'refresh_token',refresh_token:state.grant.refresh},state.grant);
      await save();
    }
    return state.grant.access;
  }
  async function intent(order:Order,create:boolean){
    if(order.sku!=='DS-000056-01'||order.market!=='GB'||order.currency!=='USD'||order.qty!==1||order.cents!==2599||
       org!==c.pilot||order.actor!==actor||order.account!==state.grant?.account||order.status!=='pending')
      return fail('order');
    const bearer=await access();
    const result=await post('/api/v1/pa/payment_intents/'+(create?'create':order.intent),{
      method:create?'POST':'GET',headers:{Authorization:'Bearer '+bearer,'Content-Type':'application/json'},
      body:create?JSON.stringify({request_id:order.request,merchant_order_id:order.id,
        currency:'USD',amount:order.cents/100,return_url:c.origin+settingsPath}):undefined
    });
    if(typeof result.id!=='string'||!/^int_[a-zA-Z0-9_-]+$/.test(result.id)||
      result.merchant_order_id!==order.id||result.currency!=='USD'||result.amount!==order.cents/100||
      (order.intent&&order.intent!==result.id)||(result.account_id&&result.account_id!==order.account))fail('mismatch');
    return result;
  }
  return {
    async dashboard(){
      if(org!==c.pilot)return fail('disabled');
      const supply=await units();
      const list:SandboxOrder[]=orders().map(o=>({
        id:o.id,status:o.status,cents:o.cents,created:o.created??null,stage:o.fulfilment?.stage??null,
        tracking:o.fulfilment?.tracking??null,steps:o.fulfilment?.events.map(({stage,at})=>({stage,at}))??[]
      }));
      const reserved=orders().filter(o=>active(o)&&!o.fulfilment?.tracking).length+(waiting()?1:0);
      return {orders:list,available:Math.max(0,supply-state.spent-(waiting()?1:0)),reserved,
        supply,blocked:hasWork(),held:state.spent+(waiting()?1:0)>supply};
    },
    // Each transition is a simulation. Only a verified, in-time payment can
    // create this trail. Deliberately no carrier, refund or warehouse adapter.
    async advance(id:string,expected:string,target:string){
      const o=orders().find(item=>item.id===id);
      const f=o?.fulfilment;
      if(org!==c.pilot||!o||!o.intent||o.status!=='paid'||!f||!connected()||
        o.actor!==actor||o.account!==state.grant?.account||o.sku!=='DS-000056-01'||
        o.cents!==2599||o.currency!=='USD'||o.market!=='GB'||o.qty!==1)return fail('order');
      const cancelling=target==='cancelled';
      const previous=f.events.at(-2)?.stage;
      if(f.stage===target&&previous===expected)return f.stage;
      if(f.stage!==expected||!active(o))return fail('stale');
      const next=cancelling?'cancelled':nextStage[f.stage];
      if(!next||target!==next||(cancelling&&f.tracking))return fail('stage');
      if(cancelling){
        if(state.spent<1)return fail('stock');
        state.spent--; // release the test unit only. Payment stays paid.
      }else if(next!=='delivered'&&await units()<state.spent+(waiting()?1:0))return fail('stock');
      if(next==='dispatched')f.tracking='TEST-GB-'+o.id.toUpperCase();
      f.stage=next;
      f.events.push({stage:next,at:Date.now(),by:actor});
      await save();
      return f.stage;
    },
    summary(){
      const o=state.order;
      const history=state.history?.map(({id,status,cents})=>({id,status,cents}))??[];
      return {history,connected:connected(),account:state.grant?.account.slice(-6),pilot:org===c.pilot,
        remaining:5-state.spent-(waiting()?1:0),order:o?{id:o.id,status:o.status,cents:o.cents}:null};
    },
    async begin(){
      const nonce=randomBytes(32).toString('hex');
      state.pending={actor,state:nonce,until:Date.now()+600000};
      await save();
      const url=new URL('https://www.sandbox.airwallex.com/oauth/authorize');
      url.search=new URLSearchParams({response_type:'code',client_id:c.client,redirect_uri:callback,state:nonce,scope:scopes.join(' ')}).toString();
      return {url:url.href,nonce};
    },
    async finish(params:URLSearchParams,cookie:string|undefined){
      const p=state.pending, code=params.get('code');
      if(!p||!cookie||cookie!==p.state||p.actor!==actor||p.until<=Date.now()||params.get('state')!==cookie||
        params.getAll('state').length!==1||params.getAll('code').length!==1||params.has('error')||!code||code.length>4096)
        return fail('callback');
      delete state.pending; await save();
      const grant=await token({grant_type:'authorization_code',code,redirect_uri:callback});
      if(hasWork()&&state.grant?.account!==grant.account)fail('pending');
      state.grant=grant; await save();
    },
    async unlink(){
      if(hasWork())fail('pending');
      delete state.grant; delete state.pending; await save();
    },
    // One isolated synthetic UK dispenser per test. Never touch stock, wallet or fulfilment.
    async start(previous:string){
      if(org!==c.pilot||!state.grant||!connected()||state.spent>=5||
         (state.order?.id??'')!==previous||state.order?.status==='review')return fail('disabled');
      if(await units()<=state.spent)return fail('stock');
      if(!waiting()){
        if(state.order){
          const history=[state.order,...state.history??[]];
          // Drop the oldest closed row first. Never evict a fulfilment in progress.
          if(history.length>20)history.splice(history.findLastIndex(o=>!active(o)),1);
          state.history=history;
        }
        state.order={sku:'DS-000056-01',market:'GB',currency:'USD',qty:1,id:randomUUID(),request:randomUUID(),actor,account:state.grant.account,
          created:Date.now(),expires:Date.now()+15*60000,status:'pending',cents:2599};
        await save();
      }
      const o=state.order!;
      if(o.expires<=Date.now() && o.intent)fail('expired');
      const d=await intent(o,true);
      o.intent=d.id;await save();
      if(typeof d.client_secret!=='string'||!d.client_secret||o.expires<=Date.now()||
        ['SUCCEEDED','CANCELLED'].includes(d.status))return fail('verify');
      return {id:o.id,intent_id:o.intent,client_secret:d.client_secret};
    },
    async verify(){
      const o=state.order;
      if(!o||!o.intent)return fail('missing');
      if(o.status!=='pending')return o.status;
      const d=await intent(o,false);
      if(d.status==='SUCCEEDED'){
        if(o.expires<=Date.now())o.status='review';
        else {
          o.status='paid';
          state.spent++;
          // One compare-and-swap commits payment and the fulfilment record.
          // If stock changed during payment the queue stays on hold.
          o.fulfilment={stage:'awaiting_approval',events:[{stage:'awaiting_approval',at:Date.now(),by:actor}]};
        }
      }else if(d.status==='CANCELLED')o.status='cancelled';
      else return 'pending';
      await save();return o.status;
    }
  };
}
