"use client";
import { CountryField } from "@/components/country";
import {useState,useActionState} from "react";
import {isObj,type Obj} from "@/lib/untyped";
import {savePricing} from "./save";

export default function Pricing({data,rules:r}:{data:Obj;rules:Obj}){
  const bands=Array.isArray(r.bands)?r.bands.filter(isObj):[];
  const [confirmed,confirm]=useState(false);
  const [count,setCount]=useState(bands.length||1);
  const [currency,setCurrency]=useState(String(data.currency??r.store_currency??"USD"));
  const [message,submit,pending]=useActionState(savePricing,"");
  const input="mt-1 block w-full rounded border border-blue-200 bg-white p-2 text-base";
  const markets=Array.isArray(data.markets)?data.markets.map(String):[];
  const currencies=Array.isArray(data.supported_currencies)?data.supported_currencies.map(String):[];
  return <form onChange={e=>{if(!(e.target instanceof HTMLInputElement && e.target.name==="confirm"))confirm(false)}} action={submit} className="space-y-4 rounded-md border border-blue-200 bg-white p-4 text-sm">
    <h2 className="font-bold text-blue-950">Pricing rules · {r.saved===true?"Existing rules":"Suggested defaults"}</h2>
    <input type="hidden" name="version" value={String(r.saved_at??"")}/>
    <input type="hidden" name="count" value={count}/>
    <p>Each band begins at the previous limit, starting at US$0. Multiply landed cost, then add the fixed amount.</p>
    {Array.from({length:count},(_,i)=><fieldset key={i} className="grid gap-3 rounded border border-blue-100 p-3 sm:grid-cols-3">
      <legend className="font-semibold text-blue-900">Band {i+1}</legend>
      {i===count-1?<p className="self-center">No upper limit</p>:<label>Below (USD)<input className={input} type="number" required min=".01" step=".01" name={"to"+i} defaultValue={bands[i]?.to_cents?Number(bands[i].to_cents)/100:""}/></label>}
      <label>Multiplier<input className={input} type="number" required min="1" max="20" step=".001" name={"mult"+i} defaultValue={bands[i]?Number(bands[i].multiplier_milli)/1000:""}/></label>
      <label>Add (USD)<input className={input} type="number" required min="0" max="1000" step=".01" name={"fixed"+i} defaultValue={Number(bands[i]?.fixed_cents??0)/100}/></label>
    </fieldset>)}
    <div className="flex gap-4 text-primary"><button type="button" disabled={count>=10} onClick={()=>{confirm(false);setCount(count+1)}}>+ Add band</button>{count>1&&<button type="button" onClick={()=>{confirm(false);setCount(count-1)}}>Remove last band</button>}</div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label>Store currency<select className={input} disabled={!!data.currency_from_store} value={currency} onChange={e=>setCurrency(e.target.value)}>{[...new Set([currency,...currencies])].map(x=><option key={x}>{x}</option>)}</select></label>
      <input type="hidden" name="currency" value={currency}/>
      <label>Main market<CountryField label="Main market" name="market" codes={markets} defaultValue={String(r.main_market??data.market??"")} placeholder="Account default" clearable/></label>
      <label>Minimum margin (%)<input className={input} name="margin" min="0" max="90" required type="number" step=".01" defaultValue={Number(r.min_profit_bp)/100}/></label>
      <label>Rounding<select className={input} name="rounding" defaultValue={String(r.rounding)}><option value="end_99">End in .99</option><option value="end_95">End in .95</option><option value="whole">Whole number</option><option value="none">No rounding</option></select></label>
      <label>Compare-at price<select className={input} name="compare" defaultValue={String(r.compare_at_bp??"")}><option value="">Do not set</option><option value="2500">25% above price</option><option value="5000">50% above price</option></select></label>
      <label>Exchange rate threshold (%)<input className={input} name="fx" type="number" min="0" max="50" step=".01" required={currency!=="USD"} defaultValue={r.fx_threshold_bp==null?"":Number(r.fx_threshold_bp)/100}/></label>
    </div>
    <p className="rounded-lg bg-blue-50 p-3 text-blue-950">Shopify only · {currency} · {count} {count===1?"price band":"price bands"}. Check these settings before saving. MCP website margins are set separately.</p>
    <label className="block"><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)} name="confirm" value="yes" required/> I understand these rules affect store pricing and future repricing.</label>
    <button disabled={pending||!confirmed} className="min-h-11 rounded disabled:opacity-50 bg-blue-800 px-4 py-2 font-semibold text-white">{pending?"Saving…":"Save pricing rules"}</button>
    <p role="status" className="font-semibold">{message}</p>
  </form>
}