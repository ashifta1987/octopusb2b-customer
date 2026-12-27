'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';

type Order={id:string;status:string;cents:number}|null;
async function call(action:'start'|'verify',body:object){
  const response=await fetch('/api/merchant-sandbox/'+action,{method:'POST',redirect:'error',
    cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
    signal:AbortSignal.timeout(29000)});
  if(!response.ok)throw Error('Unavailable');
  return response.json();
}
export function TestCheckout({order,remaining,held}:{order:Order;remaining:number;held:boolean}){
  const router=useRouter();
  const [show,setShow]=useState(false),[ready,setReady]=useState(false),[busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const confirm=useRef<null|((s:{client_secret:string;intent_id:string})=>Promise<unknown>)>(null);
  const locked=useRef(false);
  useEffect(()=>{
    if(!show)return;
    let stopped=false,remove=()=>{};
    const timer=setTimeout(()=>{if(!stopped&&!confirm.current){setMessage('Card fields could not load. Try again.');setShow(false);}},20000);
    async function mount(){
      const {init,createElement}=await import('@airwallex/components-sdk');
      if(stopped)return;
      await init({env:'sandbox',enabledElements:['payments']});
      if(stopped)return;
      const card=await createElement('card',{autoCapture:true});
      if(!card)throw Error('No fields');
      remove=()=>card.destroy();
      if(stopped)return remove();
      function loaded(){
        if(stopped||!card)return;
        confirm.current=({intent_id,client_secret})=>card.confirm({intent_id,client_secret});
        setReady(true);
      }
      card.mount('zayad-test-card');
      card.on('ready',loaded);
      card.on('change',loaded);
    }
    mount().catch(()=>{if(!stopped){setMessage('Could not open Airwallex test fields.');setShow(false);}});
    return ()=>{stopped=true;clearTimeout(timer);remove();confirm.current=null;};
  },[show]);
  async function submit(pay:boolean){
    if(locked.current||pay&&!confirm.current)return;
    locked.current=true;setBusy(true);setMessage('');
    try{
      if(pay){
        const session=await call('start',{previous:order?.id??''});
        try {await confirm.current!(session);}catch{/* Only server readback can confirm a payment. */}
      }
      const {status}=await call('verify',{});
      setMessage(status==='pending'?'Payment is pending. Check its status before retrying.':
        status==='paid'?'Sandbox payment verified. No shipment or wallet debit.':'Order status updated.');
    }catch{setMessage('Payment could not be verified. Check the order status before retrying.');}
    finally{setShow(false);setReady(false);setBusy(false);locked.current=false;router.refresh();}
  }
  const pending=order?.status==='pending';
  return <section className="space-y-4 rounded-2xl border border-line bg-white p-5 sm:p-7">
    <h2 className="text-lg font-bold">Zayad · Test checkout</h2>
    <p className="text-sm text-slate-600">Private test with simulated stock. Use an Airwallex sandbox card only. No dispatch or wallet charge.</p>
    <div className="flex flex-wrap justify-between gap-3 border-y border-line py-4">
      <div><strong>1 × Dish soap dispenser</strong><p className="text-sm">DS-000056-01 · UK delivery included</p></div>
      <strong>US$25.99</strong></div>
    <p className="text-sm">{remaining} test units available</p>
    {order&&<div className="break-all rounded-lg bg-slate-50 p-3 text-sm">Latest test order · <strong>{order.status==='review'?'Manual review':order.status}</strong>
      <p>{order.id}</p>{order.status==='paid'&&<p>Airwallex verified US$25.99. Live fulfilment is off.</p>}</div>}
    {pending&&<button disabled={busy} onClick={()=>submit(false)} className="block font-semibold underline">Check payment status</button>}
    {remaining===0&&!pending&&<p className="text-sm text-amber-900">Checkout unavailable. Check the selected dispenser and its sandbox stock.</p>}
    {!held&&order?.status!=='review'&&(remaining>0||pending)&&(show?<div>
      <div id="zayad-test-card" className="my-3 min-h-14 rounded-lg border border-line p-3"/>
      <button disabled={busy||!ready} onClick={()=>submit(true)} className="rounded-lg bg-blue-900 px-5 py-3 font-semibold text-white disabled:opacity-50">
        {busy?'Verifying…':ready?'Test US$25.99 in sandbox':'Loading Airwallex…'}</button>
    </div>:<button disabled={busy} className="rounded-lg border border-blue-900 px-4 py-3 font-semibold" onClick={()=>{setShow(true);setMessage('');}}>
      {pending?'Resume test checkout':'Open test checkout'}</button>)}
    <p role="status" className="text-sm">{message}</p>
  </section>;
}
