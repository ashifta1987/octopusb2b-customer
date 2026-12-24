"use client";

import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { saveDraft } from "@/app/dropship/store-builder/actions";
import { Card } from "@/components/detail";
import { Chip, buttonClass } from "@/components/catalogue/parts";
import { DestinationPicker, type DestinationOption } from "@/components/catalogue/DestinationPicker";
import { LiveRatesProvider, RatesContext, type LiveItem } from "@/components/catalogue/LiveRates";
import { hundredths } from "@/components/catalogue/margin";
import { Photo } from "@/components/catalogue/Photo";
import { ShopifyPanel } from "@/components/store-builder/ShopifyPanel";
import { cardTitle } from "@/lib/catalogue-copy";
import { usd } from "@/lib/dropship";
import { aiBrief, priceForMargin, priceProduct, reviewStore, type Draft, type Shipping, type ShippingMap, type StoreProduct } from "@/lib/store-builder";

const STEPS = ["Choose products", "Set margin and price", "Build your store"];
const ASSISTANTS = [["ChatGPT", "https://chatgpt.com/"], ["Claude", "https://claude.ai/new"], ["Gemini", "https://gemini.google.com/app"], ["Grok", "https://grok.com/"]];
/** A margin the merchant typed, in basis points. NaN when it is not from 1 to 90%. */
const marginOf = (s: string) => { const n = hundredths(s); return n >= 100 && n <= 9000 ? n : NaN; };
const INPUT = "mt-1 min-h-11 w-full rounded-control border border-[#CBD2DC] bg-white px-3 text-[15px]";
const disabled = " disabled:cursor-not-allowed disabled:opacity-50";
const primary = buttonClass.primary + " min-h-11" + disabled;
const secondary = buttonClass.secondary + " min-h-11" + disabled;

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | false; children: React.ReactNode }) {
  return <label className="block text-[13px] font-semibold">{label}{children}
    {error ? <span role="alert" className="mt-1 block font-normal text-red-700">{error}</span> : hint && <span className="mt-1 block font-normal text-slate-600">{hint}</span>}
  </label>;
}

function Thumb({ p, size }: { p: StoreProduct; size: string }) {
  return <span className={"grid shrink-0 place-items-center overflow-hidden rounded-control border border-line bg-[#f3f7fc] [&_img]:h-full [&_img]:w-full [&_img]:object-contain " + size}><Photo src={p.image ?? ""} alt="" /></span>;
}

