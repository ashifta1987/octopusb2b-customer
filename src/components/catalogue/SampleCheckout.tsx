"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { checkoutReturn } from "@/lib/sample-route";
import { sampleSandboxOnly } from "@/lib/sample-mode";
import { needsPostcode, validPostcode } from "@/lib/shipping-parcel";
import { SampleDemoCard } from "./SampleDemoCard";
import Link from "next/link";
import { DUTY_CHIP, dutyLabel } from "@/lib/duty-terms";
import { goToHostedPayment, type OnlineCheckout } from "@/lib/pay-online";
import { Flag } from "./DestinationPicker";

import {afterPaint,record} from "@/lib/quality";
import { validBreakdown, takePrice, type SamplePrice as Quote } from "@/lib/sample-quote-handoff";

export type SavedAddress = { id: string; label: string | null; line1: string; line2: string | null; city: string; region: string | null; postal_code: string | null; country: string; is_default: boolean };
/** Recipient and address from the merchant's last (non-cancelled) sample order. */
export type RememberedDelivery = {
  name: string; phone: string;
  /** Present only when the last order went to the same country as this one. */
  address: { line1: string; line2: string; city: string; region: string; postalCode: string } | null;
  orderNumber: string;
};

function usd(c: number) {
  return `US$ ${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

/**
 * Sample checkout: a fresh live quote for the chosen variant/qty/destination,
 * the chosen service preselected, the recipient address, and two ways to pay:
 * from the wallet, or online for this order (card / local transfer on the
 * provider's hosted page). The server recomputes every figure from the
 * quote id; an idempotency key kept in sessionStorage makes a retry safe.
 */
type PayMode = "wallet" | "online" | "sandbox";

export function SampleCheckout({ scope, productId, country, countryLabel, postcode, variant, qty, service, wallet, addresses, companyName, productHref, email, onlinePayments, verified, sandbox = false, remembered }: {
  scope: string; productId: string; country: string; countryLabel: string; postcode: string; variant: string; qty: number; service: string;
  wallet: { available: number | null; reference: string | null }; addresses: SavedAddress[]; companyName: string; productHref: string;
  email: string | null; onlinePayments: boolean; verified: boolean; sandbox?: boolean; remembered: RememberedDelivery | null;
}) {
  const [q, setQ] = useState<Quote | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [err, setErr] = useState<string>("");
  const [verification, setVerification] = useState(false);
  const [reviewed, setReviewed] = useState("");
  const [picked, setPicked] = useState(service);
  const preset = addresses.find((a) => a.country === country && a.is_default) ?? addresses.find((a) => a.country === country) ?? null;
  // Memory: the last sample order's recipient (and, for the same country, its
  // address) is filled in and shown as a card; the merchant can edit anything.
  const mem = remembered?.address ? remembered : null;
  const [addr, setAddr] = useState({
    name: remembered?.name || companyName, phone: remembered?.phone || "",
    line1: mem?.address?.line1 ?? preset?.line1 ?? "", line2: mem?.address?.line2 ?? preset?.line2 ?? "", city: mem?.address?.city ?? preset?.city ?? "",
    region: mem?.address?.region ?? preset?.region ?? "", postalCode: postcode || mem?.address?.postalCode || preset?.postal_code || "", country,
  });
  const [editing, setEditing] = useState(!mem);
  const [paying, setPaying] = useState(false);
  const [payErr, setPayErr] = useState<{ message: string; shortfall?: number; orderId?: string } | null>(null);
  const [done, setDone] = useState<{ orderNumber: string; total: number; balance: number | null } | null>(null);
  const [payMode, setPayMode] = useState<PayMode | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [testing,setTesting] = useState(false);
  const locked=useRef(false);
  const postal=addr.postalCode.trim();
  const [quotedPostal,setQuotedPostal]=useState(postal);
  useEffect(()=>{
    if (postal===quotedPostal) return;
    const delay=setTimeout(()=>setQuotedPostal(postal),500);
    return ()=>clearTimeout(delay);
  },[postal,quotedPostal]);
  useEffect(()=>{
    if (!q?.expiresAt || testing || paying) return;
    const delay=setTimeout(()=>setRefresh(n=>n+1),Math.max(1000,Date.parse(q.expiresAt)-Date.now()));
    return ()=>clearTimeout(delay);
  },[q?.expiresAt,testing,paying]);
  useEffect(() => {
    const ctl = new AbortController();
    setPhase("loading"); setQ(null); setErr(""); setVerification(false); setReviewed("");
    if (!validPostcode(country, quotedPostal)) {
      setErr(quotedPostal ? "Check the postcode for this destination." : "Enter a postcode below to see delivery options.");
      setPhase("error");
      return;
    }
    (async () => {
      try {
        await Promise.resolve();
        if (ctl.signal.aborted) return;
        const recent = refresh === 0 && takePrice({ scope, productId, service, variant, qty, country, postcode: quotedPostal });
        if (recent && validBreakdown(recent,variant,qty,country,quotedPostal)) {
          setQ(recent);
          setPicked(service);
          setPhase("ready");
          return;
        }
        const r = await fetch("/api/dropship-sample/quote", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl.signal,
          body: JSON.stringify({ product: productId, variant, qty, country, postcode:quotedPostal }),
        });
        if (ctl.signal.aborted) return;
        const j = (await r.json().catch(() => ({}))) as Quote & { error?: string };
        if (ctl.signal.aborted) return;
        if (!r.ok) {
          setVerification(j.error === "verification");
          setErr({ stock: "This quantity is unavailable. Choose fewer pieces.", unavailable: "This account or product is not eligible for sample checkout. Check your dropshipping access.", verification: "Verify your company to calculate delivery and continue to payment.", limited: "Too many price checks in a minute — try again shortly.", postcode: "A postcode is needed for this destination.", restricted: "This product cannot be quoted automatically." }[j.error ?? ""] ?? "Live prices are unavailable right now.");
          setPhase("error"); return;
        }
        const valid=validBreakdown(j,variant,qty,country,quotedPostal);
        record("mismatch",valid?0:1);
        if(!valid)throw Error("Invalid checkout quote");
        setQ(j);
        if (!j.options.some((o) => o.serviceCode === picked)) setPicked(j.options[0]?.serviceCode ?? "");
        setPhase("ready");
      } catch { if (!ctl.signal.aborted) { setErr("Live prices are unavailable right now."); setPhase("error"); } }
    })();
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, productId, service, variant, qty, country, quotedPostal, refresh]);

  const chosen = q?.options.find((o) => o.serviceCode === picked) ?? null;
  const measured=useRef(false);
  useEffect(()=>{
    if(chosen&&phase==="ready"&&!measured.current){
      measured.current=true;
      let start=0;
      try{
        const click=Number(sessionStorage.getItem("octo.checkout.start"));
        sessionStorage.removeItem("octo.checkout.start");
        if(click&&Date.now()-click<60000)start=click-performance.timeOrigin;
      }catch{}
      afterPaint("checkout",start);
    }
  },[chosen,phase]);
  const short = chosen && wallet.available != null ? Math.max(0, chosen.total - wallet.available) : 0;
  const walletCovers = !!chosen && wallet.available != null && short === 0;
  // Default to the wallet when it covers the order, otherwise to paying online.
  const mode: PayMode = sampleSandboxOnly ? "sandbox" : payMode ?? (walletCovers || !onlinePayments ? "wallet" : "online");
  const addressOk = !!(addr.name.trim() && addr.line1.trim() && addr.city.trim());
  const ready = phase==="ready" && !!q?.quoteId && !!chosen && ((sandbox && mode==="sandbox") || addressOk) &&
    postal===quotedPostal && (q.postcode ?? "")===postal && !paying;
  const canPay = ready && (mode === "online" ? onlinePayments : mode==="wallet" && walletCovers);
  // Keep wallet retry keys unchanged. Never reuse another buyer's sandbox session.
  const storageKey = mode === "sandbox"
    ? JSON.stringify(["sample-sandbox-v3",scope,productId,variant,qty,country,quotedPostal,picked,chosen?.total])
    : JSON.stringify(["sample-v2",productId,variant,qty,country,picked,mode,chosen?.total]);
  const idem = useMemo(() => {
    if (typeof window==="undefined") return "";
    const key=newKey();
    try {
      const saved=sessionStorage.getItem(storageKey);
      if(saved) return saved;
      if(mode!=="sandbox") sessionStorage.setItem(storageKey,key);
    } catch { /* Retain the same key in memory while this checkout is mounted. */ }
    return key;
  },[storageKey,mode]);
  const backToSample = "/dropship-catalogue/"+productId+"/sample/checkout?"+new URLSearchParams({
    country,variant,qty:String(qty),postcode:quotedPostal,service:chosen?.serviceCode ?? service,
  });
  const resume = checkoutReturn("/dropshipping/"+productId+"/sample/checkout", new URLSearchParams({
    country, variant, qty:String(qty), service:chosen?.serviceCode ?? service,
  }));
  const verifyHref = "/verification?"+new URLSearchParams({returnTo:resume});
  const needsVerification = !sampleSandboxOnly && (!verified || verification);
  const topUpUrl = "/wallet/top-up?"+new URLSearchParams({
    amount:(Math.max(100,payErr?.shortfall ?? short)/100).toFixed(2),returnTo:backToSample,
  });
  const pay = async () => {
    if (sampleSandboxOnly || !addressOk || mode==="sandbox" || !canPay || !q?.quoteId || !chosen || locked.current) return;
    locked.current=true;
    setPaying(true); setPayErr(null);
    let leaving = false;
    try {
      const r = await fetch("/api/dropship-sample/order", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quoteId: q.quoteId, service: chosen.serviceCode, variant, qty, idempotencyKey: idem, expectedTotal: chosen.total, payMode: mode, name: addr.name, phone: addr.phone,
          address: { line1: addr.line1, line2: addr.line2, city: addr.city, region: addr.region, postalCode: addr.postalCode, country: addr.country } }),
      });
      const j = (await r.json().catch(() => ({}))) as {
        ok?: boolean; code?: string; message?: string; order_number?: string; store_order_id?: string; payment_state?: string;
        total_cents?: number; wallet_balance_cents?: number; shortfall_cents?: number; checkout?: OnlineCheckout;
      };
      if (!j.ok) {
        setPayErr({ message: j.message ?? "Could not confirm the order. Check your order history before retrying.", shortfall: typeof j.shortfall_cents === "number" ? j.shortfall_cents : undefined });
        if (["QUOTE_EXPIRED","QUOTE_NOT_FOUND","QUOTE_MISMATCH","PRICE_CHANGED"].includes(j.code ?? "")) setRefresh(n=>n+1);
        return;
      }
      if (j.payment_state === "paid") {
        try { sessionStorage.removeItem(storageKey); } catch {}
        setDone({ orderNumber: String(j.order_number), total: Number(j.total_cents ?? chosen.total), balance: typeof j.wallet_balance_cents === "number" ? j.wallet_balance_cents : null });
        return;
      }
      if(mode==="wallet"){ setPayErr({message:"Payment is unconfirmed. Check your orders before retrying."}); return; }
      // Online: the order exists unpaid; hand over to the provider's page.
      const orderId = String(j.store_order_id);
      if (!j.checkout || !j.checkout.ok) {
        setPayErr({ message: (j.checkout && !j.checkout.ok && j.checkout.message) || "Online checkout could not be started. Nothing was charged.", orderId });
        return;
      }
      const done = new URL("/dropship-catalogue/sample/done", window.location.origin);
      done.searchParams.set("order", orderId);
      const back = new URL(window.location.href);
      leaving = true;
      await goToHostedPayment(j.checkout, { successUrl: done.toString(), cancelUrl: back.toString(), country: addr.country, email });
    } catch {
      setPayErr({ message: leaving ? "The payment page could not be opened. Open your orders to pay for this order." : "Could not reach the server. If you were charged, the order appears in your history; otherwise try again." });
    }
    finally { locked.current=false; setPaying(false); }
  };

  const field = "mt-1 h-10 w-full rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px] font-normal";

  if (done) {
    return (
      <section className="rounded-card border border-[#A7F3D0] bg-[#ECFDF5] p-5">
        <h2 className="text-[18px] font-bold text-heading">Sample ordered · {done.orderNumber}</h2>
        <p className="mt-1 text-[13px] text-heading">{usd(done.total)} paid{done.balance != null ? ` · balance now ${usd(done.balance)}` : ""}. We pick, pack and ship from Foshan; tracking appears in your orders once it leaves.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/orders" className="inline-flex h-10 items-center rounded-button bg-primary px-4 text-[13px] font-semibold text-white hover:bg-primary-hover">View orders</Link>
          <Link href={productHref} className="inline-flex h-10 items-center rounded-button border border-[#CBD2DC] bg-white px-4 text-[13px] font-semibold text-heading">Back to product</Link>
        </div>
      </section>
    );
  }

  return (
    <div className="grid gap-4 @min-[880px]/workspace:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <fieldset disabled={testing || paying} className="flex min-w-0 flex-col gap-4">
        <section className="rounded-card border border-line bg-white">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-[15px] font-bold text-heading">Delivery service · live price</h2>
            <p className="text-[12px] text-[#6B7280]">To <span className="inline-flex items-center gap-1 align-middle"><Flag code={country} /> {countryLabel}</span>{postal ? ` · postcode ${postal}` : ""}. Prices hold for 30 minutes.</p>
          </div>
          <div className="p-4">
            {phase === "loading" && <div className="space-y-2" aria-busy="true">{[0, 1].map((i) => <div key={i} className="h-16 animate-pulse rounded-card border border-line bg-[#FAFBFD]" />)}</div>}
            {phase === "error" && <p role="alert" className="text-[13px] text-[#B91C1C]">{err} {verification
              ? <Link href={verifyHref} prefetch={false} className="font-semibold underline">Verify company</Link>
              : validPostcode(country, quotedPostal) && <button type="button" onClick={()=>setRefresh(n=>n+1)} className="underline">Retry</button>}{" "}
              <Link href={productHref + "/sample?" + new URLSearchParams({country,variant,qty:String(qty)})} className="font-semibold text-primary">Edit sample</Link></p>}
            {phase === "ready" && q && q.options.length===0 && <p>No live service for this address. Try another destination.</p>}
            {phase === "ready" && q && (
              <div role="radiogroup" className="grid gap-2">
                {q.options.map((o) => {
                  const on = o.serviceCode === chosen?.serviceCode; const d = dutyLabel(o.dutyTerms);
                  return (
                    <label key={o.serviceCode} className={`flex cursor-pointer items-center gap-3 rounded-card border p-3 ${on ? "border-[#102e54] shadow-[0_0_0_3px_#E3ECF8]" : "border-line hover:border-[#9FB0CC]"}`}>
                      <input type="radio" name="service" className="sr-only" checked={on} onChange={() => setPicked(o.serviceCode)} />
                      <span aria-hidden className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#102e54]" : "border-[#CBD2DC]"}`}>{on && <span className="h-2 w-2 rounded-full bg-[#102e54]" />}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold text-heading">{o.serviceName}<span title={d.long} className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${DUTY_CHIP[d.tone]}`}>{d.short}</span></span>
                        <span className="mt-0.5 block text-[12px] text-[#6B7280]">{o.daysMin != null && o.daysMax != null ? `${o.daysMin}–${o.daysMax} days after dispatch · ` : ""}shipping {usd(o.shipping)}</span>
                      </span>
                      <span className="text-[15px] font-bold tabular-nums text-heading">{usd(o.total)}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {mode==="sandbox" ? (
          <section className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-navy">
            <h2 className="font-bold">Sandbox delivery estimate</h2>
            <p className="mt-1">{countryLabel} · No delivery address is required for a test.</p>
            <label className="mt-3 block max-w-xs font-semibold">Postcode {needsPostcode(country) ? "(required)" : "(optional)"}
              <input className={field} maxLength={20} value={addr.postalCode} onChange={e=>setAddr({...addr,postalCode:e.target.value})} />
            </label>
          </section>
        ) : (
        <section className="rounded-card border border-line bg-white">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <h2 className="text-[15px] font-bold text-heading">Deliver to</h2>
              <p className="text-[12px] text-[#6B7280]">
                {mem ? `Remembered from your last sample order (${mem.orderNumber}).` : preset ? "Prefilled from your saved company address — change anything you need." : "Where the sample should be delivered."}
              </p>
            </div>
            {mem && !editing && (
              <button type="button" onClick={() => setEditing(true)} className="inline-flex h-8 shrink-0 items-center rounded-button border border-[#CBD2DC] bg-white px-3 text-[12px] font-semibold text-heading hover:bg-[#F5F7FA]">Edit</button>
            )}
          </div>
          {mem && !editing ? (
            <address className="not-italic px-4 py-3 text-[13px] leading-5 text-heading">
              <div className="font-semibold">{addr.name}{addr.phone ? <span className="font-normal text-[#6B7280]"> · {addr.phone}</span> : null}</div>
              <div>{addr.line1}{addr.line2 ? `, ${addr.line2}` : ""}</div>
              <div>{[addr.city, addr.region, addr.postalCode].filter(Boolean).join(", ")}</div>
              <div className="flex items-center gap-1.5"><Flag code={country} /> {countryLabel}</div>
            </address>
          ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2">
            <label className="block text-[12px] font-semibold text-heading">Recipient name<input className={field} value={addr.name} onChange={(e) => setAddr({ ...addr, name: e.target.value })} autoComplete="name" required /></label>
            <label className="block text-[12px] font-semibold text-heading">Phone<input className={field} value={addr.phone} onChange={(e) => setAddr({ ...addr, phone: e.target.value })} autoComplete="tel" placeholder="For the courier" /></label>
            <label className="block text-[12px] font-semibold text-heading sm:col-span-2">Street address<input className={field} value={addr.line1} onChange={(e) => setAddr({ ...addr, line1: e.target.value })} autoComplete="address-line1" required /></label>
            <label className="block text-[12px] font-semibold text-heading sm:col-span-2">Building, floor, unit<input className={field} value={addr.line2} onChange={(e) => setAddr({ ...addr, line2: e.target.value })} autoComplete="address-line2" /></label>
            <label className="block text-[12px] font-semibold text-heading">City<input className={field} value={addr.city} onChange={(e) => setAddr({ ...addr, city: e.target.value })} autoComplete="address-level2" required /></label>
            <label className="block text-[12px] font-semibold text-heading">State / region<input className={field} value={addr.region} onChange={(e) => setAddr({ ...addr, region: e.target.value })} autoComplete="address-level1" /></label>
            <label className="block text-[12px] font-semibold text-heading">Postcode<input className={field} maxLength={20} value={addr.postalCode} onChange={(e) => setAddr({ ...addr, postalCode: e.target.value })} autoComplete="postal-code" /></label>
            <div className="block text-[12px] font-semibold text-heading">Country<div className={`${field} flex items-center gap-2 bg-[#FAFBFD]`}><Flag code={country} /> {countryLabel}</div></div>
            {mem && (
              <div className="sm:col-span-2 flex justify-end">
                <button type="button" onClick={() => setEditing(false)} disabled={!addressOk} className="inline-flex h-8 items-center rounded-button bg-primary px-3 text-[12px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50">Done</button>
              </div>
            )}
          </div>
          )}
        </section>)}
      </fieldset>

      <aside className="min-w-0 h-fit rounded-card border border-[#BFD3EE] bg-[#EEF4FC] p-3 sm:p-4 @min-[880px]/workspace:sticky @min-[880px]/workspace:top-4">
        <h2 className="text-[15px] font-bold text-heading">Order summary</h2>
        {q ? (
          <dl className="mt-2 space-y-1 text-[13px] [&_dd]:shrink-0 [&_dd]:whitespace-nowrap [&_dt]:min-w-0 [&_dt]:break-words">
            <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">{q.qty} × {q.variant.label}</dt><dd className="tabular-nums text-heading">{usd(q.goods)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">Pick & pack</dt><dd className="tabular-nums text-heading">{usd(q.processing)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">Sample processing fee</dt><dd className="tabular-nums text-heading">{usd(q.sampleFee)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">Shipping · {chosen?.serviceName ?? "—"}</dt><dd className="tabular-nums text-heading">{chosen ? usd(chosen.shipping) : "—"}</dd></div>
            {chosen && chosen.vat > 0 && <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">VAT</dt><dd className="tabular-nums text-heading">{usd(chosen.vat)}</dd></div>}
            <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-[#BFD3EE] pt-2"><dt className="font-semibold text-heading">Total</dt><dd className="text-[20px] font-bold tabular-nums text-heading">{chosen ? usd(chosen.total) : "—"}</dd></div>
          </dl>
        ) : <p className="mt-2 text-[13px] text-[#6B7280]">{phase === "loading" ? "Checking price…" : "A delivery quote is required to confirm the total."}</p>}
        {!sampleSandboxOnly && <section className="mt-4 rounded-lg border border-line bg-white p-3 text-sm">
          <h3 className="font-semibold text-heading">Business verification (KYC)</h3>
          {needsVerification ? <p className="mt-1">Complete verification before payment. Return here to confirm the delivery price.</p>
            : <p className="mt-1">Company verified</p>}
        </section>}
        {!sampleSandboxOnly && !needsVerification && <fieldset disabled={testing || paying} className="mt-3">
          <legend className="text-[12px] font-semibold uppercase tracking-wide text-[#6B7280]">Pay with</legend>
          <div className="mt-1.5 space-y-1.5">
            <label className={`flex cursor-pointer items-start gap-2.5 rounded-control border bg-white px-3 py-2.5 ${mode === "wallet" ? "border-primary ring-1 ring-primary" : "border-line"}`}>
              <input type="radio" name="pay-mode" className="mt-0.5 accent-primary" checked={mode === "wallet"} onChange={() => { setPayMode("wallet"); setPayErr(null); }} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3 text-[13px]"><span className="font-semibold text-heading">Wallet · real payment</span><span className="tabular-nums text-[#6B7280]">{wallet.available != null ? usd(wallet.available) : "—"}</span></span>
                <span className="block text-[11px] text-[#6B7280]">{short > 0 ? <span className="text-[#B45309]">Short by {usd(short)} · <Link href={topUpUrl} className="underline">top up</Link></span> : wallet.available == null ? "Balance unavailable. Check your wallet before paying." : "Your order starts when you pay from your balance."}</span>
              </span>
            </label>
            <label className={`flex items-start gap-2.5 rounded-control border bg-white px-3 py-2.5 ${!onlinePayments ? "cursor-not-allowed opacity-60" : "cursor-pointer"} ${mode === "online" ? "border-primary ring-1 ring-primary" : "border-line"}`}>
              <input type="radio" name="pay-mode" className="mt-0.5 accent-primary" checked={mode === "online"} disabled={!onlinePayments} onChange={() => { setPayMode("online"); setPayErr(null); }} />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold text-heading">Pay for this order</span>
                <span className="block text-[11px] text-[#6B7280]">{onlinePayments ? "Card or local bank transfer on a secure payment page. Order starts once the payment is confirmed." : "Online payment is unavailable for this checkout. Use your wallet or contact Support."}</span>
              </span>
            </label>
          </div>
        </fieldset>}
        {chosen && <p className="mt-2 text-[11px] text-[#6B7280]">{dutyLabel(chosen.dutyTerms).long}</p>}
        {payErr && (
          <p role="alert" className="mt-2 text-[12px] text-[#B91C1C]">
            {payErr.message}{payErr.shortfall ? ` Short by ${usd(payErr.shortfall)}.` : ""}
            {payErr.orderId && <> <Link href={`/dropship-catalogue/sample/done?order=${payErr.orderId}`} className="font-semibold underline">Pay for the order</Link>.</>}
          </p>
        )}
        {mode === "sandbox" ? (
          !sandbox ? <p className="mt-3 text-sm font-semibold text-navy">Payment testing is unavailable for this account.</p>
          : ready && q?.quoteId && chosen && reviewed === storageKey
            ? <SampleDemoCard key={storageKey} storageKey={storageKey} onBusy={setTesting}
                basket={{attempt:idem,quoteId:q.quoteId,variant,qty,country,postcode:postal,service:chosen.serviceCode,total:chosen.total}} />
            : <button type="button" disabled={!ready} onClick={() => setReviewed(storageKey)}
                className="mt-4 min-h-12 w-full rounded-lg bg-navy px-3 py-2 text-sm font-semibold text-white hover:bg-primary disabled:opacity-50">
                Continue to Airwallex sandbox →
              </button>
        ) : needsVerification ? (
          <Link href={verifyHref} prefetch={false} className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-button bg-primary px-4 text-sm font-semibold text-white">
            Continue to business verification →
          </Link>
        ) : mode === "wallet" && short > 0 ? (
          <Link href={topUpUrl} className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-button bg-primary px-4 text-[13px] font-semibold text-white hover:bg-primary-hover">Top up wallet by {usd(Math.max(100,payErr?.shortfall ?? short))} →</Link>
        ) : (
          <button type="button" onClick={pay} disabled={!canPay} className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-button bg-primary px-4 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50">
            {paying ? (mode === "online" ? "Opening payment page…" : "Placing order…") : chosen ? (mode === "online" ? `Pay ${usd(chosen.total)} online` : `Pay ${usd(chosen.total)} from wallet`) : "Pay"}
          </button>
        )}
        {mode !== "sandbox" && !needsVerification && <p className="mt-2 text-[11px] text-[#6B7280]">{mode === "online" ? "You will be taken to the payment page and brought back after paying. Once confirmed, we" : "Paid on order; we"} book the carrier and ship from Foshan. Goods are not returnable as samples.</p>}
      </aside>
    </div>
  );
}
