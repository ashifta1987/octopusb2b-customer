"use client";

import {record,afterPaint} from "@/lib/quality";
import type { TrialParcel } from "@/lib/shipping-parcel";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Flag } from "./DestinationPicker";
import { DUTY_CHIP, dutyLabel } from "@/lib/duty-terms";

export type LiveItem = { id: string; parcel: (TrialParcel & { postcode?: string }) | null };
type Cheapest = { serviceName: string; priceMinor: number; daysMin: number | null; daysMax: number | null; dutyTerms?: "DDP" | "DAP" | null };
type Result = { status: number; services: number; cheapest: Cheapest | null };
type Phase = "idle" | "loading" | "ready" | "verification" | "limited" | "error";

const Ctx = createContext<{ phase: Phase; results: Map<string, Result> }>({ phase: "idle", results: new Map() });

type EarlyScript=HTMLScriptElement & {
  quoteRequest?:Promise<Response|null>; cancelQuote?:()=>void;
};
const previousKey="octopus.last-catalogue-quote.v1";
const recentMs=60000;
const Recent=createContext<Map<string,number>>(new Map());

const Estimates=createContext<Map<string,number>>(new Map());
export const RatesContext=Ctx;

function usd(cents: number) {
  return `US$ ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Fetches live carrier prices for every card on the page in one request and
 * hands them to the LiveLanded slots below. The page itself renders at once;
 * prices fill in a moment later, so a slow carrier never blocks the list.
 */
export function LiveRatesProvider({ items, children, estimates, scope }: { scope?:string; estimates?:Promise<Map<string,number>>; items: LiveItem[]; children: React.ReactNode }) {
  const [recent,setRecent]=useState(new Map<string,number>());
  const [fallback,setFallback]=useState(new Map<string,number>());
  useEffect(()=>{
    let active=true;
    estimates?.then(r=>{if(active)setFallback(r)});
    return ()=>{active=false};
  },[estimates]);
  const payload = useMemo(() => JSON.stringify({ items: items.filter((i) => i.parcel).map((i) => ({ id: i.id, parcel: i.parcel })) }), [items]);
  const any = items.some((i) => i.parcel);
  const [phase, setPhase] = useState<Phase>(any ? "loading" : "idle");
  const [results, setResults] = useState<Map<string, Result>>(new Map());

  useEffect(() => {
    setResults(new Map());
    if (!any) {setPhase("idle");return;}
    const ctl = new AbortController();
    let expiry:number|undefined;
    // A last-seen amount is display-only. Never use it for sorting or checkout.
    // Keep only the last batch in this tab, with an exact account and parcel match.
    setRecent(new Map());
    const started=Date.now();
    const pricingStart=performance.now();
    if(scope)try{
      const prev=JSON.parse(sessionStorage.getItem(previousKey)||"null");
      const age=started-prev?.at;
      if(prev?.scope===scope && age>=0 && age<recentMs && Array.isArray(prev.prices)){
        const amounts=new Map<string,number>();
        for(const item of items){
          const hit=prev.prices.find((entry:{key:string})=>entry.key===JSON.stringify(item));
          if(Number.isSafeInteger(hit?.amount)&&hit.amount>0)amounts.set(item.id,hit.amount);
        }
        setRecent(amounts);
        expiry=window.setTimeout(()=>setRecent(new Map()),recentMs-age);
      }else if(prev)sessionStorage.removeItem(previousKey);
    }catch{}
    let abortEarly:(()=>void)|undefined;
    setPhase("loading");
    (async () => {
      const quoted=new Map<string,Result>();
      const parcels=JSON.parse(payload).items as LiveItem[];
      for(let i=0;i<parcels.length;i+=24){
        if(ctl.signal.aborted)return;
        const timer=window.setTimeout(()=>{if(!ctl.signal.aborted){setPhase("error");ctl.abort()}},18000);
        try{
          const body=JSON.stringify({items:parcels.slice(i,i+24)});
          const script=i===0 && typeof document!=="undefined" ?
            document.getElementById("catalogue-quote-start") as EarlyScript|null : null;
          let early:Promise<Response|null>|undefined;
          if(script?.quoteRequest && script.dataset.batch===body){
            early=script.quoteRequest;
            abortEarly=script.cancelQuote;
            delete script.quoteRequest;
            delete script.cancelQuote;
          }
          const res=early?await early:await fetch("/api/shipping-trial/batch",{
            method:"POST",headers:{"Content-Type":"application/json"},
            body,signal:ctl.signal
          });
          if(ctl.signal.aborted)return;
          if(!res)throw Error("Price request unavailable");
          if(!res.ok){setPhase(res.status===403?"verification":res.status===429?"limited":"error");return;}
          const json=await res.json() as {results:({id:string}&Result)[]};
          if(ctl.signal.aborted)return;
          for(const r of json.results)quoted.set(r.id,r);
          if(i===0 && json.results.some(r=>r.cheapest))afterPaint("shipping",pricingStart);
          // Show completed batches immediately, while global ranking waits for all batches.
          if(i+24<parcels.length)setResults(new Map(quoted));
        } catch {
          if(!ctl.signal.aborted)setPhase("error");
          return;
        } finally {window.clearTimeout(timer);}
      }
      if(!ctl.signal.aborted){
        if(scope)try{
          const prices=parcels.slice(0,24).map(item=>({
            key:JSON.stringify(item),amount:quoted.get(item.id)?.cheapest?.priceMinor
          })).filter(entry=>entry.amount!=null);
          sessionStorage.setItem(previousKey,JSON.stringify({scope,at:started,prices}));
        }catch{}
        setResults(quoted);setPhase("ready");
      }
    })();
    return ()=>{ctl.abort();abortEarly?.();window.clearTimeout(expiry)};
  }, [payload, any, scope]);

  const value = useMemo(() => ({ phase, results }), [phase, results]);
  return <Ctx.Provider value={value}><Estimates.Provider value={fallback}><Recent.Provider value={recent}>{children}</Recent.Provider></Estimates.Provider></Ctx.Provider>;
}

/** One line under the search bar saying where the prices come from. */
export function LiveRatesStatus({ countryLabel, note }: { countryLabel: string; note?: string | null }) {
  const { phase } = useContext(Ctx);
  const text = {
    idle: `Open a product for a live price to ${countryLabel}.`,
    loading: `Checking live carrier prices to ${countryLabel}…`,
    ready: `Live carrier prices to ${countryLabel}. Landed = goods + Octopus processing + cheapest live service, per piece.`,
    verification: "Verify your company to see live prices.",
    limited: "Live prices paused for a minute (too many checks). Showing rate-card estimates where available.",
    error: "Live prices unavailable right now. Showing rate-card estimates where available.",
  }[phase];
  return <span data-rates={phase} aria-live="polite">{text}{note && phase === "ready" ? ` ${note}` : ""}</span>;
}

/**
 * The landed-price block of a catalogue card for a market without a
 * published lane: live price when it arrives, rate-card estimate as the
 * fallback, and a plain reason when neither is possible.
 */
export function LiveLanded({ id, country, goodsCents, processingCents, estimateCents, hasParcel }: {
  id: string;
  country: string;
  goodsCents: number | null;
  processingCents: number | null;
  /** Rate-card shipping estimate in cents, when the batch function had one. */
  estimateCents: number | null;
  /** False when the product cannot be quoted live (restricted goods, no dimensions, postcode needed). */
  hasParcel: boolean;
}) {
  const { phase, results } = useContext(Ctx);
  const r = results.get(id);
  const previous=useContext(Recent).get(id);
  const estimates=useContext(Estimates);
  estimateCents=estimateCents??estimates.get(id)??null;
  const live = (phase === "ready" || phase === "loading") && r?.cheapest ? r.cheapest : null;
  const fixed = (goodsCents ?? 0) + (processingCents ?? 0);

  let label = "Landed";
  let value: React.ReactNode = "—";
  let meta: string | null = null;
  let duty: ReturnType<typeof dutyLabel> | null = null;

  if (live && goodsCents != null) {
    label = "Landed · live";
    value = usd(fixed + live.priceMinor);
    meta = [live.daysMin != null && live.daysMax != null ? `${live.daysMin}–${live.daysMax} days` : null,
      r && r.services > 1 ? `${r.services} services` : live.serviceName].filter(Boolean).join(" · ");
    duty = dutyLabel(live.dutyTerms);
  } else if (phase==="loading" && hasParcel && previous!=null && goodsCents!=null) {
    label="Landed · recent";
    value=usd(fixed+previous);
    meta="Last minute · checking live price";
  } else if (phase === "loading" && hasParcel && estimateCents != null && goodsCents != null) {
    label = "Landed · est.";
    value = "~" + usd(fixed + estimateCents);
    meta = "Rate-card estimate · checking live price";
  } else if (phase === "loading" && hasParcel) {
    value = <span className="inline-block h-5 w-20 animate-pulse rounded bg-[#E4E7EC] align-middle" aria-label="Checking live price" />;
  } else if (estimateCents != null && goodsCents != null && phase !== "loading") {
    label = "Landed · est.";
    value = "~" + usd(fixed + estimateCents);
    meta = "rate-card estimate";
  } else if (phase === "verification") {
    value = <Link href="/verification" className="text-[12px] font-semibold text-primary hover:underline">Verify to see live price</Link>;
  } else if (!hasParcel) {
    value = <span className="text-[12px] font-semibold text-[#6B7280]">Quote on product page</span>;
  } else {
    value = <span className="text-[12px] font-semibold text-[#6B7280]">Price on product page</span>;
  }

  return (
    <>
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
        <Flag code={country} className="!h-[10px] !w-[14px]" /> {label}
      </div>
      <div data-quote={live && goodsCents!=null?"live":undefined} className="text-[17px] font-bold leading-6 tabular-nums text-heading">{value}</div>
      {meta && <div className="text-[11px] text-[#6B7280]">{meta}</div>}
      {duty && (
        <span title={duty.long} className={`mt-1 inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${DUTY_CHIP[duty.tone]}`}>
          {duty.short}
        </span>
      )}
    </>
  );
}