function PriceCard({ p, draft, shipping, checking, countryLabel, set }: {
  p: StoreProduct; draft: Draft; shipping: ShippingMap; checking: boolean; countryLabel: string; set: (cents: number | null) => void;
}) {
  const r = priceProduct(p, draft, shipping);
  const [text, setText] = useState(r.price ? (r.price / 100).toFixed(2) : "");
  const invalid = text.trim() !== "" && !(hundredths(text) > 0);
  const type = (s: string) => { setText(s); const c = hundredths(s); set(c > 0 ? c : null); };
  // The typed margin shows while it is being edited. Otherwise the field follows the price.
  const [margin, setMargin] = useState<string | null>(null);
  const marginBad = margin != null && margin.trim() !== "" && !marginOf(margin);
  const typeMargin = (s: string) => {
    setMargin(s);
    const price = r.cost == null || !marginOf(s) ? null : priceForMargin(r.cost, draft.feeBp, marginOf(s));
    if (price) type((price / 100).toFixed(2));
  };
  const ship = shipping.get(p.id);
  const missing = checking ? "Checking…" : "Not known";
  return (
    <article data-testid={"price-" + p.id} className="rounded-card border border-line bg-white p-4">
      <div className="flex items-center gap-3"><Thumb p={p} size="h-14 w-14" /><h2 className="min-w-0 text-[15px] font-bold">{p.title}</h2></div>
      <div className="mt-4 grid gap-5 @min-[760px]/workspace:grid-cols-[1fr_220px_190px]">
        <dl className="grid max-w-[380px] grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 self-start text-[14px] [&_dd]:text-end [&_dt]:text-slate-600">
          <dt>Product</dt><dd>{usd(p.goodsCents)}</dd>
          <dt>Pick and pack</dt><dd>{usd(p.handlingCents)}</dd>
          <dt>Delivery to {countryLabel}</dt><dd>{ship ? usd(ship.cents) : missing}</dd>
          <dt className="border-t border-line pt-1.5 font-bold !text-heading">Your cost per piece</dt><dd className="border-t border-line pt-1.5 font-bold">{r.cost == null ? missing : usd(r.cost)}</dd>
        </dl>
        {r.cost == null ? <p className="text-[14px] text-slate-600 @min-[760px]/workspace:col-span-2">{checking ? "Checking the live delivery price…" : "You can price this once the delivery cost to " + countryLabel + " is known. It stays off your store until then."}</p> : <>
          <div>
            <Field label="Margin (%)" error={marginBad && "Enter a margin from 1 to 90."}>
              <input className={INPUT} inputMode="decimal" value={margin ?? (r.marginBp != null && r.profit! > 0 ? String(Math.round(r.marginBp / 10) / 10) : "")} aria-invalid={marginBad} onChange={e => typeMargin(e.target.value)} onBlur={() => setMargin(null)} />
            </Field>
            <div className="h-3" />
            <Field label="Selling price (US$)" error={invalid && "Enter an amount such as 14.99."}>
              <input className={INPUT} inputMode="decimal" value={text} aria-invalid={invalid} onChange={e => { setMargin(null); type(e.target.value); }} />
            </Field>
            {r.suggested != null && r.price !== r.suggested && <button type="button" className="mt-1 min-h-10 text-[13px] font-semibold text-[#275dab] underline underline-offset-4" onClick={() => type((r.suggested! / 100).toFixed(2))}>Use suggested {usd(r.suggested)}</button>}
          </div>
          <div aria-live="polite" className="text-[14px] @min-[760px]/workspace:pt-6">
            {r.state === "no_price" ? <Chip tone="grey">No price yet</Chip>
              : r.state === "loss" ? <Chip tone="red">{r.profit === 0 ? "No profit" : "Loses " + usd(-r.profit!) + " per sale"}</Chip>
              : <Chip tone={r.state === "low" ? "amber" : "green"}>{r.state === "low" ? "Low margin " : "Margin "}{(r.marginBp! / 100).toFixed(0)}%</Chip>}
            {r.price != null && r.state !== "loss" && <p className="mt-2">Profit <strong className="tabular-nums">{usd(r.profit!)}</strong><span className="block text-slate-600">after {usd(r.fee!)} payment fee</span></p>}
          </div>
        </>}
      </div>
    </article>
  );
}

type SaveState = { state: "saved" | "saving" | "failed" | "conflict"; message?: string };
type Props = {
  initial: { draft: Draft; revision: number; canEdit: boolean };
  memoryScope: string; products: StoreProduct[]; items: LiveItem[]; country: string; countryLabel: string; postcode: string; ratesKey: string; options: DestinationOption[];
};

