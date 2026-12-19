"use client";

import type { TrialParcel } from "@/lib/shipping-parcel";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Flag } from "./DestinationPicker";
import { DUTY_CHIP, dutyLabel } from "@/lib/duty-terms";
import { LandedPanel, type LaneRow } from "@/app/dropship-catalogue/[product_id]/client";

type Parcel = TrialParcel & { postcode?: string };
export type LiveMarket = { country: string; label: string; parcel: Parcel | null; note?: string | null };
type Cheapest = { serviceCode?: string; serviceName: string; priceMinor: number; daysMin: number | null; daysMax: number | null; dutyTerms?: "DDP" | "DAP" | null };
type Result = { status: number; services: number; cheapest: Cheapest | null; options: Cheapest[] };
type Phase = "idle" | "loading" | "ready" | "verification" | "limited" | "error";

const Ctx = createContext<{
  phase: Phase;
  comparison: Phase;
  results: Map<string, Result>;
  current: string;
  goodsCents: number | null;
  processingCents: number | null;
}>({ phase: "idle", comparison: "idle", results: new Map(), current: "", goodsCents: null, processingCents: null });

function usd(cents: number) {
  return `US$ ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Price the selected parcel first. Other markets have independent loading and failure states.
export function ProductLiveRates({current,markets,goodsCents,processingCents,children}: {
  current: string; markets: LiveMarket[]; goodsCents:number|null; processingCents:number|null; children: React.ReactNode;
}) {
  const primary = useBatch(markets.filter(m => m.country === current));
  const others = useBatch(primary.phase==="loading"?[]:markets.filter(m => m.country !== current));
  const value = useMemo(() => ({
    phase: primary.phase, comparison: others.phase,
    results: new Map([...primary.results, ...others.results]), current, goodsCents, processingCents
  }), [primary, others, current, goodsCents, processingCents]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

type Batch = { key:string; phase: Phase; results: Map<string,Result> };
function useBatch(markets: LiveMarket[]) {
  const items = markets.filter(m=>m.parcel).map(m=>({id:m.country,parcel:m.parcel}));
  const key = items.length ? JSON.stringify({items}) : "";
  const [state,setState] = useState<Batch | null>(null);
  useEffect(()=>{
    if (!key) { setState(null); return; }
    const ctl = new AbortController();
    const timeout=window.setTimeout(()=>{if(!ctl.signal.aborted){setState({key,phase:"error",results:new Map()});ctl.abort()}},43000);
    const finish = (phase:Phase,results=new Map<string,Result>())=>{
      if (!ctl.signal.aborted) setState({key,phase,results});
    };
    setState(null);
    void (async()=>{
      try {
        const res=await fetch("/api/shipping-trial/batch",{
          method:"POST",headers:{"Content-Type":"application/json"},body:key,
          signal:ctl.signal,cache:"no-store",
        });
        if (!res.ok) return finish(res.status===403?"verification":res.status===429?"limited":"error");
        const {results}=await res.json() as {results:({id:string}&Result)[]};
        const map=new Map<string,Result>();
        for(const r of results) map.set(r.id,{...r,options:Array.isArray(r.options)?r.options:r.cheapest?[r.cheapest]:[]});
        finish("ready",map);
      } catch { finish("error"); } finally {window.clearTimeout(timeout)}
    })();
    return ()=>{window.clearTimeout(timeout);ctl.abort()};
  },[key]);
  return useMemo<Batch>(()=>state?.key===key?state:{key,phase:key?"loading":"idle",results:new Map()},[key,state]);
}

function useLanded(country: string) {
  const { phase, results, goodsCents, processingCents } = useContext(Ctx);
  const r = results.get(country);
  const live = phase === "ready" && r?.cheapest && goodsCents != null ? r.cheapest : null;
  return {
    phase,
    result: r ?? null,
    landed: live ? goodsCents! + (processingCents ?? 0) + live.priceMinor : null,
    live,
  };
}

/**
 * Live landed price for the current market, used where the page shows a
 * headline number. Renders the published figure when one is given, so the
 * same slot works for served and estimate-only markets.
 */
export function LiveHeadline({ published, size = "md", note }: {
  published: string | null;
  size?: "md" | "lg";
  note?: string | null;
}) {
  const { current } = useContext(Ctx);
  const { phase, landed, live } = useLanded(current);
  const cls = size === "lg" ? "text-[22px] leading-7" : "text-[17px] leading-6";
  if (published) return <span className={`${cls} font-bold tabular-nums text-heading`}>{published}</span>;
  if (landed != null) {
    const duty = dutyLabel(live?.dutyTerms);
    return (
      <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
        <span className={`${cls} font-bold tabular-nums text-heading`}>{usd(landed)}</span>
        <span className="rounded-full bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#1D4ED8]">Live</span>
        <span title={duty.long} className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${DUTY_CHIP[duty.tone]}`}>{duty.short}</span>
        {note && <span className="text-[11px] text-[#6B7280]">{note}</span>}
      </span>
    );
  }
  if (phase === "loading") return <span className={`inline-block h-6 w-24 animate-pulse rounded bg-[#E4E7EC] align-middle`} aria-label="Checking live price" />;
  return <span className={`${cls} font-bold tabular-nums text-heading`}>—</span>;
}

