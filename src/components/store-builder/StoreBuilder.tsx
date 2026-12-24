"use client";

import Link from "next/link";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { publish, saveDraft, takeOffline } from "@/app/dropship/store-builder/actions";
import { Card } from "@/components/detail";
import { Chip, buttonClass } from "@/components/catalogue/parts";
import { DestinationPicker, type DestinationOption } from "@/components/catalogue/DestinationPicker";
import { LiveRatesProvider, RatesContext, type LiveItem } from "@/components/catalogue/LiveRates";
import { hundredths } from "@/components/catalogue/margin";
import { Photo } from "@/components/catalogue/Photo";
import { cardTitle } from "@/lib/catalogue-copy";
import { usd } from "@/lib/dropship";
import {
  THEMES, priceProduct, publicStore, publishStore, reviewStore, sameStore,
  type Draft, type PublicStore, type Shipping, type ShippingMap, type StoreProduct, type Theme,
} from "@/lib/store-builder";
import { StoreView } from "./StoreView";

const STEPS = ["Choose products", "Set prices", "Design store", "Publish"];
const STORE_HREF = "/dropship/store-builder?view=store";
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
            <Field label="Selling price (US$)" error={invalid && "Enter an amount such as 14.99."}>
              <input className={INPUT} inputMode="decimal" value={text} aria-invalid={invalid} onChange={e => type(e.target.value)} />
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
  initial: { draft: Draft; revision: number; published: PublicStore | null; canEdit: boolean };
  memoryScope: string; products: StoreProduct[]; items: LiveItem[]; country: string; countryLabel: string; postcode: string; ratesKey: string; options: DestinationOption[];
};

/** Keeps the draft and saves it to the account. It sits above the price provider, which restarts for every new country. */
export function StoreBuilder({ initial, items, ratesKey, ...rest }: Props) {
  const { country } = rest;
  const [draft, setDraft] = useState(initial.draft);
  const [store, setStore] = useState(initial.published);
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
      <Steps {...rest} canEdit={initial.canEdit} store={store} setStore={setStore} draft={draft} set={set} flush={flush} revision={() => revision.current} />
    </LiveRatesProvider>
  );
}

