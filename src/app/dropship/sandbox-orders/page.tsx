import {revalidatePath} from 'next/cache';
import {randomUUID} from 'node:crypto';
import {headers} from 'next/headers';
import {notFound,redirect} from 'next/navigation';
import {Shell} from '@/components/shell/Shell';
import {getViewer} from '@/lib/viewer';
import {rehearsalEnabled,zayadOrigin,zayadPath} from '@/lib/zayad-preview';

export const dynamic='force-dynamic';
export const metadata={title:'Zayad sandbox orders',robots:{index:false,follow:false}};
const path='/dropship/sandbox-orders';
const labels={
  awaiting_approval:'Awaiting approval',queued:'Queued for Finance',verified:'Payment verified in simulation',
  picked:'Picked',packed:'Packed',dispatched:'Dispatched',delivered:'Delivered',cancelled:'Cancelled'
};
type Stage=keyof typeof labels;
type Order={ref:string;created_at:string;sku:string;cents:number;stage:Stage;tracking:string|null;
  events:{stage:Stage;at:string}[]};
type Board={available:number|null;reserved:number;orders:Order[];saved:string|null};
type DB={rpc(name:'ds_zayad_orders',args:object):PromiseLike<{error:unknown;data:Board|null}>};
const date=(s:string)=>new Date(s).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'medium',timeZone:'UTC'})+' UTC';

async function session(write=false){
  const h=await headers();
  if(!rehearsalEnabled(process.env,h.get('host'))||(write&&h.get('origin')!==zayadOrigin))notFound();
  const {user,supabase}=await getViewer();
  if(!user)redirect(zayadPath);
  return supabase as unknown as DB;
}
async function change(form:FormData){
  'use server';
  const db=await session(true);
  const action=form.get('action');
  if(action!=='create'&&action!=='approve'&&action!=='cancel')notFound();
  const args=action==='create'?{p_action:action,p_key:form.get('key')}:
    {p_action:action,p_ref:form.get('ref'),p_stage:form.get('stage')};
  const {data,error}=await db.rpc('ds_zayad_orders',args);
  revalidatePath(path);
  if(error||!data?.saved)redirect(path+'?failed=1');
  redirect(path+'?updated='+encodeURIComponent(data.saved)+'-'+action+'#'+data.saved);
}
const primary='rounded-lg bg-blue-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50';
export default async function Orders({searchParams}:{searchParams:Promise<{failed?:string}>}){
  const db=await session();
  const {data,error}=await db.rpc('ds_zayad_orders',{});
  if(error)return <Shell><p role="alert">Could not load sandbox orders. Refresh to check the latest status.</p></Shell>;
  if(!data)notFound();
  const {failed}=await searchParams;
  return <Shell><main className="mx-auto max-w-3xl space-y-5 py-4 text-navy">
    <a className="text-sm font-semibold text-blue-900" href={zayadPath}>← Payment Settings</a>
    <h1 className="text-2xl font-bold">Zayad · Sandbox orders</h1>
    <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950"><strong>Live checkout is off.</strong> Payments and delivery are simulated. These orders use test inventory only.</p>
    {failed&&<p role="alert" className="text-red-800">Could not save the change. Check the latest stock and order status below.</p>}
    <section className="space-y-3 rounded-2xl border border-line bg-white p-5">
      <h2 className="text-lg font-bold">Dish soap dispenser</h2>
      <p className="text-sm">DS-000056-01 × 1 · US$25.99 including UK delivery</p>
      <p className="font-semibold">{data.available??'Unavailable'} available · {data.reserved} reserved</p>
      <form action={change}>
        <input type="hidden" name="key" value={randomUUID()}/>
        <button className={primary} name="action" value="create" disabled={!data.available}>Create sandbox order</button>
      </form>
      <p className="text-sm text-slate-600">Creating an order holds one test unit. Approve it for staff review or cancel before dispatch to release the unit.</p>
    </section>
    <div className="flex items-center justify-between"><h2 className="font-bold">Saved orders ({data.orders.length})</h2>
      <a href={path} className="text-sm font-semibold underline">Refresh status</a></div>
    {data.orders.map(o=>{
      const closed=['dispatched','delivered','cancelled'].includes(o.stage);
      return <article key={o.ref} id={o.ref} className="scroll-mt-20 space-y-3 rounded-2xl border border-line bg-white p-5 text-sm">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-mono font-bold">{o.ref}</h3>
          <strong className="rounded-lg bg-slate-100 px-3 py-2">{labels[o.stage]}</strong>
        </header>
        <p>{o.sku} × 1 · US${(o.cents/100).toFixed(2)} · {date(o.created_at)}</p>
        {o.tracking?<p className="break-all">Test tracking · <strong>{o.tracking}</strong> · 1 deducted</p>:
          o.stage==='cancelled'?<p>Hold released · Simulated refund pending review. No funds moved.</p>:
          <p>1 reserved · {o.stage==='awaiting_approval'?'Merchant approval required':'Back Office submission and HQ review required'}</p>}
        {!closed&&<form action={change} className="flex flex-wrap gap-3">
          <input type="hidden" name="ref" value={o.ref}/><input type="hidden" name="stage" value={o.stage}/>
          {o.stage==='awaiting_approval'&&<button className={primary} name="action" value="approve">Approve for fulfilment</button>}
          <button className="rounded-lg border border-red-200 px-4 py-3 font-semibold text-red-800" name="action" value="cancel">Cancel order</button>
        </form>}
        <details><summary className="cursor-pointer py-2 font-semibold">Order history</summary>
          <ol className="space-y-2">{o.events.map(e=><li key={e.stage} className="flex flex-wrap justify-between gap-1">
            <span>{labels[e.stage]}</span><time className="text-slate-500" dateTime={e.at}>{date(e.at)}</time>
          </li>)}</ol>
        </details>
      </article>;
    })}
  </main></Shell>;
}
