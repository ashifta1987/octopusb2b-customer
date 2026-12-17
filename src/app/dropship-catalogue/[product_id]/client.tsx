"use client";

import { needsPostcode, validPostcode, type TrialParcel } from "@/lib/shipping-parcel";
import { useState, useEffect, useId } from "react";
import { DUTY_CHIP, dutyLabel } from "@/lib/duty-terms";
function usd(cents: number) {
  return `US$ ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export type LaneRow = {
  key: string;
  label: string;
  landedCents: number | null;
  productCents: number | null;
  processingCents: number | null;
  shippingCents: number | null;
  daysMin: number | null;
  daysMax: number | null;
  handlingDaysMin: number | null;
  handlingDaysMax: number | null;
  dutyPaid: boolean;
  cheapest: boolean;
  fastest: boolean;
};

function transitLabel(r: LaneRow) {
  if (r.daysMin == null || r.daysMax == null) return "—";
  return `${r.daysMin} to ${r.daysMax} days`;
}

function doorLabel(r: LaneRow) {
  if (r.daysMin == null || r.daysMax == null) return null;
  const lo = r.daysMin + (r.handlingDaysMin ?? 0);
  const hi = r.daysMax + (r.handlingDaysMax ?? 0);
  return `${lo} to ${hi} days`;
}

/**
 * Lane chooser plus margin preview, together because the margin has to follow
 * the lane the merchant picked. Cheapest lane is selected on load, which is
 * what every other catalogue does; the merchant can override.
 */
export function LandedPanel({ lanes, countryLabel }: { lanes: LaneRow[]; countryLabel: string }) {
  const initial = lanes.find((l) => l.cheapest)?.key ?? lanes[0]?.key ?? "";
  const [picked, setPicked] = useState(initial);
  const [raw, setRaw] = useState("");
  const lane = lanes.find((l) => l.key === picked) ?? lanes[0];

  const retail = /^\d+(?:[.,]\d{0,2})?$/.test(raw.trim()) ? Math.round(Number(raw.trim().replace(",", ".")) * 100) : NaN;
  const validRetail = Number.isSafeInteger(retail) && retail > 0;
  const landed = lane?.landedCents ?? null;
  const margin = validRetail && landed != null ? retail - landed : null;
  const marginPct = margin != null && validRetail ? Math.round((margin / retail) * 100) : null;
  const noHandling = lanes.some((l) => l.handlingDaysMin == null);

  // Suggested price points so the merchant has a starting point: 2× and 3× landed.
  const suggestions = landed != null ? [2, 2.5, 3].map((m) => Math.ceil((landed * m) / 100) * 100) : [];

  if (lanes.length === 0) return null;

  const tone =
    margin == null ? "neutral" : margin < 0 ? "loss" : (marginPct ?? 0) < 20 ? "thin" : (marginPct ?? 0) < 40 ? "ok" : "good";
  const toneText = { neutral: "text-heading", loss: "text-[#B91C1C]", thin: "text-[#B45309]", ok: "text-heading", good: "text-[#047857]" }[tone];
  const toneBar = { neutral: "bg-[#CBD2DC]", loss: "bg-[#DC2626]", thin: "bg-[#F59E0B]", ok: "bg-[#2563EB]", good: "bg-[#059669]" }[tone];
  const toneLabel = { neutral: "Enter a price to see your margin", loss: "Below landed cost", thin: "Thin margin", ok: "Healthy margin", good: "Strong margin" }[tone];

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label={`Shipping lanes to ${countryLabel}`} className="grid gap-2">
        {lanes.map((l) => {
          const on = l.key === picked;
          return (
            <label
              key={l.key}
              className={`group relative flex cursor-pointer items-stretch gap-3 rounded-card border p-3 transition-shadow ${
                on ? "border-[#102e54] bg-white shadow-[0_0_0_3px_#E3ECF8]" : "border-line bg-white hover:border-[#9FB0CC]"
              }`}
            >
              <input
                type="radio"
                name="lane"
                value={l.key}
                checked={on}
                onChange={() => setPicked(l.key)}
                className="sr-only"
              />
              <span
                aria-hidden
                className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                  on ? "border-[#102e54]" : "border-[#CBD2DC] group-hover:border-[#9FB0CC]"
                }`}
              >
                {on && <span className="h-2 w-2 rounded-full bg-[#102e54]" />}
              </span>

              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[14px] font-semibold text-heading">{l.label}</span>
                  {l.cheapest && lanes.length > 1 && <Tag tone="green">Cheapest</Tag>}
                  {l.fastest && lanes.length > 1 && <Tag tone="blue">Fastest</Tag>}
                  {l.dutyPaid && <Tag tone="violet">Duty paid</Tag>}
                </span>
                <span className="mt-2 grid max-w-[360px] grid-cols-3 gap-2 text-[12px] text-[#6B7280]">
                  <span className="min-w-0"><span className="block text-[10px] uppercase tracking-wide">Goods</span><b className="font-semibold text-heading tabular-nums">{l.productCents != null ? usd(l.productCents) : "—"}</b></span>
                  <span className="min-w-0"><span className="block text-[10px] uppercase tracking-wide">Processing</span><b className="font-semibold text-heading tabular-nums">{l.processingCents != null ? usd(l.processingCents) : "—"}</b></span>
                  <span className="min-w-0"><span className="block text-[10px] uppercase tracking-wide">Shipping</span><b className="font-semibold text-heading tabular-nums">{l.shippingCents != null ? usd(l.shippingCents) : "—"}</b></span>
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6B7280]">
                  <span className="inline-flex items-center gap-1">
                    <ClockIcon /> Transit {transitLabel(l)}
                  </span>
                  {l.handlingDaysMin != null && l.handlingDaysMax != null ? (
                    <>
                      <span>Dispatch {l.handlingDaysMin} to {l.handlingDaysMax} days</span>
                      <span className="font-semibold text-heading">At the door {doorLabel(l)}</span>
                    </>
                  ) : (
                    <span>after dispatch</span>
                  )}
                </span>
              </span>

              <span className="flex shrink-0 flex-col items-end justify-center text-right">
                <span className="text-[19px] font-bold leading-6 text-heading tabular-nums">
                  {l.landedCents != null ? usd(l.landedCents) : "—"}
                </span>
                <span className="text-[11px] text-[#6B7280]">landed · per piece</span>
              </span>
            </label>
          );
        })}
      </div>

      {noHandling && (
        <p className="text-[12px] text-[#6B7280]">
          Transit is carrier time after the parcel leaves Foshan. Warehouse dispatch time is not in these figures yet,
          so add your own packing days before you quote a date to a buyer.
        </p>
      )}

      {/* Profit block */}
      <div className="overflow-hidden rounded-card border border-line">
        <div className="grid @min-[560px]/workspace:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="border-b border-line bg-[#FAFBFD] p-4 @min-[560px]/workspace:border-b-0 @min-[560px]/workspace:border-r">
            <label htmlFor="rp" className="block text-[12px] font-semibold text-heading">
              Your selling price
            </label>
            <div className="mt-1.5 flex h-11 items-center rounded-control border border-[#CBD2DC] bg-white focus-within:border-[#102e54] focus-within:shadow-[0_0_0_3px_#E3ECF8]">
              <span className="shrink-0 whitespace-nowrap pl-3 text-[13px] font-semibold text-[#6B7280]">US$</span>
              <input
                id="rp"
                inputMode="decimal"
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                placeholder="19.00"
                className="h-full w-full min-w-0 bg-transparent px-2 text-[17px] font-bold tabular-nums text-heading outline-none placeholder:font-normal placeholder:text-[#9CA3AF]"
              />
            </div>
            {suggestions.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#6B7280]">Try</span>
                {suggestions.map((c, i) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setRaw((c / 100).toFixed(2))}
                    className="rounded-full border border-[#CBD2DC] bg-white px-2 py-0.5 text-[11px] font-semibold text-heading hover:border-[#102e54]"
                  >
                    {usd(c)} <span className="font-normal text-[#6B7280]">· {[2, 2.5, 3][i]}×</span>
                  </button>
                ))}
              </div>
            )}
            {raw.trim() && !validRetail && (
              <p role="alert" className="mt-2 text-[12px] text-red-700">Enter a positive price with up to two decimal places.</p>
            )}
          </div>

          <div aria-live="polite" className="p-4">
            <div className="text-[12px] text-[#6B7280]">
              {lane?.label} to {countryLabel} · landed {landed != null ? usd(landed) : "—"}
            </div>
            <div className={`mt-1 flex flex-wrap items-baseline gap-x-2 ${toneText}`}>
              <span className="text-[26px] font-bold leading-8 tabular-nums">{margin != null ? usd(margin) : "—"}</span>
              <span className="text-[15px] font-semibold tabular-nums">{marginPct != null ? `${marginPct}%` : ""}</span>
              <span className="text-[11px] font-normal text-[#6B7280]">profit per piece · margin</span>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#EEF1F5]">
              <div
                className={`h-full rounded-full ${toneBar}`}
                style={{ width: `${margin == null ? 0 : Math.max(4, Math.min(100, Math.max(0, marginPct ?? 0)))}%` }}
              />
            </div>
            <div className={`mt-1.5 text-[12px] font-medium ${toneText}`}>{toneLabel}</div>
            {margin != null && margin < 0 && (
              <p className="mt-1 text-[12px] text-[#B91C1C]">
                You lose {usd(Math.abs(margin))} on every piece at this price.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Tag({ tone, children }: { tone: "green" | "blue" | "violet"; children: React.ReactNode }) {
  const c = {
    green: "bg-[#ECFDF5] text-[#047857]",
    blue: "bg-[#EFF6FF] text-[#1D4ED8]",
    violet: "bg-[#F5F3FF] text-[#6D28D9]",
  }[tone];
  return <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${c}`}>{children}</span>;
}

function ClockIcon() {
  return (
    <svg aria-hidden width="12" height="12" viewBox="0 0 20 20" className="text-[#9CA3AF]">
      <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 5.5V10l3 2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}


export type Freight = { title?: string; live?: boolean; carrier: string; service: string; zone: string; grams: number; fen: number; date: string; usdCents?: number | null; fxDate?: string | null; daysMin?: number | null; daysMax?: number | null; dutyTerms?: "DDP" | "DAP" | null };

export function ShippingEstimate({ quotes: cards, goods, grams, destination, trial, manualStart = false, postcode: initialPostcode = "", processing = null }: {
  trial: TrialParcel | null; manualStart?: boolean; postcode?: string;
  /** Octopus per-piece processing fee in cents, when the product's routes tell us. */
  processing?: number | null;
  quotes: Freight[]; goods: number | null; grams: number | null; destination: string;
}) {
  const uid = useId();
  const required = !!trial && needsPostcode(trial.country);
  // Postcode comes pre-filled from the destination picker. A remembered
  // postcode lets a postcode-required market check live rates on load too.
  const [postcode, setPostcode] = useState(initialPostcode);
  const startNow = !!trial && !manualStart && (!required || validPostcode(trial.country, initialPostcode));
  const [request, setRequest] = useState<{ postcode: string } | null>(
    startNow ? { postcode: initialPostcode.trim() } : null
  );
  const [live, setLive] = useState<Freight[]>([]);
  const [checking, setChecking] = useState(!!request);
  const [notice, setNotice] = useState("");
  const quotes = live.length ? live : cards;
  const [index, setIndex] = useState(cards.length ? 0 : -1);
  // Depend on the payload, not the server component's object identity.
  const payload = trial && request ? JSON.stringify({ ...trial, postcode: request.postcode }) : null;
  const actualG = trial?.weightG;
  const [retry, refresh] = useState(0);
  useEffect(() => {
    if (!payload) return;
    const ctl = new AbortController();
    async function loadRates() {
      try {
        const res = await fetch("/api/shipping-trial", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: payload, signal: ctl.signal,
        });
        if (!res.ok) {
          if (!ctl.signal.aborted) setNotice(res.status === 403 ? "Verify your company to see live prices." :
            res.status === 429 ? "Too many checks. Wait a minute and try again." :
            res.status === 400 ? "Check the postcode and parcel details." : "Live pricing unavailable. Retry the check.");
          return;
        }
        const { options } = await res.json();
        if (ctl.signal.aborted) return;
        if (!options.length) { setNotice("No eligible live rate for this parcel and destination."); return; }
        setLive(options.map((o: {serviceName:string; serviceCode:string; priceMinor:number; daysMin?:number|null; daysMax?:number|null; dutyTerms?:string|null}) => ({
          carrier:"primary", title:o.serviceName, service:o.serviceCode, zone:"", grams:actualG, fen:0,
          usdCents:o.priceMinor, date:"Live rate", live:true,
          daysMin: Number.isInteger(o.daysMin) ? o.daysMin : null, daysMax: Number.isInteger(o.daysMax) ? o.daysMax : null,
          dutyTerms: o.dutyTerms === "DDP" || o.dutyTerms === "DAP" ? o.dutyTerms : null,
        })));
        setIndex(0);
      } catch { if (!ctl.signal.aborted) setNotice("Live prices unavailable. Retry the check."); }
      finally { if (!ctl.signal.aborted) setChecking(false); }
    }
    void loadRates();
    return () => ctl.abort();
  }, [payload, actualG, retry]);
  const [rate, setRate] = useState("");
  const [fixed, setFixed] = useState("");
  const [weight, setWeight] = useState(grams ? String(grams) : "");
  const [extras, setExtras] = useState("");
  const [sale, setSale] = useState("");
  const [fx, setFx] = useState("");
  const quote = quotes[index];
  const amount = (v: string) => /^\d{1,8}([.,]\d{1,4})?$/.test(v) ? Number(v.replace(",", ".")) : NaN;
  const g = amount(weight);
  const shipping = quote
    ? quote.usdCents ?? (amount(fx) > 0 ? Math.round(quote.fen / amount(fx)) : NaN)
    : g > 0 && (fixed || rate) ? Math.ceil(((amount(fixed || "0") + amount(rate || "0") * g / 1000) * 100) - 1e-8) : NaN;
  const processingCents = processing ?? 0;
  const total = goods == null ? NaN : goods + shipping + processingCents + Math.round(amount(extras || "0") * 100);
  const retail = Math.round(amount(sale) * 100);
  const profit = retail - total;
  const field = (label: string, value: string, set: (s:string)=>void, placeholder="0.00") => {
    const id = `${uid}-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`;
    return (
      <div className="grid gap-1 text-xs font-medium">
        <label htmlFor={id}>{label}</label>
        <input id={id} inputMode="decimal" value={value} placeholder={placeholder}
          onChange={e=>set(e.target.value)} className="h-10 min-w-0 w-full rounded-control border border-line bg-white px-3 text-sm"/>
      </div>
    );
  };
  const hasChecked = live.length > 0;
  return <div className="space-y-4 rounded-card border border-line bg-white p-4">
    <p className="text-sm font-semibold">Shipping estimate to {destination} · one piece</p>
    {trial ? <form className="flex flex-wrap items-end gap-2" onSubmit={e => {
      e.preventDefault();
      if (!validPostcode(trial.country, postcode)) { setNotice("Enter a valid destination postcode."); return; }
      setNotice(""); setLive([]); setIndex(cards.length ? 0 : -1); setChecking(true);
      setRequest({ postcode: postcode.trim() }); refresh(n => n + 1);
    }}>
      <label className="grid min-w-0 flex-1 gap-1 text-xs">Destination postcode {required ? "(required)" : "(optional)"}
        <input className="h-10 rounded-control border border-line px-2" autoComplete="postal-code" maxLength={20} name="postcode"
          value={postcode} required={required} onChange={e=>{
            setPostcode(e.target.value); setLive([]); setIndex(cards.length ? 0 : -1);
            setChecking(false); setRequest(null); setNotice("");
          }} />
      </label>
      <button type="submit" disabled={checking} className="h-10 rounded-control bg-[#153B68] px-4 text-sm font-semibold text-white disabled:opacity-60">
        {checking ? "Checking…" : hasChecked ? "Re-check with postcode" : "Check live rates"}
      </button>
    </form> : <p className="text-xs">Live pricing needs confirmed parcel measurements and eligible goods. Request a manual review before shipping.</p>}
    {checking && <p role="status" className="text-xs">Checking rates to {destination}…</p>}
    {notice && <p role="status" className="text-xs">{notice}</p>}
    <p className="text-xs">{quotes.length ? (live.length ? `Live rates for a ${quote?.grams ?? grams ?? "—"} g parcel. ` : "Rate-card estimates. ") + "The cheapest service is selected. Check service eligibility and duties before you ship." : "For a manual estimate, enter a carrier quote as a flat fee or use a per-kg rate and billable weight. This does not confirm delivery availability."}</p>
    {quotes.length > 0 && <select aria-label="Carrier service" className="w-full min-w-0 max-w-full rounded-control border border-line p-2 text-sm" value={index} onChange={e=>setIndex(Number(e.target.value))}>
      {quotes.map((q,i)=><option key={i} value={i}>{q.title??(q.service==="OCT-ECO"?"Octopus Economy":q.service==="OCT-PRI"?"Octopus Priority":"Octopus Logistics "+(i+1))}{q.zone ? " · Zone " + q.zone : ""} · {q.usdCents != null ? usd(q.usdCents) : "CNY " + (q.fen/100).toFixed(2)}{q.daysMin != null && q.daysMax != null ? ` · ${q.daysMin}–${q.daysMax} days` : ""}{q.live ? " · " + dutyLabel(q.dutyTerms).short : " · " + q.grams + " g billable · " + q.date}</option>)}
      <option value={-1}>Enter my own quote</option>
    </select>}
    <div className="grid gap-3 sm:grid-cols-2">
      {quote ? quote.usdCents != null ? (
        <div className="text-xs">Automatic shipping estimate
          <strong className="block text-lg text-heading">{usd(quote.usdCents)}</strong>
          {quote.live && (() => { const d = dutyLabel(quote.dutyTerms); return <span title={d.long} className={`mb-1 inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${DUTY_CHIP[d.tone]}`}>{d.short}</span>; })()}
          {quote.live ? "Octopus Logistics · "+quote.grams+" g parcel · live rate"+(quote.daysMin != null && quote.daysMax != null ? " · "+quote.daysMin+"–"+quote.daysMax+" days transit" : "") : quote.grams+" g billable · FX as of "+quote.fxDate}
        </div>
      ) : field("Exchange rate unavailable · CNY per US$",fx,setFx,"Enter rate") : <>
        {field("Billable weight (g)",weight,setWeight,"Weight")}
        {field("Rate per kg (US$)",rate,setRate)}
        {field("Flat shipping fee (US$)",fixed,setFixed)}
      </>}
      {field(processing != null ? "Duties and other costs (US$)" : "Processing, duties and other costs (US$)",extras,setExtras)}
      {field("Selling price (US$)",sale,setSale,"Enter price")}
    </div>
    <div aria-live="polite" className="grid gap-3 rounded-card bg-[#F1F5FB] p-3 text-xs text-heading sm:grid-cols-2">
      <span>Goods · {goods == null ? "Unavailable" : usd(goods)}</span>
      <strong>Shipping · {Number.isFinite(shipping) ? usd(shipping) : "—"}</strong>
      {processing != null && <span>Octopus processing · {usd(processing)}</span>}
      {processing != null && <span>Duties &amp; other · {usd(Math.round(amount(extras || "0") * 100) || 0)}</span>}
      <strong>Estimated cost · {Number.isFinite(total) ? usd(total) : "—"}</strong>
      <strong>Profit · {Number.isFinite(profit) && retail > 0 ? usd(profit) + " · " + (100*profit/retail).toFixed(1) + "%" : "—"}</strong>
    </div>
    <p className="text-xs">{quote ? (processing != null ? "Includes goods, Octopus processing, estimated freight and any costs entered above. " : "Includes goods, estimated freight and any additional costs entered above. ") + (quote.live ? dutyLabel(quote.dutyTerms).long + " " : "") + "This is not a booking." : "Use the carrier’s rounded billable weight when it exceeds the product weight."}</p>
  </div>;
}