/** Keeps the draft and saves it to the account. It sits above the price provider, which restarts for every new country. */
export function StoreBuilder({ initial, items, ratesKey, ...rest }: Props) {
  const { country } = rest;
  const [draft, setDraft] = useState(initial.draft);
  const [save, setSave] = useState<SaveState>({ state: "saved" });
  const latest = useRef(initial.draft);
  const revision = useRef(initial.revision);
  const dirty = useRef(false);
  const stopped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<boolean> | null>(null);

  /** Saves until nothing is waiting, one request at a time. True when everything is stored. */
  const flush = () => {
    clearTimeout(timer.current);
    running.current ??= (async () => {
      while (dirty.current && !stopped.current) {
        dirty.current = false;
        setSave({ state: "saving" });
        const r = await saveDraft(latest.current, revision.current).catch(() => ({ ok: false as const, conflict: false, message: "Your changes could not be saved. Check your connection." }));
        if (!r.ok) {
          dirty.current = true;
          stopped.current = r.conflict;
          setSave({ state: r.conflict ? "conflict" : "failed", message: r.message });
          return false;
        }
        revision.current = r.revision;
      }
      if (stopped.current) return false;
      setSave({ state: "saved" });
      return true;
    })().finally(() => { running.current = null; });
    return running.current;
  };
  const set = (patch: Partial<Draft>) => {
    if (!initial.canEdit) return;
    latest.current = { ...latest.current, ...patch };
    dirty.current = true;
    setDraft(latest.current);
    if (stopped.current) return;
    setSave({ state: "saving" });
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 800);
  };

  // The prices belong to a country, so choosing another one is a change to the store.
  useEffect(() => { if (latest.current.country !== country) set({ country }); }, [country]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current || running.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); if (dirty.current) void flush(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <LiveRatesProvider key={ratesKey} items={items}>
      <p className="mt-3 flex min-h-11 flex-wrap items-center gap-x-3 text-[13px] text-slate-600" role="status" data-testid="save-state">
        {!initial.canEdit ? "You can look at this store. Ask the account owner if you need to change it."
          : save.state === "saving" ? "Saving…" : save.state === "saved" ? (revision.current ? "Saved to your account." : "Your changes save to your account as you work.")
          : <><span className="text-red-700">{save.message}</span>
              <button type="button" className="min-h-11 font-semibold text-[#275dab] underline underline-offset-4" onClick={() => { if (save.state === "conflict") { dirty.current = false; location.reload(); } else void flush(); }}>{save.state === "conflict" ? "Reload" : "Try again"}</button></>}
      </p>
      <Steps {...rest} canEdit={initial.canEdit} draft={draft} set={set} flush={flush} />
    </LiveRatesProvider>
  );
}

