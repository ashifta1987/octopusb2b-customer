"use client";

import { needsPostcode, validPostcode, type TrialParcel } from "@/lib/shipping-parcel";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, useEffect } from "react";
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

  if (lanes.length === 0) return null;

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label={`Shipping lanes to ${countryLabel}`} className="space-y-2">
        {lanes.map((l) => {
          const on = l.key === picked;
          return (
            <label
              key={l.key}
              className={`flex cursor-pointer items-start gap-3 rounded-card border p-3 transition-colors ${
                on ? "border-primary bg-[#F5F8FF]" : "border-line bg-white hover:border-[#9FB0CC]"
              }`}
            >
              <input
                type="radio"
                name="lane"
                value={l.key}
                checked={on}
                onChange={() => setPicked(l.key)}
                className="mt-1 h-4 w-4 accent-[#1D4ED8]"
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[13px] font-semibold text-heading">{l.label}</span>
                  {l.cheapest && lanes.length > 1 && (
                    <span className="rounded-full bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#047857]">
                      Cheapest
                    </span>
                  )}
                  {l.fastest && lanes.length > 1 && (
                    <span className="rounded-full bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#1D4ED8]">
                      Fastest
                    </span>
                  )}
                  {l.dutyPaid && (
                    <span className="rounded-full bg-[#F5F3FF] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#6D28D9]">
                      Duty paid
                    </span>
                  )}
                </span>
                <span className="mt-1 block text-[12px] text-[#6B7280]">
                  Goods {l.productCents != null ? usd(l.productCents) : "—"} · processing{" "}
                  {l.processingCents != null ? usd(l.processingCents) : "—"} · shipping{" "}
                  {l.shippingCents != null ? usd(l.shippingCents) : "—"}
                </span>
                <span className="mt-0.5 block text-[12px] text-[#6B7280]">
                  Transit {transitLabel(l)}
                  {l.handlingDaysMin != null && l.handlingDaysMax != null
                    ? ` · dispatch ${l.handlingDaysMin} to ${l.handlingDaysMax} days · at the door ${doorLabel(l)}`
                    : " after dispatch"}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-[17px] font-bold text-heading tabular-nums">
                  {l.landedCents != null ? usd(l.landedCents) : "—"}
                </span>
                <span className="block text-[11px] text-[#6B7280]">landed, per piece</span>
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

      <div className="rounded-card border border-line bg-[#FAFBFD] p-3">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="rp" className="block text-[11px] text-[#6B7280]">
              Your retail price (US$)
            </label>
            <input
              id="rp"
              inputMode="decimal"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              placeholder="19.00"
              className="mt-1 h-9 w-32 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px] tabular-nums"
            />
          </div>
          <div aria-live="polite" className="min-w-0 flex-1 text-[13px]">
            <div className="text-[#6B7280]">
              {lane?.label} to {countryLabel}, landed {landed != null ? usd(landed) : "—"}
            </div>
            <div
              className={`text-[17px] font-bold tabular-nums ${
                margin != null && margin < 0 ? "text-[#B91C1C]" : "text-heading"
              }`}
            >
              {margin != null ? `${usd(margin)} · ${marginPct}%` : "—"}
              <span className="ml-1.5 text-[11px] font-normal text-[#6B7280]">profit per piece · margin</span>
            </div>
          </div>
        </div>
        {raw.trim() && !validRetail && <p role="alert" className="mt-2 text-xs text-red-700">Enter a positive price with up to two decimal places.</p>}
        {margin != null && margin < 0 && (
          <p className="mt-2 text-[12px] text-[#B91C1C]">
            This retail price is below landed cost. You lose {usd(Math.abs(margin))} on every piece.
          </p>
        )}
      </div>
    </div>
  );
}


/**
 * Destination picker. Changing the select navigates straight away, so there is
 * no second click on a "Show" button. Markets the product cannot reach yet are
 * still listed and labelled, so the merchant sees every market on their
 * account rather than only the served ones.
 */
export function CountryPicker({
  current,
  options,
}: {
  current: string;
  options: { country: string; label: string; hasRoutes: boolean }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <label htmlFor="pc" className="text-[12px] font-semibold text-heading">
        Ship to
      </label>
      <select
        id="pc"
        name="country"
        value={current}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          startTransition(() => router.replace(`${pathname}?country=${encodeURIComponent(next)}`, { scroll: false }));
        }}
        className="h-10 min-w-0 max-w-full flex-1 rounded-control border border-[#CBD2DC] bg-white px-2 text-[13px] disabled:opacity-60"
      >
        {options.map((o) => (
          <option key={o.country} value={o.country}>
            {o.label}
            {o.hasRoutes ? "" : " — estimate"}
          </option>
        ))}
      </select>
      <span aria-live="polite" className="text-[12px] text-[#6B7280]">
        {pending ? "Loading…" : ""}
      </span>
    </div>
  );
}

export type Freight = { title?: string; live?: boolean; carrier: string; service: string; zone: string; grams: number; fen: number; date: string; usdCents?: number | null; fxDate?: string | null };

