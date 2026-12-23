"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { checkoutReturn } from "@/lib/sample-route";
import { sampleSandboxOnly } from "@/lib/sample-mode";
import { formatPostal } from "@/lib/postal-memory";
import { SampleDemoCard } from "./SampleDemoCard";
import Link from "next/link";
import { DUTY_CHIP, dutyLabel } from "@/lib/duty-terms";
import { goToHostedPayment, type OnlineCheckout } from "@/lib/pay-online";
import { Flag } from "@/components/country";
import { countryName } from "@/app/verification/countries";

import {afterPaint,record} from "@/lib/quality";
import { validBreakdown, takePrice, type SamplePrice as Quote } from "@/lib/sample-quote-handoff";

import {DeliveryCard,DeliverySummary} from "@/components/Delivery";
import {initialDelivery,complete,deliveryPostal,type Book,type Delivery} from "@/lib/delivery";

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

export function SampleCheckout({ scope, productId, country: initialCountry, countryLabel: initialLabel, postcode, variant, qty, service, wallet, book, productHref, email, onlinePayments, verified, sandbox = false }: {
  scope: string; productId: string; country: string; countryLabel: string; postcode: string; variant: string; qty: number; service: string;
  wallet: { available: number | null; reference: string | null }; book: Book; productHref: string;
  email: string | null; onlinePayments: boolean; verified: boolean; sandbox?: boolean;
}) {
  const [quote, setQ] = useState<Quote | null>(null);
  const [quotePhase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [err, setErr] = useState<string>("");
  const [verification, setVerification] = useState(false);
  const [reviewed, setReviewed] = useState("");
  const [picked, setPicked] = useState(service);
  const [addr,setAddr]=useState(initialDelivery(book,initialCountry,postcode));
  const [confirmed,setConfirmed]=useState(false);
  const country = addr.country;
  const countryLabel = country === initialCountry ? initialLabel : countryName(country);
  const [paying, setPaying] = useState(false);
  const [payErr, setPayErr] = useState<{ message: string; shortfall?: number; orderId?: string } | null>(null);
  const [done, setDone] = useState<{ orderNumber: string; total: number; balance: number | null } | null>(null);
  const [payMode, setPayMode] = useState<PayMode | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [receipt, setReceipt] = useState<{
    ref: string; issued: string; product: string; total: number; destination: string; service: string; lines: [string, number][];
  } | null>(null);
  const receiptHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!receipt) return;
    receiptHeading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [receipt]);
  const [testing,setTesting] = useState(false);
  const locked=useRef(false);
  const postal=formatPostal(country,addr.postalCode);
  const [quotedPostal,setQuotedPostal]=useState(postal);
  function changeAddress(next:Delivery) {
    setConfirmed(false);
    setReviewed("");
    setPayErr(null);
    if(next.country!==country || formatPostal(next.country,next.postalCode)!==postal){
      setQ(null);
      setPhase("loading");
      if(next.country!==country){
        setPicked("");
        setQuotedPostal(formatPostal(next.country,next.postalCode));
      }
      setRefresh(n=>n+1);
    }
    setAddr(next);
  }
  // Do not show the previous destination's prices while a postcode edit settles.
  const q = quote?.country === country && postal === quotedPostal && (quote.postcode ?? "") === postal ? quote : null;
  const phase = postal === quotedPostal ? quotePhase : "loading";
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
    if (postal!==quotedPostal) return;
    if (!deliveryPostal(country, quotedPostal)) {
      setErr(quotedPostal ? "Check the postcode for this destination." : "Enter a postcode to see delivery options.");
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
          setErr({ stock: "This quantity is unavailable. Choose fewer pieces.", unavailable: "This account or product is not eligible for sample checkout. Check your dropshipping access.", verification: "Add delivery details for Personal or verify your business.", limited: "Too many price checks in a minute — try again shortly.", postcode: "A postcode is needed for this destination.", restricted: "This product cannot be quoted automatically." }[j.error ?? ""] ?? "Live prices are unavailable right now.");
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
  }, [scope, productId, service, variant, qty, country, quotedPostal, postal, refresh]);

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
  const addressOk = complete(addr);
  const deliveryReady = confirmed && addressOk && (mode !== "sandbox" || sandbox);
  const ready = phase==="ready" && !!q?.quoteId && !!chosen && deliveryReady &&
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
  const editSample = productHref + "/sample?" + new URLSearchParams({
    country, variant, qty: String(qty), ...(postal ? { postcode: postal } : {}),
    ...(chosen ? { service: chosen.serviceCode } : {}),
  });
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
          address: { line1: addr.line1, line2: addr.line2, city: addr.city, region: addr.region, postalCode: postal, country: addr.country } }),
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
      setPayErr({ message: leaving ? "We couldn’t open the payment page. Go to Orders to pay for this order." : "Could not reach the server. If you were charged, the order appears in your history; otherwise try again." });
    }
    finally { locked.current=false; setPaying(false); }
  };

  if (receipt) {
    return (
      <article id="sample-receipt" aria-labelledby="receipt-heading" className="mx-auto max-w-2xl break-words rounded-2xl border border-line bg-white p-4 text-sm text-navy shadow-sm sm:p-7">
        <style>{`
          body:has(#sample-receipt) #sample-checkout-intro { display:none }
          @media print {
            body:has(#sample-receipt) *:has(#sample-receipt) > :not(#sample-receipt):not(:has(#sample-receipt)),
            body:has(#sample-receipt) > :not(:has(#sample-receipt)):not(#sample-receipt),
            #sample-receipt .receipt-actions {display:none!important}
            body:has(#sample-receipt), body:has(#sample-receipt) *:has(#sample-receipt) {
              display:block!important; height:auto!important; max-height:none!important; overflow:visible!important;
              padding:0!important; margin:0!important; width:100%!important; background:white!important; position:static!important
            }
            #sample-receipt {border:0;box-shadow:none;padding:0;max-width:none;font-size:10pt;line-height:1.3}
            #sample-receipt section, #sample-receipt footer {break-inside:avoid}
          }
        `}</style>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <img src="/octopus-b2b-logo.jpg" alt="OctopusB2B" width={160} height={42} className="h-auto max-w-full" />
          <span className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-bold text-blue-900">SANDBOX · TEST INVOICE</span>
        </header>
        <div className="my-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 id="receipt-heading" tabIndex={-1} ref={receiptHeading} className="text-xl font-bold text-emerald-800 outline-none">Test payment confirmed</h1>
            <p className="mt-1">Thank you for trying OctopusB2B!</p>
          </div>
          <strong className="text-2xl tabular-nums">{usd(receipt.total)}</strong>
        </div>
        <p className="rounded-lg bg-[#EFF5FC] p-3">No money was collected. No order or shipment was created.</p>
        <section className="my-5 grid gap-4 sm:grid-cols-2 print:grid-cols-2">
          <div>
            <h2 className="font-bold">Sanford China Co., Limited</h2>
            <address className="mt-1 text-xs not-italic leading-5">Flat/Rm 12, 06/F, Hang Cheong Centre<br/>No. 138 Bedford Road, Tai Kok Tsui<br/>Kowloon, Hong Kong SAR</address>
          </div>
          <div className="min-w-0">
            <h2 className="font-bold">Airwallex test receipt</h2>
            <p className="mt-1 break-all font-mono text-xs">{receipt.ref}</p>
            <p className="mt-2 text-xs">Issued {receipt.issued} (UTC)<br/>Destination · {receipt.destination}</p>
          </div>
        </section>
        <section className="border-y border-line py-4">
          <h2 className="font-bold">{receipt.product}</h2>
          <p className="mt-1 text-xs text-[#425573]">{receipt.service}</p>
          <dl className="mt-4 space-y-2">
            {receipt.lines.map(([label, cents]) => (
              <div key={label} className="flex justify-between gap-2">
                <dt>{label}</dt><dd className="shrink-0 tabular-nums">{usd(cents)}</dd>
              </div>
            ))}
            <div className="flex justify-between border-t border-line pt-3 font-bold">
              <dt>Test total</dt><dd>{usd(receipt.total)}</dd>
            </div>
          </dl>
        </section>
        <footer className="mt-4 text-xs leading-5 text-[#354861]">
          <h2 className="font-bold text-navy">Terms and conditions</h2>
          <ol className="mt-1 list-decimal space-y-1 pl-4">
            <li>This simulation is for testing only. This document is not a tax invoice, a payment demand or proof of funds.</li>
            <li>All amounts are in USD. The quoted delivery service is illustrative. No stock is reserved and no delivery date is promised.</li>
            <li>No refund or return is needed. For help, quote the receipt number and leave out card details.</li>
          </ol>
        </footer>
        <div className="receipt-actions mt-5 flex flex-wrap gap-2 font-semibold">
          <button type="button" onClick={() => window.print()} className="min-h-11 grow rounded-lg bg-navy px-4 py-3 text-white hover:bg-primary-hover">Print or save PDF</button>
          <Link href={productHref} className="grow rounded-lg border border-line px-4 py-3 text-center">Back to product</Link>
        </div>
      </article>
    );
  }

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
    <>
    {!paying && !testing && <nav className="checkout-jump" aria-label="Checkout sections">
      <a href={!confirmed ? "#delivery-address" : !chosen ? "#delivery-service" : "#checkout-summary"}>
        {!confirmed ? "Delivery address" : !chosen ? "Check delivery" : "Review order"} ↓
      </a>
      <a href="#checkout-summary" aria-live="polite">
        {chosen ? <>Total {usd(chosen.total)}</> : "Order summary"}
      </a>
    </nav>}
    <div className="grid gap-4 @min-[880px]/workspace:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <fieldset disabled={testing || paying} className="flex min-w-0 flex-col gap-4">
        <div id="delivery-address" tabIndex={-1} className="scroll-mt-20">
          {book.personal && <Link className="inline-flex min-h-11 items-center text-sm text-primary underline" href={verifyHref}>Update saved delivery details</Link>}
          <DeliveryCard scope={scope} a={addr} book={book} change={changeAddress} confirmed={confirmed}
            confirm={v=>{setConfirmed(v);setReviewed("")}}/>
        </div>

        <section id="delivery-service" tabIndex={-1} className="rounded-card border border-line bg-white">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-[15px] font-bold text-heading">Choose your delivery service</h2>
            <p className="text-[12px] text-[#6B7280]">To <span className="inline-flex items-center gap-1 align-middle"><Flag code={country} /> {countryLabel}</span>{postal ? ` · postcode ${postal}` : ""}. Each price shows the order total with delivery.</p>
          </div>
          <div className="p-4">
            {phase === "loading" && <div className="space-y-2" aria-busy="true">{[0, 1].map((i) => <div key={i} className="h-16 animate-pulse rounded-card border border-line bg-[#FAFBFD]" />)}</div>}
            {phase === "error" && <p role="alert" className="text-[13px] text-[#B91C1C]">{err} {verification
              ? <Link href={verifyHref} prefetch={false} className="font-semibold underline">Continue</Link>
              : deliveryPostal(country, quotedPostal) && <button type="button" onClick={()=>setRefresh(n=>n+1)} className="underline">Retry</button>}{" "}
              <Link href={editSample} className="font-semibold text-primary">Edit sample</Link></p>}
            {phase === "ready" && q && q.options.length===0 && <p>No live service for this address. Try another destination.</p>}
            {phase === "ready" && q && (
              <div role="radiogroup" aria-label="Delivery service" className="grid gap-2">
                {q.options.map((o) => {
                  const on = o.serviceCode === chosen?.serviceCode; const d = dutyLabel(o.dutyTerms);
                  return (
                    <label key={o.serviceCode} className={`flex cursor-pointer items-center gap-3 rounded-card border p-3 ${on ? "border-[#102e54] shadow-[0_0_0_3px_#E3ECF8]" : "border-line hover:border-[#9FB0CC]"}`}>
                      <input type="radio" name="service" className="sr-only" checked={on} onChange={() => { setReviewed(""); setPayErr(null); setPicked(o.serviceCode); }} />
                      <span aria-hidden className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#102e54]" : "border-[#CBD2DC]"}`}>{on && <span className="h-2 w-2 rounded-full bg-[#102e54]" />}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold text-heading">{o.serviceName}<span title={d.long} className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${DUTY_CHIP[d.tone]}`}>{d.short}</span></span>
                        <span className="mt-0.5 block text-[12px] text-[#6B7280]">{o.daysMin != null && o.daysMax != null ? `${o.daysMin}–${o.daysMax} days after dispatch · ` : ""}shipping {usd(o.shipping)}</span>
                      </span>
                      <span className="service-total">{usd(o.total)}
                        <small>Order total</small>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </fieldset>

      <aside id="checkout-summary" tabIndex={-1} className="scroll-mt-4 min-w-0 h-fit rounded-card border border-[#BFD3EE] bg-[#EEF4FC] p-3 sm:p-4 @min-[880px]/workspace:sticky @min-[880px]/workspace:top-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-heading">Order summary</h2>
          {!paying && !testing && <Link href={editSample} className="text-sm font-semibold text-primary underline">Edit sample</Link>}
        </div>
        {q ? (
          <dl className="mt-2 space-y-1 text-[13px] [&_dd]:shrink-0 [&_dd]:whitespace-nowrap [&_dt]:min-w-0 [&_dt]:break-words">
            <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">Goods · Qty {q.qty}</dt><dd className="tabular-nums text-heading">{usd(q.goods)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">Pick & pack</dt><dd className="tabular-nums text-heading">{usd(q.processing)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">Sample fee</dt><dd className="tabular-nums text-heading">{usd(q.sampleFee)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">Shipping · {chosen?.serviceName ?? "—"}</dt><dd className="tabular-nums text-heading">{chosen ? usd(chosen.shipping) : "—"}</dd></div>
            {chosen && chosen.vat > 0 && <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">VAT</dt><dd className="tabular-nums text-heading">{usd(chosen.vat)}</dd></div>}
            <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-[#BFD3EE] pt-2"><dt className="font-semibold text-heading">Total</dt><dd className="text-[20px] font-bold tabular-nums text-heading">{chosen ? usd(chosen.total) : "—"}</dd></div>
          </dl>
        ) : <p className="mt-2 text-[13px] text-[#6B7280]">{phase === "loading" ? "Checking price…" : "Get a delivery quote to confirm your total."}</p>}
        <section className="mt-3 border-t border-[#BFD3EE] pt-3">
          <h3 className="mb-1 text-sm font-bold">{confirmed ? mode === "sandbox" ? `Delivery confirmed · ${countryLabel}` : "Delivery address confirmed" : "Delivery address"}</h3>
          {confirmed && mode !== "sandbox" && <DeliverySummary a={addr}/>}
          {confirmed && chosen && chosen.daysMin != null && chosen.daysMax != null && (
            <p className="mt-2 text-sm">{chosen.daysMin}–{chosen.daysMax} days after dispatch</p>
          )}
          <a href="#delivery-address" className="inline-block py-2 text-sm font-semibold text-primary underline">
            {confirmed ? "Review delivery address" : "Confirm your delivery address to continue"}
          </a>
        </section>
        {!sampleSandboxOnly && <section className="mt-4 rounded-lg border border-line bg-white p-3 text-sm">
          <h3 className="font-semibold text-heading">Account verification</h3>
          {needsVerification ? <p className="mt-1">Complete your account details before paying. Then review the delivery cost.</p>
            : <p className="mt-1">Account verified</p>}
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
                onVerified={ref => setReceipt({
                  ref, issued: new Date().toISOString().slice(0, 10), product: [q.title, q.variant.label].filter(Boolean).join(" · "), total: chosen.total, destination: countryLabel, service: chosen.serviceName,
                  lines: [
                    [`Goods · Qty ${q.qty}`, q.goods], ["Pick & pack", q.processing],
                    ["Sample fee", q.sampleFee], ["Shipping", chosen.shipping],
                    ...(chosen.vat > 0 ? [["VAT", chosen.vat] as [string, number]] : []),
                  ],
                })}
                basket={{attempt:idem,quoteId:q.quoteId,variant,qty,country,postcode:postal,service:chosen.serviceCode,total:chosen.total}} />
            : <button type="button" disabled={!ready} onClick={() => setReviewed(storageKey)}
                className="mt-4 min-h-12 w-full rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-primary disabled:opacity-50">
                Enter test card details {chosen ? `· ${usd(chosen.total)}` : ""}
              </button>
        ) : needsVerification ? (
          <Link href={verifyHref} prefetch={false} className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-button bg-primary px-4 text-sm font-semibold text-white">
            Review account details →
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
    </>
  );
}
