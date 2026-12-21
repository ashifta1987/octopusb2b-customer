"use client";
import Link from "next/link";
import {seaHref} from "@/lib/sea-freight";
import {useEffect,useState} from "react";
import {OrderDelivery} from "@/components/Delivery";
import {ActionForm,field} from "@/components/forms";
import type {Book} from "@/lib/delivery";
import {money} from "@/lib/status";
import {joinPool,poolCost,type Cost} from "./actions";

export function PoolCheckout({pool,code,org,book,minimum,left,unit}:{
  pool:string;code:string;org:string;book:Book;minimum:number;left:number;unit:string;
}){
  const [raw,setRaw]=useState(String(minimum));
  const [variant,setVariant]=useState("");
  const [quote,setQuote]=useState<{qty:number;cost:Cost|null}>();
  const [retry,setRetry]=useState(0);
  const qty=Number(raw);
  const valid=/^[1-9]\d*$/.test(raw) && Number.isSafeInteger(qty) && qty>=minimum && qty<=left;
  useEffect(()=>{
    if(!valid)return;
    let current=true;
    const timer=setTimeout(()=>{
      poolCost(pool,qty).catch(()=>null).then(cost=>{if(current)setQuote({qty,cost})});
    },300);
    return ()=>{current=false;clearTimeout(timer)};
  },[qty,valid,pool,retry]);
  const cost=valid && quote?.qty===qty ? quote.cost : undefined;
  return <ActionForm requireDelivery action={joinPool} submit="Join the pool" className="space-y-3 text-sm"
    done={<strong>Commitment confirmed</strong>} blocked={!cost || !variant.trim()}>
    <input type="hidden" name="org" value={org}/>
    <input type="hidden" name="pool_id" value={pool}/>
    <input type="hidden" name="code" value={code}/>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <label className="min-w-0">Quantity ({unit})
        <input className={field} required name="qty" inputMode="numeric" value={raw}
          onChange={e=>{if(e.target.value!==raw){setRaw(e.target.value);setQuote(undefined)}}}/>
      </label>
      <label className="min-w-0">Product variant
        <input className={field} required name="variant" maxLength={120} value={variant}
          placeholder="Size, colour or Standard" onChange={e=>setVariant(e.target.value)}/>
      </label>
    </div>
    <div aria-live="polite" className="rounded-lg bg-blue-50 p-3 text-navy">
      {!valid ? <span>Enter a whole number from {minimum} to {left}.</span> : cost===undefined ? "Checking deposit…" :
        !cost ? <span>Deposit unavailable. <button type="button" className="underline" onClick={()=>{setQuote(undefined);setRetry(r=>r+1)}}>Retry</button></span> :
        <><p>{qty} × {money(cost.unit,cost.currency)} · Goods {money(qty*cost.unit,cost.currency)}</p>
        <strong>Deposit due now · {money(cost.deposit,cost.currency)}</strong>
        <p>Sea freight is quoted separately. Confirm cost and delivery time before dispatch.</p></>}
    </div>
    {valid && <Link href={seaHref("pool",code,qty)} className="block font-semibold text-primary underline">Request sea freight estimate for {qty} {unit}</Link>}
    <OrderDelivery book={book}>
      {cost && <div key={JSON.stringify([cost,qty,variant])}>
        <input type="hidden" name="cost" value={JSON.stringify(cost)}/>
        <label className="flex items-start gap-2"><input className="mt-1" required type="checkbox" name="agree" value="yes"/>
          Move {money(cost.deposit,cost.currency)} from my wallet to escrow when I join.</label>
      </div>}
    </OrderDelivery>
  </ActionForm>;
}