function Steps({ draft, set, flush, canEdit, memoryScope, products, country, countryLabel, postcode, options }: Omit<Props, "initial" | "items" | "ratesKey"> & {
  draft: Draft; set: (patch: Partial<Draft>) => void; flush: () => Promise<boolean>; canEdit: boolean;
}) {
  const { phase, results } = useContext(RatesContext);
  const checking = phase === "loading";
  const shipping = useMemo(() => {
    const m = new Map<string, Shipping>();
    for (const [id, r] of results) if (r.cheapest) m.set(id, { cents: r.cheapest.priceMinor, daysMin: r.cheapest.daysMin, daysMax: r.cheapest.daysMax });
    return m;
  }, [results]);
  const [step, setStep] = useState(0);
  const [fee, setFee] = useState(String(draft.feeBp / 100));
  const [allMargin, setAllMargin] = useState("");
  const [applied, setApplied] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [copied, setCopied] = useState("");
  const [route, setRoute] = useState<"ai" | "shopify">("ai");
  const setPrice = (id: string, cents: number | null) => {
    const prices = { ...draft.prices };
    if (cents == null) delete prices[id]; else prices[id] = cents;
    set({ prices });
  };
  const chosen = products.filter(p => draft.productIds.includes(p.id));
  const review = reviewStore(products, draft, shipping);
  const brief = aiBrief(review.live, draft, countryLabel);
  const feeBad = !(hundredths(fee) >= 0 && hundredths(fee) <= 2000);
  const goTo = (i: number) => { setStep(i); setProblem(""); setCopied(""); window.scrollTo({ top: 0 }); };
  const allBad = allMargin.trim() !== "" && !marginOf(allMargin);
  const applyMargin = () => {
    const prices = { ...draft.prices };
    for (const p of chosen) {
      const { cost } = priceProduct(p, draft, shipping);
      const price = cost == null ? null : priceForMargin(cost, draft.feeBp, marginOf(allMargin));
      if (price) prices[p.id] = price;
    }
    set({ prices }); setApplied(n => n + 1);
  };
  const saveAndContinue = async () => {
    setBusy(true);
    const ok = !canEdit || await flush().catch(() => false);
    setBusy(false);
    if (ok) goTo(2); else setProblem("Your prices are not saved yet. Try again.");
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(brief); setCopied("Copied. Paste it into your AI."); }
    catch { setCopied("Copying is blocked in this browser. Select the text and copy it."); }
  };

  return (
    <div data-testid="store-builder" className="mt-1 flex flex-col gap-4">
      <nav aria-label="Store builder steps">
        <ol className="grid grid-cols-1 gap-1 rounded-card border border-line bg-white p-1 @min-[760px]/workspace:grid-cols-3">
          {STEPS.map((label, i) => <li key={label}>
            <button type="button" aria-current={i === step ? "step" : undefined} onClick={() => goTo(i)}
              className={"flex min-h-12 w-full items-center gap-2.5 rounded-control px-3 text-start text-sm font-semibold " + (i === step ? "bg-navy text-white" : "text-[#44536B] hover:bg-blue-50")}>
              <span className="tabular-nums">{i + 1}</span>{label}
            </button>
          </li>)}
        </ol>
      </nav>
      <fieldset disabled={!canEdit || busy} className="flex min-w-0 flex-col gap-4">

      {step === 0 && <>
        <Card title="Where will you sell?">
          <div className="max-w-[460px]"><DestinationPicker scope={memoryScope} label="Selling country" current={country} postcode={postcode} options={options} /></div>
          <p className="mt-2 text-[13px] text-slate-600" aria-live="polite">{{
            idle: "No live delivery prices for these products.", loading: "Checking live delivery prices to " + countryLabel + "…",
            ready: "Live delivery prices to " + countryLabel + ", per piece.", verification: "Verify your company to see live delivery prices.",
            limited: "Too many price checks. Wait a minute, then reload.", error: "Delivery prices are unavailable right now. Reload to try again.",
          }[phase]}</p>
        </Card>
        <p className="text-[14px]"><strong>{products.length}</strong> {products.length === 1 ? "product" : "products"} available for dropshipping. Sourcing products are not included.</p>
        <div className="cc-drop-grid">
          {products.map(p => {
            const on = draft.productIds.includes(p.id);
            const { cost } = priceProduct(p, draft, shipping);
            const ship = shipping.get(p.id);
            return <article key={p.id} data-testid={"product-" + p.id} className={"cc-drop " + (on ? "!border-navy ring-1 ring-navy" : "")}>
              <div className="cc-drop-photo"><Photo src={p.image ?? ""} alt="" /><span className="absolute left-2 top-2"><Chip tone="green">Ready to ship</Chip></span></div>
              <div className="cc-drop-body">
                <span className="cc-category">{p.category || "Dropshipping"}</span>
                <h3 title={p.title}>{cardTitle(p.title)}</h3>
                <div className="grow" />
                <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 border-t border-line pt-2.5 text-[13px] [&_dt]:text-slate-600">
                  <dt>Product</dt><dd>{usd(p.goodsCents)}</dd>
                  <dt>With delivery</dt><dd className="font-bold">{cost != null ? usd(cost) : checking ? "Checking…" : "Not known"}</dd>
                </dl>
                {ship?.daysMin != null && ship.daysMax != null && <p className="mt-1 text-[12px] text-slate-600">{ship.daysMin}–{ship.daysMax} days</p>}
                <button type="button" aria-pressed={on} aria-label={(on ? "Remove " : "Add ") + p.title} className={"mt-3 w-full " + (on ? secondary : primary)}
                  onClick={() => { set({ productIds: on ? draft.productIds.filter(x => x !== p.id) : [...draft.productIds, p.id] }); }}>{on ? "Remove" : "Add to my store"}</button>
              </div>
            </article>;
          })}
        </div>
        <div><button type="button" className={primary} disabled={!chosen.length} onClick={() => goTo(1)}>Set margin and price ({chosen.length})</button></div>
      </>}

      {step === 1 && (!chosen.length
        ? <Card title="No products yet"><p className="mb-3 text-sm">Add products first, then set their selling prices here.</p><button type="button" className={primary} onClick={() => goTo(0)}>Choose products</button></Card>
        : <>
          <Card title="Margin and payment fee"><div className="grid max-w-[760px] gap-5 @min-[760px]/workspace:grid-cols-2">
            <Field label="Fee your payment provider takes (%)" hint="3% is an estimate. Replace it with your provider's rate." error={feeBad && "Enter a fee from 0 to 20."}>
              <input className={INPUT} inputMode="decimal" value={fee} aria-invalid={feeBad} onChange={e => { setFee(e.target.value); const n = hundredths(e.target.value); if (n >= 0 && n <= 2000) { set({ feeBp: n }); } }} />
            </Field>
            <div>
              <Field label="Margin for all products (%)" hint="Your profit as a share of the selling price, after every cost." error={allBad && "Enter a margin from 1 to 90."}>
                <input className={INPUT} inputMode="decimal" value={allMargin} aria-invalid={allBad} onChange={e => setAllMargin(e.target.value)} />
              </Field>
              <button type="button" className={"mt-2 " + secondary} disabled={checking || !marginOf(allMargin)} onClick={applyMargin}>Apply to all products</button>
            </div>
          </div></Card>
          {chosen.map(p => <PriceCard key={p.id + applied} p={p} draft={draft} shipping={shipping} checking={checking} countryLabel={countryLabel} set={c => setPrice(p.id, c)} />)}
          {problem && <p role="alert" className="rounded-card border border-red-300 bg-red-50 p-4 text-sm">{problem}</p>}
          <div><button type="button" className={primary} disabled={checking || !review.live.length} onClick={() => void saveAndContinue()}>{busy ? "Saving…" : canEdit ? "Save and continue" : "Continue"}</button></div>
        </>)}

      {step === 2 && (!review.live.length
        ? <Card title={checking ? "Checking live delivery prices…" : "No products are ready"}><p className="mb-3 text-sm">{checking ? "Your saved products appear here in a moment." : "Set a profitable price on at least one product first."}</p>{!checking && <button type="button" className={primary} onClick={() => goTo(1)}>Set margin and price</button>}</Card>
        : <div className="grid items-start gap-4 @min-[860px]/workspace:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="flex flex-col gap-4">
            <Card title={"Saved products (" + review.live.length + ")"} id="saved-products">
              <p className="text-sm">Selling to {countryLabel}</p>
              <ul className="divide-y divide-line">{review.live.map(p => <li key={p.id} className="flex items-center gap-3 py-3 text-sm">
                <Thumb p={p} size="h-12 w-12" /><strong className="min-w-0 flex-1">{p.title}</strong><span className="shrink-0 tabular-nums">{usd(draft.prices[p.id])}</span></li>)}</ul>
            </Card>
            {review.held.length > 0 && <Card title={"Left out (" + review.held.length + ")"} id="left-out"><ul className="divide-y divide-line">{review.held.map(h => <li key={h.id} className="py-3 text-sm"><strong className="block">{h.title}</strong>{h.reason}</li>)}</ul></Card>}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
          <div role="group" aria-label="How to build your store" className="grid gap-3 @min-[520px]/workspace:grid-cols-2">
            {([["ai", "Build with AI", "Give your products to ChatGPT, Claude, Gemini or Grok."], ["shopify", "Sell on Shopify", "Send your products to your Shopify store. Orders come to Octopus."]] as const).map(([id, name, text]) =>
              <button key={id} type="button" aria-pressed={route === id} onClick={() => setRoute(id)}
                className={"rounded-card border p-4 text-start " + (route === id ? "border-primary bg-[#edf4ff] ring-1 ring-primary" : "border-line bg-white")}>
                <strong className="block text-[15px]">{name}</strong><span className="mt-1 block text-[13px] text-slate-600">{text}</span></button>)}
          </div>
          {route === "shopify" ? <ShopifyPanel products={review.live} countryLabel={countryLabel} flush={flush} /> :
          <Card title="Build your store with AI"><div className="flex flex-col gap-4">
            <Field label="Store name"><input className={INPUT} maxLength={60} value={draft.name} onChange={e => { setCopied(""); set({ name: e.target.value }); }} /></Field>
            <Field label="Message for your AI" hint="It has your products, prices and selling country. Your costs and margins are not in it.">
              <textarea readOnly rows={12} className={INPUT + " py-2 font-normal"} value={brief} onFocus={e => e.target.select()} />
            </Field>
            <div className="flex flex-wrap items-center gap-3"><button type="button" className={primary} onClick={() => void copy()}>Copy message</button><span role="status" className="text-sm">{copied}</span></div>
            <div><p className="mb-2 text-[13px] font-semibold">Then paste it into your AI</p><div className="flex flex-wrap gap-2">
              {ASSISTANTS.map(([name, href]) => <a key={name} href={href} target="_blank" rel="noopener noreferrer" className={secondary}>{name}</a>)}
            </div></div>
          </div></Card>}
          </div>
        </div>)}
      </fieldset>
    </div>
  );
}
