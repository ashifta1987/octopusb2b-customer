"use server";
import {getViewer} from "@/lib/viewer";
import {rpc} from "@/lib/rpc";
import {isObj} from "@/lib/untyped";
import {revalidatePath} from "next/cache";

export async function savePricing(_:string,form:FormData){
  const {supabase,user}=await getViewer();
  if(!user || form.get("confirm")!=="yes") return "Confirm the settings before saving.";
  const {data,error}=await rpc(supabase,"ds_pricing_get");
  if(error || !isObj(data) || !isObj(data.rules)) return "Pricing is unavailable for this account.";
  const r=data.rules;
  if(String(r.saved_at??"")!==form.get("version")) return "Pricing changed elsewhere. Refresh before editing.";
  let invalid=false;
  function value(k:string,scale=100){
    const raw=String(form.get(k)??"").trim();
    const n=Number(raw)*scale;
    if(!/^\d+(\.\d+)?$/.test(raw)||!Number.isSafeInteger(Math.round(n))||Math.abs(n-Math.round(n))>0.000001) invalid=true;
    return Math.round(n);
  }
  const count=value("count",1);
  if(invalid||count<1||count>10)return "Use one to ten price bands.";
  const bands=Array.from({length:count},(_,i)=>({
    from_cents:i?value("to"+(i-1)):0,to_cents:i===count-1?null:value("to"+i),
    multiplier_milli:value("mult"+i,1000),fixed_cents:value("fixed"+i)
  }));
  const currency=String(form.get("currency")??"");
  if(data.currency_from_store && currency!==data.currency)return "Store currency has changed. Refresh the page.";
  const market=String(form.get("market")??"");
  const rules={...r,bands,store_currency:currency,main_market:market||null,
    rounding:String(form.get("rounding")),min_profit_bp:value("margin"),
    compare_at_bp:form.get("compare")?value("compare",1):null,
    fx_threshold_bp:form.get("fx")?value("fx"):null};
  if(invalid || bands.some(b=>b.to_cents!==null&&b.from_cents>=b.to_cents))return "Check the amounts and enter increasing cost limits.";
  const saved=await rpc(supabase,"ds_pricing_save",{p_rules:rules});
  if(saved.error)return "Could not save. Check pricing access, currency, market and exchange rate threshold.";
  revalidatePath("/dropship/pushed");
  return "Pricing rules saved.";
}