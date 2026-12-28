"use client";

import { useEffect, useRef, useState } from "react";
import { loadMerchantOrders } from "@/app/dropship/store-builder/order-review-actions";
import { filterOrders, lanes, type Lane, type OrderResult } from "@/lib/store-order-review";
import { money } from "@/lib/hosted-store";
import css from "./MerchantOrders.module.css";

const errors = {
  session:"Sign in to one merchant account and reopen the store.",
  owner:"Order review is available to the company and dropshipping owner.",
  access:"Check business verification and dropshipping access before continuing.",
  changed:"Order details or access changed during the check. Refresh to try again.",
  unavailable:"Couldn’t verify the complete order and payment records. Try again.",
};
const filters = ["all",...Object.keys(lanes)] as ("all"|Lane)[];
const lifetime=5*60*1000;
const pageSize=10;

export function MerchantOrders({scope}:{scope:string}){
  const [data,setData]=useState<OrderResult>();
  const [busy,setBusy]=useState(false);
  const [expired,setExpired]=useState(false);
  const [lane,select]=useState<"all"|Lane>("all");
  const [query,search]=useState("");
  const [page,show]=useState(0);
  const ticket=useRef(0);
  const snapshot=data && "snapshot" in data ? data.snapshot : null;
  const all=snapshot?.tickets??[];
  const rows=filterOrders(all,lane,query);
  function reset(expired:boolean){
    ticket.current++;
    setData(undefined);setBusy(false);setExpired(expired);
    select("all");search("");show(0);
  }
  useEffect(()=>{
    const clear=()=>{if(document.hidden) reset(true);};
    document.addEventListener("visibilitychange",clear);
    return ()=>{ticket.current++;document.removeEventListener("visibilitychange",clear);};
  },[]);
  useEffect(()=>{
    if(!snapshot)return;
    const timeout=setTimeout(()=>reset(true),lifetime);
    return ()=>clearTimeout(timeout);
  },[snapshot]);
  async function refresh(){
    if(busy)return;
    const id=++ticket.current;
    setBusy(true);setExpired(false);setData(undefined);show(0);
    try{
      const result=await loadMerchantOrders(scope);
      if(id===ticket.current) setData(result);
    }catch{
      if(id===ticket.current) setData({error:"unavailable"});
    }finally{
      if(id===ticket.current)setBusy(false);
    }
  }
  return <details className={css.panel} onToggle={e=>{if(e.currentTarget.open)void refresh();else reset(false);}}>
    <summary>Merchant orders <span>Read only</span></summary>
    <div className={css.head}>
      <p>Review dropshipping orders across your sales channels. This catalogue has checkout off.</p>
      <button type="button" disabled={busy} onClick={()=>void refresh()}>{busy?"Checking…":"Refresh orders"}</button>
    </div>
    <p className={css.note}>Amounts compare your Octopus order costs with linked checkouts in USD. Shopper payments, provider settlement and warehouse allocation are unverified.</p>
    <div role="status" aria-live="polite">
      {busy && "Checking orders and payment records…"}
      {expired && "Refresh to load a new order review."}
      {data && "error" in data && errors[data.error]}
      {snapshot && <p>Checked {new Date(snapshot.checkedAt).toLocaleTimeString()} · {snapshot.capped?"Latest 200 records · ":""}
        {snapshot.excluded} sample or test records excluded</p>}
    </div>
    {snapshot && (all.length===0 ? <p className={css.empty}>No merchant orders in this review.</p> : <>
      <div className={css.filters} role="group" aria-label="Order queues">
        {filters.map(key=><button key={key} type="button" aria-pressed={key===lane}
          onClick={()=>{select(key);show(0);}}>
          {key==="all"?"All orders":lanes[key]} <strong>{key==="all"?all.length:all.filter(t=>t.lane===key).length}</strong>
        </button>)}
      </div>
      <label>Find an order
        <input type="search" autoComplete="off" maxLength={80} value={query} placeholder="Number, SKU, channel or issue"
          onChange={e=>{search(e.target.value);show(0);}}/>
      </label>
      <p role="status">{rows.length} matching {rows.length===1?"order":"orders"}</p>
      {!rows.length && <button type="button" onClick={()=>{select("all");search("");show(0);}}>Clear filters</button>}
      <ul className={css.list}>{rows.slice(page*pageSize,(page+1)*pageSize).map(t=><li key={t.number}>
        <div className={css.order}>
          <div><strong>{t.number}</strong>
            <p>{t.channel.replaceAll("_"," ")} · {t.country||"Check destination"} · {new Date(t.created).toLocaleDateString()}</p>
          </div>
          <div><strong>{t.total===null?"Amount unknown":money(t.total)+" USD"}</strong>
            <p>{t.evidence}</p>
          </div>
          <div><strong className={css.badge} data-lane={t.lane}>{lanes[t.lane]}</strong><p>{t.reason}</p></div>
        </div>
        <details>
          <summary>Review {t.number}</summary>
          <dl>
            <div><dt>Order status</dt><dd>{t.state.replaceAll("_"," ")}</dd></div>
            <div><dt>Payment status</dt><dd>{t.payment}</dd></div>
            <div><dt>Units ordered</dt><dd>{t.units||"Check items"}</dd></div>
            <div><dt>Tracking</dt><dd>{t.tracking?"Recorded":"Unconfirmed"}</dd></div>
          </dl>
          {t.items.length>0 && <p>Items · {t.items.map(i=>i.sku+" × "+i.qty).join(" · ")}</p>}
          {t.amounts && <dl className={css.amounts}>
            <div><dt>Checkout base</dt><dd>{money(t.amounts.base)}</dd></div>
            <div><dt>Surcharge</dt><dd>{money(t.amounts.surcharge)}</dd></div>
            <div><dt>Checkout total</dt><dd>{money(t.amounts.charged)}</dd></div>
            <div><dt>Base vs order</dt><dd>{t.amounts.difference>0?"+":""}{money(t.amounts.difference)}</dd></div>
          </dl>}
          <p className={css.next}>{t.next}</p>
          <a href={"/dropship/orders/"+encodeURIComponent(t.number)}>View order details</a>
        </details>
      </li>)}</ul>
      {rows.length>pageSize && <nav aria-label="Order pages" className={css.head}>
        <button type="button" disabled={!page} onClick={()=>show(page-1)}>Previous</button>
        <span>Page {page+1} of {Math.ceil(rows.length/pageSize)}</span>
        <button type="button" disabled={(page+1)*pageSize>=rows.length} onClick={()=>show(page+1)}>Next</button>
      </nav>}
    </>)}
  </details>;
}
