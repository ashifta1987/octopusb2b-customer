"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { checkoutReturn } from "@/lib/sample-route";
import { sampleSandboxOnly } from "@/lib/sample-mode";
import { destinations, needsPostcode, validPostcode } from "@/lib/shipping-parcel";
import { SampleDemoCard } from "./SampleDemoCard";
import Link from "next/link";
import { DUTY_CHIP, dutyLabel } from "@/lib/duty-terms";
import { goToHostedPayment, type OnlineCheckout } from "@/lib/pay-online";
import { CountryField, Flag } from "@/components/country";
import { countryName } from "@/app/verification/countries";

import {afterPaint,record} from "@/lib/quality";
import { validBreakdown, takePrice, type SamplePrice as Quote } from "@/lib/sample-quote-handoff";

export type SavedAddress = { id: string; label: string | null; line1: string; line2: string | null; city: string; region: string | null; postal_code: string | null; country: string; is_default: boolean };
/** Recipient and address from the merchant's last (non-cancelled) sample order. */
export type RememberedDelivery = {
  name: string; phone: string;
  /** Present only when the last order went to the same country as this one. */
  address: { line1: string; line2: string; city: string; region: string; postalCode: string } | null;
  personal?: boolean;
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

export function SampleCheckout({ scope, productId, country: initialCountry, countryLabel: initialLabel, postcode, variant, qty, service, wallet, addresses, companyName, productHref, email, onlinePayments, verified, sandbox = false, remembered }: {
  scope: string; productId: string; country: string; countryLabel: string; postcode: string; variant: string; qty: number; service: string;
  wallet: { available: number | null; reference: string | null }; addresses: SavedAddress[]; companyName: string; productHref: string;
  email: string | null; onlinePayments: boolean; verified: boolean; sandbox?: boolean; remembered: RememberedDelivery | null;
}) {
  const [quote, setQ] = useState<Quote | null>(null);
  const [quotePhase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [err, setErr] = useState<string>("");
  const [verification, setVerification] = useState(false);
  const [reviewed, setReviewed] = useState("");
  const [picked, setPicked] = useState(service);
  const preset = addresses.find((a) => a.country === initialCountry && a.is_default) ?? addresses.find((a) => a.country === initialCountry) ?? null;
  // Memory: the last sample order's recipient (and, for the same country, its
  // address) is filled in and shown as a card; the merchant can edit anything.
  const mem = !sampleSandboxOnly && remembered?.address ? remembered : null;
  const [addr, setAddr] = useState({
    name: remembered?.name || companyName, phone: remembered?.phone || "",
    line1: mem?.address?.line1 ?? preset?.line1 ?? "", line2: mem?.address?.line2 ?? preset?.line2 ?? "", city: mem?.address?.city ?? preset?.city ?? "",
    region: mem?.address?.region ?? preset?.region ?? "", postalCode: postcode || mem?.address?.postalCode || preset?.postal_code || "", country: initialCountry,
  });
  const country = addr.country;
  const countryLabel = country === initialCountry ? initialLabel : countryName(country);
  const [editing, setEditing] = useState(!mem);
  const addressForm = useRef<HTMLElement>(null);
  const editAddress = () => {
    setEditing(true);
    requestAnimationFrame(() => {
      const inputs = addressForm.current?.querySelectorAll("input");
      if (!inputs) return;
      const missing = Array.from(inputs).find(input => input.required && !input.value.trim());
      (missing ?? addressForm.current?.querySelector<HTMLInputElement>("input[aria-invalid=true]") ?? inputs[0])?.focus();
    });
  };
  const [paying, setPaying] = useState(false);
  const [payErr, setPayErr] = useState<{ message: string; shortfall?: number; orderId?: string } | null>(null);
  const [done, setDone] = useState<{ orderNumber: string; total: number; balance: number | null } | null>(null);
  const [payMode, setPayMode] = useState<PayMode | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [testing,setTesting] = useState(false);
  const locked=useRef(false);
  const postal=addr.postalCode.trim();
  const [quotedPostal,setQuotedPostal]=useState(postal);
  function changeCountry(next: string) {
    // A service and postcode belong to the old delivery lane. Never offer them on the new one.
    setReviewed("");
    setPicked("");
    setQ(null);
    setPhase("loading");
    setQuotedPostal("");
    setAddr({ ...addr, country:next, city:"", region:"", postalCode:"" });
    const url = new URL(window.location.href);
    url.searchParams.set("country", next);
    url.searchParams.delete("postcode");
    url.searchParams.delete("service");
    window.history.replaceState(null, "", url);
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
    if (!validPostcode(country, quotedPostal)) {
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
  const personalPostcode = !!mem?.personal && (country === initialCountry && !!mem.address?.postalCode || ["IN","US"].includes(country));
  const postcodeOk = validPostcode(country, postal) && (!personalPostcode || (country === "IN" ? /^[1-9][0-9]{5}$/.test(postal) : country === "US" ? /^[0-9]{5}$/.test(postal) : !!postal));
  const addressOk = (!mem?.personal || (/^[+]?[0-9 ()-]{7,30}$/.test(addr.phone.trim()) && addr.phone.replace(/\D/g,"").length >= 7 && addr.name.trim().length >= 2 && addr.line1.trim().length >= 2)) && !!(addr.name.trim() && addr.line1.trim() && addr.city.trim()) && postcodeOk;
  // The sandbox receives a destination and a quote, never recipient details.
  const deliveryReady = mode === "sandbox" ? sandbox && postcodeOk : addressOk;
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
      setPayErr({ message: leaving ? "We couldn’t open the payment page. Go to Orders to pay for this order." : "Could not reach the server. If you were charged, the order appears in your history; otherwise try again." });
    }
    finally { locked.current=false; setPaying(false); }
  };

  const field = "mt-1 min-h-11 w-full min-w-0 rounded-control border border-[#CBD2DC] bg-white px-3 py-2 text-base font-normal focus:border-primary focus:outline-none focus:ring-2 focus:ring-blue-100 sm:text-sm";
  const addressFields = [
    ["name", "Recipient name", "name", 80, true],
    ["phone", "Phone", "tel", 32, !!mem?.personal],
    ["line1", "Street address", "address-line1", 120, true],
    ["line2", "Building, floor or unit", "address-line2", 120, false],
    ["city", "City", "address-level2", 80, true],
    ["region", "State / region", "address-level1", 80, false],
    ["postalCode", "Postcode", "postal-code", 20, personalPostcode || needsPostcode(country)],
  ] as const;
  const addressSummary = (
    <address className="text-[13px] not-italic leading-5 text-heading [overflow-wrap:anywhere]">
      <div className="font-semibold">{addr.name}{addr.phone && <span className="font-normal"> · {addr.phone}</span>}</div>
      <div>{[addr.line1, addr.line2].filter(Boolean).join(", ")}</div>
      <div>{[addr.city, addr.region, postal].filter(Boolean).join(", ")}</div>
      <div className="flex items-center gap-1.5"><Flag code={country} /> {countryLabel}</div>
    </address>
  );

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
    {chosen && <a href="#checkout-summary" className="journey-note mb-3 flex flex-wrap items-center justify-between gap-2 font-semibold text-primary @min-[880px]/workspace:hidden">
      Review order <span>{usd(chosen.total)} ↓</span>
    </a>}
    <div className="grid gap-4 @min-[880px]/workspace:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <fieldset disabled={testing || paying} className="flex min-w-0 flex-col gap-4">
        <section ref={addressForm} aria-labelledby="shipping-heading" className="scroll-mt-16 rounded-card border border-line bg-white">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <h2 id="shipping-heading" className="text-[15px] font-bold text-heading">{mode === "sandbox" ? "Delivery destination" : "Shipping address"}</h2>
              <p className="text-[12px] text-[#6B7280]">
                {mode === "sandbox" ? "Check the destination for your test rate. No street address is needed."
                  : mem?.personal ? <>Saved delivery details · <Link className="text-primary underline" href={verifyHref}>Update saved address</Link></> : mem ? `Remembered from your last sample order (${mem.orderNumber}).` : preset ? "Prefilled from your saved company address — change anything you need." : "Where the sample should be delivered."}
              </p>
            </div>
            {mem && !editing && (
              <button type="button" onClick={editAddress} className="inline-flex h-8 shrink-0 items-center rounded-button border border-[#CBD2DC] bg-white px-3 text-[12px] font-semibold text-heading hover:bg-[#F5F7FA]">Edit</button>
            )}
          </div>
          {mem && !editing ? (
            <div className="px-4 py-3">{addressSummary}</div>
          ) : (
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              {addressFields.filter(([key]) => mode !== "sandbox" || key === "postalCode").map(([key, label, autocomplete, max, required]) => (
                <label key={key} className={`block min-w-0 text-[13px] font-semibold text-heading ${key === "line1" || key === "line2" ? "sm:col-span-2" : ""}`}>
                  {label}{!required && <span className="font-normal text-slate-600"> (optional)</span>}
                  <input className={`${field} scroll-mt-28`} type={key === "phone" ? "tel" : "text"}
                    autoComplete={mode === "sandbox" ? "off" : `shipping ${autocomplete}`}
                    required={required} maxLength={max} value={addr[key]}
                    aria-invalid={key === "postalCode" && postal && !postcodeOk ? true : undefined}
                    onChange={e => {
                      setReviewed("");
                      setAddr({ ...addr, [key]: e.target.value });
                    }} />
                </label>
              ))}
              <label className={`min-w-0 text-[13px] font-semibold text-heading ${mode === "sandbox" ? "order-first" : ""}`}>Country
                <span className="mt-1 block">
                  <CountryField shipping label="Country" codes={destinations} value={country} onChange={changeCountry} required/>
                </span>
              </label>
              {mem && (
                <div className="sm:col-span-2 flex justify-end">
                  <button type="button" onClick={() => setEditing(false)} disabled={!addressOk} className="inline-flex h-8 items-center rounded-button bg-primary px-3 text-[12px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50">Done</button>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="rounded-card border border-line bg-white">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-[15px] font-bold text-heading">Delivery service · live price</h2>
            <p className="text-[12px] text-[#6B7280]">To <span className="inline-flex items-center gap-1 align-middle"><Flag code={country} /> {countryLabel}</span>{postal ? ` · postcode ${postal}` : ""}. Prices hold for 30 minutes.</p>
          </div>
          <div className="p-4">
            {phase === "loading" && <div className="space-y-2" aria-busy="true">{[0, 1].map((i) => <div key={i} className="h-16 animate-pulse rounded-card border border-line bg-[#FAFBFD]" />)}</div>}
            {phase === "error" && <p role="alert" className="text-[13px] text-[#B91C1C]">{err} {verification
              ? <Link href={verifyHref} prefetch={false} className="font-semibold underline">Continue</Link>
              : validPostcode(country, quotedPostal) && <button type="button" onClick={()=>setRefresh(n=>n+1)} className="underline">Retry</button>}{" "}
              <Link href={editSample} className="font-semibold text-primary">Edit sample</Link></p>}
            {phase === "ready" && q && q.options.length===0 && <p>No live service for this address. Try another destination.</p>}
            {phase === "ready" && q && (
              <div role="radiogroup" aria-label="Delivery service" className="grid gap-2">
                {q.options.map((o) => {
                  const on = o.serviceCode === chosen?.serviceCode; const d = dutyLabel(o.dutyTerms);
                  return (
                    <label key={o.serviceCode} className={`flex cursor-pointer items-center gap-3 rounded-card border p-3 ${on ? "border-[#102e54] shadow-[0_0_0_3px_#E3ECF8]" : "border-line hover:border-[#9FB0CC]"}`}>
                      <input type="radio" name="service" className="sr-only" checked={on} onChange={() => { setReviewed(""); setPicked(o.serviceCode); }} />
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
            <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">Sample processing fee</dt><dd className="tabular-nums text-heading">{usd(q.sampleFee)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">Shipping · {chosen?.serviceName ?? "—"}</dt><dd className="tabular-nums text-heading">{chosen ? usd(chosen.shipping) : "—"}</dd></div>
            {chosen && chosen.vat > 0 && <div className="flex justify-between gap-3"><dt className="text-[#6B7280]">VAT</dt><dd className="tabular-nums text-heading">{usd(chosen.vat)}</dd></div>}
            <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-[#BFD3EE] pt-2"><dt className="font-semibold text-heading">Total</dt><dd className="text-[20px] font-bold tabular-nums text-heading">{chosen ? usd(chosen.total) : "—"}</dd></div>
          </dl>
        ) : <p className="mt-2 text-[13px] text-[#6B7280]">{phase === "loading" ? "Checking price…" : "Get a delivery quote to confirm your total."}</p>}
        {mode === "sandbox" ? (
          <p className="mt-3 border-t border-[#BFD3EE] pt-3 text-sm">
            Test destination · {countryLabel} {postal}
          </p>
        ) : <section className="mt-3 border-t border-[#BFD3EE] pt-3">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold text-heading">Ship to</h3>
            <button type="button" onClick={editAddress} disabled={testing || paying}
              className="min-h-8 text-[13px] font-semibold text-primary underline underline-offset-2 disabled:opacity-50">
              {addressOk ? "Edit address" : "Complete address"}
            </button>
          </div>
          {addressOk ? addressSummary : (
            <p className="text-[13px] text-slate-600">
              {!postcodeOk ? "Enter a valid postcode for this destination." : "Enter the recipient name, street address and city to continue."}
            </p>
          )}
        </section>}
        {!sampleSandboxOnly && <section className="mt-4 rounded-lg border border-line bg-white p-3 text-sm">
          <h3 className="font-semibold text-heading">Business verification (KYC)</h3>
          {needsVerification ? <p className="mt-1">Verify your business before paying. Then return here to confirm the delivery cost.</p>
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
                basket={{attempt:idem,quoteId:q.quoteId,variant,qty,country,postcode:postal,service:chosen.serviceCode,total:chosen.total}} />
            : <button type="button" disabled={!ready} onClick={() => setReviewed(storageKey)}
                className="mt-4 min-h-12 w-full rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-primary disabled:opacity-50">
                Continue to Airwallex sandbox {chosen ? `· ${usd(chosen.total)}` : ""}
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
    </>
  );
}