/** Caption under the headline: what the number is. */
export function LiveHeadlineSub({ published, fallback }: { published: string | null; fallback: string }) {
  const { current } = useContext(Ctx);
  const { phase, live } = useLanded(current);
  if (published) return <>{published}</>;
  if (live) return <>{live.daysMin != null && live.daysMax != null ? `${live.daysMin}–${live.daysMax} days · ` : ""}{live.serviceName}</>;
  if (phase === "verification") return <>verify your company for live prices</>;
  return <>{fallback}</>;
}

/** The hero tile for delivery time: fastest/slowest window across the live services. */
export function LiveTransitTile() {
  const { phase, results, current } = useContext(Ctx);
  const r = results.get(current);
  const opts = phase === "ready" ? r?.options ?? [] : [];
  const withDays = opts.filter((o) => o.daysMin != null && o.daysMax != null);
  const lo = withDays.length ? Math.min(...withDays.map((o) => o.daysMin!)) : null;
  const hi = withDays.length ? Math.max(...withDays.map((o) => o.daysMax!)) : null;
  return (
    <div className="min-w-0 rounded-control border border-line bg-[#FAFBFD] px-3 py-2">
      <dt className="text-[11px] leading-4 text-[#6B7280]">Transit</dt>
      <dd className="text-[17px] font-bold leading-6 tabular-nums text-heading">
        {lo != null && hi != null ? `${lo}–${hi} days` : phase === "loading" ? <span className="inline-block h-5 w-16 animate-pulse rounded bg-[#E4E7EC] align-middle" /> : "—"}
      </dd>
      <dd className="text-[11px] leading-4 text-[#6B7280]">{opts.length ? `${opts.length} live ${opts.length === 1 ? "service" : "services"} · after dispatch` : "live carrier time"}</dd>
    </div>
  );
}

/** Small badge for the destination bar: how many live services price this market. */
export function LiveServicesBadge() {
  const { phase, results, current } = useContext(Ctx);
  const n = phase === "ready" ? results.get(current)?.options.length ?? 0 : 0;
  if (phase === "loading") return <span className="rounded-full bg-[#EFF6FF] px-2 py-1 text-[11px] font-semibold text-[#1D4ED8]">Checking live prices…</span>;
  if (phase === "verification") return <span className="rounded-full bg-[#FFF7ED] px-2 py-1 text-[11px] font-semibold text-[#B45309]">Verify to see prices</span>;
  if (n > 0) return <span className="rounded-full bg-[#EFF6FF] px-2 py-1 text-[11px] font-semibold text-[#1D4ED8]">{n} live {n === 1 ? "service" : "services"}</span>;
  return <span className="rounded-full bg-[#F3F4F6] px-2 py-1 text-[11px] font-semibold text-[#6B7280]">No live price</span>;
}

/**
 * The shipping & profit panel: every live service to the current market as a
 * selectable lane (cheapest first), then the selling-price calculator. Live
 * prices are the price; there is no published-route tier any more.
 */