function Steps({ draft, set, flush, revision, canEdit, store, setStore, memoryScope, products, country, countryLabel, postcode, options }: Omit<Props, "initial" | "items" | "ratesKey"> & {
  draft: Draft; set: (patch: Partial<Draft>) => void; flush: () => Promise<boolean>; revision: () => number; canEdit: boolean;
  store: PublicStore | null; setStore: (store: PublicStore | null) => void;
}) {
  const { phase, results } = useContext(RatesContext);
  const checking = phase === "loading";
  const shipping = useMemo(() => {
    const m = new Map<string, Shipping>();
    for (const [id, r] of results) if (r.cheapest) m.set(id, { cents: r.cheapest.priceMinor, daysMin: r.cheapest.daysMin, daysMax: r.cheapest.daysMax });
    return m;
  }, [results]);
  const [step, setStep] = useState(0);
  const [acceptLow, setAcceptLow] = useState(false);
  const [fee, setFee] = useState(String(draft.feeBp / 100));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const run = async (work: () => Promise<string>) => {
    setBusy(true); setProblem("");
    setProblem(await work().catch(() => "Something went wrong. Check your connection and try again."));
    setBusy(false);
  };
  const setPrice = (id: string, cents: number | null) => {
    const prices = { ...draft.prices };
    if (cents == null) delete prices[id]; else prices[id] = cents;
    setAcceptLow(false); set({ prices });
  };
  const chosen = products.filter(p => draft.productIds.includes(p.id));
  const review = reviewStore(products, draft, shipping);
  const result = publishStore(products, draft, shipping, country, acceptLow);
  const changed = !!store && !(result.ok && sameStore(result.store, store));
  const feeBad = !(hundredths(fee) >= 0 && hundredths(fee) <= 2000);
  const goTo = (i: number) => { setStep(i); window.scrollTo({ top: 0 }); };

  return (
    <div data-testid="store-builder" className="mt-1 flex flex-col gap-4">
      <nav aria-label="Store builder steps">
        <ol className="grid grid-cols-2 gap-1 rounded-card border border-line bg-white p-1 @min-[760px]/workspace:grid-cols-4">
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
                  onClick={() => { setAcceptLow(false); set({ productIds: on ? draft.productIds.filter(x => x !== p.id) : [...draft.productIds, p.id] }); }}>{on ? "Remove" : "Add to my store"}</button>
              </div>
            </article>;
          })}
        </div>
        <div><button type="button" className={primary} disabled={!chosen.length} onClick={() => goTo(1)}>Set prices ({chosen.length})</button></div>
      </>}

      {step === 1 && (!chosen.length
        ? <Card title="No products yet"><p className="mb-3 text-sm">Add products first, then set their selling prices here.</p><button type="button" className={primary} onClick={() => goTo(0)}>Choose products</button></Card>
        : <>
          <Card title="Payment fee"><div className="max-w-[360px]">
            <Field label="Fee your payment provider takes (%)" hint="3% is an estimate. Replace it with your provider's rate." error={feeBad && "Enter a fee from 0 to 20."}>
              <input className={INPUT} inputMode="decimal" value={fee} aria-invalid={feeBad} onChange={e => { setFee(e.target.value); const n = hundredths(e.target.value); if (n >= 0 && n <= 2000) { setAcceptLow(false); set({ feeBp: n }); } }} />
            </Field>
          </div></Card>
          {chosen.map(p => <PriceCard key={p.id} p={p} draft={draft} shipping={shipping} checking={checking} countryLabel={countryLabel} set={c => setPrice(p.id, c)} />)}
          <div><button type="button" className={primary} onClick={() => goTo(2)}>Design store</button></div>
        </>)}

      {step === 2 && <div className="grid items-start gap-4 @min-[960px]/workspace:grid-cols-[360px_minmax(0,1fr)]">
        <Card title="Your brand"><div className="flex flex-col gap-4">
          <Field label="Store name"><input className={INPUT} maxLength={60} value={draft.name} onChange={e => set({ name: e.target.value })} /></Field>
          <Field label="Headline" hint="The large text at the top of your store."><input className={INPUT} maxLength={80} value={draft.headline} onChange={e => set({ headline: e.target.value })} /></Field>
          <fieldset><legend className="mb-1 text-[13px] font-semibold">Colour</legend><div className="grid grid-cols-2 gap-2">
            {(Object.keys(THEMES) as Theme[]).map(k => <label key={k} className={"flex min-h-12 cursor-pointer items-center gap-2.5 rounded-control border-2 px-3 text-sm font-semibold " + (draft.theme === k ? "border-navy" : "border-line")}>
              <input type="radio" name="store-theme" checked={draft.theme === k} onChange={() => set({ theme: k })} />
              <span aria-hidden="true" className="h-6 w-6 rounded-full border-[6px]" style={{ background: THEMES[k].accent, borderColor: THEMES[k].ink }} />{THEMES[k].label}
            </label>)}
          </div></fieldset>
          <Field label="Support email" hint="Shoppers will see this."><input className={INPUT} type="email" maxLength={200} value={draft.email} onChange={e => set({ email: e.target.value })} /></Field>
          <Field label="Returns policy"><textarea className={INPUT + " py-2"} rows={4} maxLength={1000} value={draft.returns} onChange={e => set({ returns: e.target.value })} /></Field>
          <button type="button" className={primary} onClick={() => goTo(3)}>Review and publish</button>
        </div></Card>
        <section aria-label="Store preview" className="overflow-hidden rounded-card border border-line">
          <StoreView compact store={publicStore(review.live, draft, country)} countryLabel={countryLabel} />
          {!review.live.length && <p className="bg-white p-4 text-sm">Products appear here once they have a profitable price.</p>}
        </section>
      </div>}

      {step === 3 && <>
        {store && <div data-testid="published-state" role="status" className={"flex flex-wrap items-center justify-between gap-3 rounded-card border p-4 text-sm " + (changed ? "border-amber-300 bg-amber-50" : "border-green-300 bg-green-50")}>
          <p><strong className="block">{changed ? "You have changes that are not published" : store.name + " is published as a preview"}</strong>{changed ? "The store still shows the last version until you publish again." : "Only your team can see it. It is not on the internet."}</p>
          <Link href={STORE_HREF} className={secondary}>View store</Link>
        </div>}
        <div className="grid items-start gap-4 @min-[760px]/workspace:grid-cols-2">
          <Card title={"Will show in your store (" + review.live.length + ")"} id="will-show">
            {!review.live.length ? <p className="text-sm">{checking ? "Checking live delivery prices…" : "Nothing is ready yet."}</p> : <ul className="divide-y divide-line">{review.live.map(p => <li key={p.id} className="flex items-center gap-3 py-3 text-sm">
              <Thumb p={p} size="h-12 w-12" /><strong className="min-w-0 flex-1">{p.title}</strong><span className="shrink-0 tabular-nums">{usd(draft.prices[p.id])}</span></li>)}</ul>}
          </Card>
          <Card title={"Stays hidden (" + (checking ? "checking" : review.held.length) + ")"} id="stays-hidden">
            {checking ? <p className="text-sm">Checking live delivery prices…</p> : !review.held.length ? <p className="text-sm">Every product you chose is ready.</p> : <ul className="divide-y divide-line">{review.held.map(h => <li key={h.id} className="py-3 text-sm"><strong className="block">{h.title}</strong>{h.reason}</li>)}</ul>}
          </Card>
        </div>
        {review.low.length > 0 && <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5" checked={acceptLow} onChange={e => setAcceptLow(e.target.checked)} />I accept a margin below 15% on {review.low.length} {review.low.length === 1 ? "product" : "products"}</label>}
        {!checking && review.blockers.length > 0 && <div role="status" id="blockers" className="rounded-card border border-amber-300 bg-amber-50 p-4 text-sm"><strong className="block">Fix this before you publish</strong><ul>{review.blockers.map(b => <li key={b}>{b}</li>)}</ul></div>}
        {problem && <p role="alert" className="rounded-card border border-red-300 bg-red-50 p-4 text-sm">{problem}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={primary} disabled={checking || !result.ok || (!!store && !changed)} onClick={() => run(async () => {
            if (!result.ok) return result.message;
            if (!await flush()) return "Your latest changes are not saved yet, so nothing was published.";
            const r = await publish(revision(), result.store.products.map(p => p.id));
            if (!r.ok) return r.message;
            setStore(r.store);
            return "";
          })}>{busy ? "Working…" : store ? "Publish changes" : "Publish preview"}</button>
          {store && <button type="button" className={secondary} onClick={() => run(async () => {
            const r = await takeOffline();
            if (!r.ok) return r.message;
            setStore(null);
            return "";
          })}>Take store offline</button>}
        </div>
      </>}
      </fieldset>
    </div>
  );
}
