"use client";

import { sampleSandboxOnly } from "@/lib/sample-mode";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { DUTY_CHIP, dutyLabel } from "@/lib/duty-terms";
import { Flag } from "./DestinationPicker";

type Variant = { id: string; label: string; stock: number | null;unit?:number|null };
import {record,afterPaint} from "@/lib/quality";
import { validBreakdown, carryPrice, type SamplePrice as Quote } from "@/lib/sample-quote-handoff";


function usd(c: number) {
  return `US$ ${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Sample order form priced live: variant and quantity here, destination and
 * postcode from the bar above (URL). Every change re-quotes; the merchant picks
 * a service and sends the request with the quoted figures attached.
 */
export function SampleQuote({ scope, productId, title, variants, country, countryLabel, postcode, postcodeNeeded, initialVariant, initialService, initialQty }: {
  scope: string; productId: string; title: string; variants: Variant[]; country: string; countryLabel: string;
  postcode: string; postcodeNeeded: boolean; initialVariant?: string; initialService?: string; initialQty?: number;
}) {
  const [variant, setVariant] = useState(initialVariant && variants.some((v) => v.id === initialVariant) ? initialVariant : variants[0]?.id ?? "");
  const [qty, setQty] = useState(initialQty && [1, 2, 3].includes(initialQty) ? initialQty : 1);
  const [picked, setPicked] = useState(initialService ?? "");
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<{ phase: "idle" | "loading" | "ready" | "error"; quote?: Quote; received?: number; delivery?: boolean; error?: string }>({ phase: "idle" });

  const blocked = postcodeNeeded && !postcode;
  const body = useMemo(() => JSON.stringify({ product: productId, variant, qty, country, postcode }), [productId, variant, qty, country, postcode]);

  useEffect(() => {
    if (!variant || blocked) { setState({ phase: "idle" }); return; }
    const ctl = new AbortController();
    setState({ phase: "loading" });
    (async () => {
      try {
        const r = await fetch("/api/dropship-sample/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: ctl.signal });
        if (ctl.signal.aborted) return;
        const j = (await r.json().catch(() => ({}))) as Partial<Quote> & { error?: string };
        if (ctl.signal.aborted) return;
        if (!r.ok) {
          const msg = {
            stock: "This quantity is unavailable. Choose fewer pieces.", unavailable: "This account or product is not eligible for sample checkout. Check your dropshipping access.", verification: "Add delivery details for Personal or verify your business to get a price.",
            limited: "Too many price checks in a minute — try again shortly.",
            restricted: "This product cannot be quoted automatically (restricted goods or missing box size). Ask us and we will price it by hand.",
            postcode: "Enter a postcode for this destination.",
            company: "Samples are ordered by a single company account.",
          }[j.error ?? ""] ?? "Live prices are unavailable right now. Try again in a moment.";
          setState({ phase: "error", delivery: j.error === "verification", error: msg });
          return;
        }
        const q = j as Quote;
        const valid=validBreakdown(q,variant,qty,country,postcode);
        record("mismatch",valid?0:1);
        if(!valid)throw Error("Stale variant or total");
        setState({ phase: "ready", quote: q, received: Date.now() });
        setPicked((prev) => (q.options.some((o) => o.serviceCode === prev) ? prev : q.options[0]?.serviceCode ?? ""));
      } catch {
        if (!ctl.signal.aborted) setState({ phase: "error", error: "Live prices are unavailable right now. Try again in a moment." });
      }
    })();
    return () => ctl.abort();
  }, [body, variant, blocked, retry]);

  const q = state.quote?.country===country && state.quote.qty===qty && state.quote.variant.id===variant && (state.quote.postcode ?? "")===(postcode ?? "") ? state.quote : undefined;
  const lowest = q && q.options.length > 1 ? Math.min(...q.options.map(option => option.total)) : null;
  const amount=variants.find(v=>v.id===variant)?.unit;
  const chosen = q?.options.find((o) => o.serviceCode === picked) ?? q?.options[0] ?? null;
  const field = "h-10 w-full rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]";

  const checkoutHref = q?.quoteId && chosen
    ? `/dropshipping/${encodeURIComponent(productId)}/sample/checkout?` + new URLSearchParams({
        country, variant: q.variant.id, qty: String(q.qty), service: chosen.serviceCode, ...(q.postcode ? { postcode: q.postcode } : {}),
      }).toString()
    : null;

  return (
    <div className="sample-pricing">
      <div className="min-w-0 space-y-4">
      <div className="grid gap-3 rounded-card border border-line bg-white p-4 sm:grid-cols-2">
        <label className="block text-[12px] font-semibold text-heading">Variant
          <select className={`${field} mt-1 font-normal`} value={variant} onChange={e=>{const start=performance.now();setVariant(e.target.value);setPicked("");afterPaint("variant",start)}}>
            {variants.map((v) => <option key={v.id} value={v.id}>{v.label}{v.stock != null ? ` · ${v.stock} on hand` : ""}</option>)}
          </select>
          {amount!=null&&<span className="mt-1 block text-xs font-medium text-navy" aria-live="polite">Catalogue goods · {usd(amount)} each</span>}
        </label>
        <label className="block text-[12px] font-semibold text-heading">Quantity
          <select className={`${field} mt-1 font-normal`} value={qty} onChange={(e) => setQty(Number(e.target.value))}>
            <option value={1}>1 piece</option><option value={2}>2 pieces</option><option value={3}>3 pieces</option>
          </select>
        </label>
        <p className="text-[12px] text-[#6B7280] sm:col-span-2">
          Samples ship from Foshan to <span className="inline-flex items-center gap-1 align-middle"><Flag code={country} /> <b className="font-semibold text-heading">{countryLabel}</b></span>
          {postcode ? <> · postcode <b className="font-semibold text-heading">{postcode}</b></> : null}. Change the destination or postcode above.
        </p>
      </div>

      <section className="rounded-card border border-line bg-white">
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-[15px] font-bold text-heading">Delivery options · live prices</h2>
          <p className="text-[12px] text-[#6B7280]">Compare order totals including delivery. Select a service to review the costs.</p>
          {chosen && checkoutHref && <a href="#sample-total" className="mt-2 flex items-center justify-between gap-2 text-sm font-semibold text-primary @min-[840px]/workspace:hidden">Review total <span>{usd(chosen.total)} ↓</span></a>}
        </div>
        <div className="p-4">
          {blocked && <p className="text-[13px] text-[#B45309]">Enter a postcode above — carriers price {countryLabel} by postcode.</p>}
          {state.phase === "loading" && (
            <div className="space-y-2" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-card border border-line bg-[#FAFBFD]" />)}<p className="text-[12px] text-[#6B7280]">Checking live carrier prices…</p></div>
          )}
          {state.phase === "error" && <p role="alert" className="text-[13px] text-[#B91C1C]">{state.error} {state.delivery ? <Link className="font-semibold text-primary underline" href={"/verification?" + new URLSearchParams({returnTo: "/dropshipping/" + productId + "/sample/checkout?" + new URLSearchParams({variant, qty:String(qty), country})})}>Continue</Link> : <button type="button" onClick={() => setRetry(n => n + 1)} className="font-semibold text-primary underline">Retry pricing</button>}</p>}
          {state.phase === "ready" && q && q.options.length === 0 && <p className="text-[13px] text-[#6B7280]">No carrier service currently prices this parcel to {countryLabel}. <Link className="font-semibold text-primary" href={`/support/new?sample=${productId}`}>Ask us to quote it</Link>.</p>}
          {state.phase === "ready" && q && q.options.length > 0 && (
            <div role="radiogroup" aria-label="Delivery service" className="grid gap-2">
              {q.options.map((o) => {
                const on = (chosen?.serviceCode ?? "") === o.serviceCode;
                const d = dutyLabel(o.dutyTerms);
                return (
                  <label key={o.serviceCode} className={`flex cursor-pointer items-center gap-3 rounded-card border p-3 ${on ? "border-[#102e54] shadow-[0_0_0_3px_#E3ECF8]" : "border-line hover:border-[#9FB0CC]"}`}>
                    <input type="radio" name="service" className="sr-only" checked={on} onChange={() => setPicked(o.serviceCode)} />
                    <span aria-hidden className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#102e54]" : "border-[#CBD2DC]"}`}>{on && <span className="h-2 w-2 rounded-full bg-[#102e54]" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold text-heading">
                        {o.serviceName}
                        {o.total === lowest && <span className="rounded-full bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#047857]">Lowest total</span>}
                        <span title={d.long} className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${DUTY_CHIP[d.tone]}`}>{d.short}</span>
                      </span>
                      <span className="mt-0.5 block text-[12px] text-[#6B7280]">
                        {o.daysMin != null && o.daysMax != null ? `${o.daysMin}–${o.daysMax} days after dispatch · ` : ""}shipping {usd(o.shipping)}{o.vat ? ` · VAT ${usd(o.vat)}` : ""}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block text-[17px] font-bold tabular-nums text-heading">{usd(o.total)}</span>
                      <span className="block text-[11px] text-[#6B7280]">Total · Qty {q.qty}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </section>

      </div>
      {q && chosen && (
        <aside id="sample-total" tabIndex={-1} className="scroll-mt-4 rounded-card border border-[#BFD3EE] bg-[#EEF4FC] p-4">
          <h2 className="text-[15px] font-bold text-heading">
            {q.qty} × {q.variant.label} to {countryLabel} · {chosen.serviceName}
          </h2>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] ">
            <div><dt className="text-[#6B7280]">Goods</dt><dd className="font-semibold tabular-nums text-heading">{usd(q.goods)}</dd></div>
            <div><dt className="text-[#6B7280]">Pick & pack</dt><dd className="font-semibold tabular-nums text-heading">{usd(q.processing)}</dd></div>
            <div><dt className="text-[#6B7280]">Sample fee</dt><dd className="font-semibold tabular-nums text-heading">{usd(q.sampleFee)}</dd></div>
            <div><dt className="text-[#6B7280]">Shipping</dt><dd className="font-semibold tabular-nums text-heading">{usd(chosen.shipping)}</dd></div>
            {!!chosen.vat && <div><dt className="text-slate-600">VAT</dt><dd className="font-semibold">{usd(chosen.vat)}</dd></div>}
            <div className="col-span-2 mt-2 flex flex-wrap justify-between gap-2 border-t border-blue-200 pt-2" aria-live="polite"><dt className="text-heading">{chosen.vat ? "Total incl. VAT" : "Total"}</dt><dd className="text-[17px] font-bold tabular-nums text-heading">{usd(chosen.total)}</dd></div>
          </dl>
          <p className="mt-2 text-[12px] text-[#6B7280]">{dutyLabel(chosen.dutyTerms).long} We check the price again before payment.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {checkoutHref && <Link prefetch={false} href={checkoutHref} onClick={() => {try{sessionStorage.setItem("octo.checkout.start",String(Date.now()))}catch{} carryPrice({ scope, productId, service: chosen.serviceCode }, q, state.received ?? 0)}} className="inline-flex min-h-12 w-full items-center justify-center rounded-button bg-primary px-4 text-[13px] font-semibold text-white hover:bg-primary-hover">Continue to checkout</Link>}
            <span className="text-[12px] text-[#6B7280]">{sampleSandboxOnly ? "Airwallex test only. No charge or shipment." : "Check your address and total before paying."}</span>
          </div>
        </aside>
      )}
    </div>
  );
}