export function ShippingEstimate({ quotes: cards, goods, grams, destination, trial, manualStart = false }: {
  trial: TrialParcel | null; manualStart?: boolean;
  quotes: Freight[]; goods: number | null; grams: number | null; destination: string;
}) {
  const required = !!trial && needsPostcode(trial.country);
  const [postcode, setPostcode] = useState("");
  const [request, setRequest] = useState<{ postcode: string } | null>(
    trial && !required && !manualStart ? { postcode: "" } : null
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
        setLive(options.map((o: {serviceName:string; serviceCode:string; priceMinor:number}) => ({
          carrier:"primary", title:o.serviceName, service:o.serviceCode, zone:"", grams:actualG, fen:0,
          usdCents:o.priceMinor, date:"Live API", live:true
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
  const total = goods == null ? NaN : goods + shipping + Math.round(amount(extras || "0") * 100);
  const retail = Math.round(amount(sale) * 100);
  const profit = retail - total;
  const field = (label: string, value: string, set: (s:string)=>void, placeholder="0.00") => (
    <label className="grid gap-1 text-xs font-medium">{label}
      <input inputMode="decimal" value={value} placeholder={placeholder}
        onChange={e=>set(e.target.value)} className="h-10 min-w-0 w-full rounded-control border border-line bg-white px-3 text-sm"/>
    </label>
  );
  return <div className="space-y-4 rounded-card border border-line bg-white p-4">
    <p className="text-sm font-semibold">Shipping estimate to {destination} · one piece</p>
    {trial ? <form className="flex flex-wrap items-end gap-2" onSubmit={e => {
      e.preventDefault();
      if (!validPostcode(trial.country, postcode)) { setNotice("Enter a valid destination postcode."); return; }
      setNotice(""); setLive([]); setIndex(cards.length ? 0 : -1); setChecking(true);
      setRequest({ postcode: postcode.trim() }); refresh(n => n + 1);
    }}>
      <label className="grid min-w-0 flex-1 gap-1 text-xs">Destination postcode {required ? "(required)" : "(optional)"}
        <input className="h-10 rounded-control border border-line px-2" autoComplete="postal-code" maxLength={20}
          value={postcode} required={required} onChange={e=>{
            setPostcode(e.target.value); setLive([]); setIndex(cards.length ? 0 : -1);
            setChecking(false); setRequest(null); setNotice("");
          }} />
      </label>
      <button type="submit" disabled={checking} className="h-10 rounded-control bg-[#153B68] px-4 text-sm font-semibold text-white disabled:opacity-60">
        {checking ? "Checking…" : "Check live rates"}
      </button>
    </form> : <p className="text-xs">Live pricing needs confirmed parcel measurements and eligible goods. Request a manual review before shipping.</p>}
    {checking && <p role="status" className="text-xs">Checking rates to {destination}…</p>}
    {notice && <p role="status" className="text-xs">{notice}</p>}
    <p className="text-xs">{quotes.length ? (live.length ? "Live selling rates. " : "Reviewed rate card estimates. ") + "Lowest estimated shipping selected initially. Check the delivery zone, service eligibility and duties before shipping." : "For a manual estimate, enter a carrier quote as a flat fee or use a per-kg rate and billable weight. This does not confirm delivery availability."}</p>
    {quotes.length > 0 && <select aria-label="Carrier service" className="w-full min-w-0 max-w-full rounded-control border border-line p-2 text-sm" value={index} onChange={e=>setIndex(Number(e.target.value))}>
      {quotes.map((q,i)=><option key={i} value={i}>{q.title??(q.service==="OCT-ECO"?"Octopus Economy":q.service==="OCT-PRI"?"Octopus Priority":"Octopus Logistics "+(i+1))}{q.zone ? " · Zone " + q.zone : ""} · {q.grams} g {q.live ? "actual" : "billable"} · {q.usdCents != null ? usd(q.usdCents) : "CNY " + (q.fen/100).toFixed(2)} · {q.date}</option>)}
      <option value={-1}>Enter my own quote</option>
    </select>}
    <div className="grid gap-3 sm:grid-cols-2">
      {quote ? quote.usdCents != null ? (
        <div className="text-xs">Automatic shipping estimate
          <strong className="block text-lg text-heading">{usd(quote.usdCents)}</strong>
          {quote.live ? "Octopus Logistics · "+quote.grams+" g parcel · rates cached up to 5 minutes" : quote.grams+" g billable · FX as of "+quote.fxDate}
        </div>
      ) : field("Exchange rate unavailable · CNY per US$",fx,setFx,"Enter rate") : <>
        {field("Billable weight (g)",weight,setWeight,"Weight")}
        {field("Rate per kg (US$)",rate,setRate)}
        {field("Flat shipping fee (US$)",fixed,setFixed)}
      </>}
      {field("Processing, duties and other costs (US$)",extras,setExtras)}
      {field("Selling price (US$)",sale,setSale,"Enter price")}
    </div>
    <div aria-live="polite" className="grid gap-3 rounded-card bg-[#F1F5FB] p-3 text-xs text-heading sm:grid-cols-2">
      <span>Goods · {goods == null ? "Unavailable" : usd(goods)}</span>
      <strong>Shipping · {Number.isFinite(shipping) ? usd(shipping) : "—"}</strong>
      <strong>Estimated cost · {Number.isFinite(total) ? usd(total) : "—"}</strong>
      <strong>Profit · {Number.isFinite(profit) && retail > 0 ? usd(profit) + " · " + (100*profit/retail).toFixed(1) + "%" : "—"}</strong>
    </div>
    <p className="text-xs">{quote ? "Includes goods, estimated freight and any additional costs entered above. This is not a booking." : "Use the carrier’s rounded billable weight when it exceeds the product weight."}</p>
  </div>;
}