export function LiveRoutesPanel({ countryLabel, note }: { countryLabel: string; note?: string | null }) {
  const { phase, results, current, goodsCents, processingCents } = useContext(Ctx);
  const r = results.get(current);
  const opts = phase === "ready" ? r?.options ?? [] : [];

  if (phase === "loading") {
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Checking live carrier prices">
        {[0, 1, 2].map((i) => <div key={i} className="h-[92px] animate-pulse rounded-card border border-line bg-[#FAFBFD]" />)}
        <p className="text-[12px] text-[#6B7280]">Checking live carrier prices to {countryLabel}…</p>
      </div>
    );
  }
  if (phase === "verification") {
    return (
      <div className="rounded-card border border-[#FDE68A] bg-[#FFFBEB] p-4 text-[13px] text-[#92400E]">
        Live prices are shown once your company is verified.{" "}
        <a href="/verification" className="font-semibold underline">Verify your company</a>
      </div>
    );
  }
  if (phase === "limited" || phase === "error" || phase === "idle" || opts.length === 0) {
    return (
      <div className="rounded-card border border-line bg-[#FAFBFD] p-4 text-[13px] text-[#6B7280]">
        {phase === "limited" ? "Live prices are paused for a minute after many checks. " : phase === "idle" ? "This product cannot be priced live (restricted goods or missing box size). " : opts.length === 0 && phase === "ready" ? `No carrier service currently prices this parcel to ${countryLabel}. ` : "Live prices are unavailable right now. "}
        <button type="button" onClick={() => location.reload()} className="font-semibold text-primary hover:underline">Try again</button>
      </div>
    );
  }

  const fixed = (goodsCents ?? 0) + (processingCents ?? 0);
  const minPrice = Math.min(...opts.map((o) => o.priceMinor));
  // One "Fastest": smallest maximum, then smallest minimum, then cheapest.
  const fastestKey = [...opts]
    .filter((o) => o.daysMax != null)
    .sort((a, b) => (a.daysMax! - b.daysMax!) || ((a.daysMin ?? 99) - (b.daysMin ?? 99)) || (a.priceMinor - b.priceMinor))[0];
  const lanes: LaneRow[] = opts.map((o, i) => ({
    key: `${o.serviceCode ?? i}`,
    label: o.serviceName,
    productCents: goodsCents,
    processingCents: processingCents,
    shippingCents: o.priceMinor,
    landedCents: goodsCents != null ? fixed + o.priceMinor : null,
    daysMin: o.daysMin,
    daysMax: o.daysMax,
    handlingDaysMin: null,
    handlingDaysMax: null,
    dutyPaid: o.dutyTerms === "DDP",
    dutyTerms: o.dutyTerms ?? null,
    cheapest: o.priceMinor === minPrice,
    fastest: fastestKey != null && o === fastestKey,
  }));
  return (
    <>
      {note && <p className="mb-3 text-[12px] text-[#6B7280]">Priced for {note}. Change the postcode above for your own area.</p>}
      <LandedPanel key={current + opts.length} lanes={lanes} countryLabel={countryLabel} />
    </>
  );
}

/** Live landed prices to the other key markets, one row each. */
export function LiveMarketsTable({ markets }: { markets: LiveMarket[] }) {
  const { comparison: phase, results, goodsCents, processingCents } = useContext(Ctx);
  const rows = markets.filter((m) => m.parcel);
  if (!rows.length) return null;
  const fixed = (goodsCents ?? 0) + (processingCents ?? 0);
  const status = {
    idle: "", loading: "Checking live carrier prices…",
    ready: "Live carrier prices · goods + Octopus processing + cheapest live service, per piece. Duties as marked per service.",
    verification: "Verify your company to see live prices.",
    limited: "Live prices paused for a minute (too many checks).",
    error: "Live prices unavailable right now.",
  }[phase];
  return (
    <section className="rounded-card border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-bold text-heading">Live prices to other markets</h2>
        <span aria-live="polite" className="text-[12px] text-[#6B7280]">{status}</span>
      </div>
      <div className="overflow-x-auto p-2">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-[#6B7280]">
              <th className="px-2 py-1.5 font-semibold">Country</th>
              <th className="px-2 py-1.5 font-semibold">Service</th>
              <th className="px-2 py-1.5 font-semibold">Transit</th>
              <th className="px-2 py-1.5 font-semibold">Duties</th>
              <th className="px-2 py-1.5 text-right font-semibold">Shipping</th>
              <th className="px-2 py-1.5 text-right font-semibold">Landed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const r = results.get(m.country);
              const c = phase === "ready" ? r?.cheapest ?? null : null;
              return (
                <tr key={m.country} className="border-t border-line">
                  <td className="whitespace-nowrap px-2 py-2">
                    <span className="inline-flex items-center gap-2">
                      <Flag code={m.country} />
                      <span className="font-semibold text-heading">{m.label}</span>
                      {m.note && <span className="text-[11px] text-[#6B7280]">{m.note}</span>}
                    </span>
                  </td>
                  <td className="px-2 py-2 text-[#6B7280]">
                    {c ? <>{c.serviceName}{r && r.services > 1 ? <span className="text-[11px]"> · {r.services} services</span> : null}</> : phase === "loading" ? <span className="inline-block h-4 w-24 animate-pulse rounded bg-[#E4E7EC]" /> : "—"}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-[#6B7280]">{c && c.daysMin != null && c.daysMax != null ? `${c.daysMin}–${c.daysMax} days` : "—"}</td>
                  <td className="whitespace-nowrap px-2 py-2">
                    {c ? (() => { const d = dutyLabel(c.dutyTerms); return <span title={d.long} className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${DUTY_CHIP[d.tone]}`}>{d.short}</span>; })() : "—"}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{c ? usd(c.priceMinor) : "—"}</td>
                  <td className="px-2 py-2 text-right font-semibold tabular-nums text-heading">{c && goodsCents != null ? usd(fixed + c.priceMinor) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

