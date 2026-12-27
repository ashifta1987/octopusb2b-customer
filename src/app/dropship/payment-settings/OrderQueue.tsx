'use client';

import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import type {SandboxOrder,Stage} from '@/lib/merchant-sandbox';

const labels:Record<Stage,string>={
  awaiting_approval:'Awaiting approval',queued:'Ready to pick',picked:'Picked',packed:'Packed',
  dispatched:'In transit',delivered:'Delivered',cancelled:'Fulfilment cancelled',
};
const actions:Partial<Record<Stage,[Stage,string]>>={
  awaiting_approval:['queued','Approve test fulfilment'],queued:['picked','Simulate picking'],
  picked:['packed','Simulate packing'],packed:['dispatched','Simulate dispatch'],
  dispatched:['delivered','Simulate delivery'],
};
const payment={paid:'Paid',pending:'Payment pending',cancelled:'Payment cancelled',review:'Payment under review'};
const time=(at:number)=>new Date(at).toISOString().slice(0,19).replace('T',' ')+' UTC';
type Props={orders:SandboxOrder[];available:number;reserved:number;held:boolean;connected:boolean};

export function OrderQueue({orders,available,reserved,held,connected}:Props){
  const router=useRouter();
  const [busy,setBusy]=useState(''),[message,setMessage]=useState('');
  const [cancel,setCancel]=useState('');
  const [filter,setFilter]=useState('All');
  const lock=useRef(false);
  const group=(o:SandboxOrder)=>o.stage==='delivered'||o.stage==='cancelled'||o.status==='cancelled'?'Closed':
    o.stage==='dispatched'?'In transit':o.stage?'To fulfil':'Payment';
  const tabs=['All','Payment','To fulfil','In transit','Closed'];
  const rows=orders.filter(o=>filter==='All'||group(o)===filter);

  async function advance(o:SandboxOrder,target:Stage){
    if(lock.current)return;
    lock.current=true;
    setBusy(o.id);setMessage('');setCancel('');
    try{
      const r=await fetch('/api/merchant-sandbox/fulfil',{method:'POST',redirect:'error',cache:'no-store',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({id:o.id,expected:o.stage,target}),
        signal:AbortSignal.timeout(15000)});
      if(!r.ok||(await r.json()).stage!==target)throw Error();
      setMessage('Test order '+o.id.slice(0,8)+' · '+labels[target]);
    }catch{
      setMessage('Update unconfirmed. Check the latest stage and test stock before retrying.');
    }finally{
      router.refresh();setBusy('');lock.current=false;
    }
  }

  return <section className="space-y-4 rounded-2xl border border-line bg-white p-4 sm:p-6" id="sandbox-orders">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-bold">Zayad orders &amp; fulfilment</h2>
      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-950">Sandbox only</span>
    </div>
    <p className="text-sm text-slate-600">All warehouse steps and tracking are simulated. No wallet debit, carrier booking or physical shipment.</p>
    <dl className="grid grid-cols-3 gap-2">
      {([['Available',available],['Reserved',reserved],['Delivered',orders.filter(o=>o.stage==='delivered').length]] as const)
        .map(([label,n])=><div key={label} className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs text-slate-600">{label}</dt><dd className="mt-1 text-xl font-bold">{n}</dd></div>)}
    </dl>
    {held&&<p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Fulfilment on hold. Check My Products and test stock before dispatch.</p>}
    {!connected&&orders.length>0&&<p className="text-sm">Reconnect the same sandbox account to update orders.</p>}
    <div aria-label="Filter orders" role="group" className="flex flex-wrap gap-1">
      {tabs.map(name=><button key={name} aria-pressed={filter===name} onClick={()=>{setFilter(name);setCancel('');}}
        className={'rounded-lg px-3 py-2 text-sm font-semibold '+(filter===name?'bg-blue-950 text-white':'bg-slate-50 text-slate-700')}>{name}</button>)}
    </div>
    <p role="status" className="text-sm">{message}</p>
    {!rows.length&&<p className="py-3 text-sm text-slate-600">{orders.length?'No orders match this filter.':'Test orders will appear here after checkout starts.'}</p>}
    {rows.map(o=>{
      const action=o.stage&&actions[o.stage];
      return <article className="space-y-3 border-t border-line pt-4 text-sm" key={o.id}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">Order {o.id.slice(0,8)}</h3>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-950">
            {payment[o.status]}{o.stage?' · '+labels[o.stage]:''}</span>
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <div><strong>1 × Dish soap dispenser</strong>
            <p className="text-slate-600">DS-000056-01 · UK delivery included</p></div>
          <strong>US${(o.cents/100).toFixed(2)}</strong>
        </div>
        {o.tracking&&<p className="break-all rounded-lg bg-slate-50 p-3 font-mono text-xs">Test tracking · {o.tracking}</p>}
        {o.stage==='cancelled'&&<p className="text-amber-900">Test unit released. Payment remains paid. Review the refund separately.</p>}
        <details>
          <summary className="cursor-pointer py-1 font-semibold text-blue-900">Order history</summary>
          <p className="my-2 break-all font-mono text-xs">{o.id}</p>
          {o.created&&<p className="text-xs">Checkout started · {time(o.created)}</p>}
          <ol className="space-y-1">{o.steps.map(s=><li key={s.stage} className="text-xs">{labels[s.stage]} · {time(s.at)}</li>)}</ol>
        </details>
        {action&&connected&&<div className="flex flex-wrap items-center gap-3">
          {cancel===o.id?<><p className="w-full">Release this test unit? This will not refund the payment.</p>
            <button disabled={!!busy} onClick={()=>advance(o,'cancelled')} className="rounded-lg bg-red-800 px-4 py-3 font-semibold text-white">Confirm cancellation</button>
            <button onClick={()=>setCancel('')} className="p-2 underline">Keep order</button></>:<>
            <button disabled={!!busy||(held&&o.stage!=='dispatched')} onClick={()=>advance(o,action[0])}
              className="rounded-lg bg-blue-900 px-4 py-3 font-semibold text-white disabled:opacity-50">{busy===o.id?'Updating…':action[1]}</button>
            {!o.tracking&&<button disabled={!!busy} onClick={()=>setCancel(o.id)} className="py-2 font-semibold text-red-800">Cancel fulfilment</button>}
          </>}
        </div>}
      </article>;
    })}
  </section>;
}
