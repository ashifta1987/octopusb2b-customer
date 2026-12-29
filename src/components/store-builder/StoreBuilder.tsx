"use client";

import { useContext, useEffect, useMemo, useRef, useState } from "react";
import {RestartStore} from "./RestartStore";
import {Recovery} from "./Recovery";
import type {Published} from "@/lib/store-selection";
import css from "./Workspace.module.css";
import { setupGuide } from "@/lib/store-review";
import { readStudio } from "@/lib/studio-content";
import { useRouter } from "next/navigation";
import { prepareStoreProduct, saveDraft } from "@/app/dropship/store-builder/actions";
import { Card } from "@/components/detail";
import { Chip, buttonClass } from "@/components/catalogue/parts";
import { DestinationPicker, type DestinationOption } from "@/components/catalogue/DestinationPicker";
import { LiveRatesProvider, RatesContext, type LiveItem } from "@/components/catalogue/LiveRates";
import { hundredths } from "@/components/catalogue/margin";
import { Photo } from "@/components/catalogue/Photo";
import { ShopifyPanel } from "@/components/store-builder/ShopifyPanel";
import { Studio } from "@/components/store-builder/Studio";
import { OptimizationContext } from "./OptimizationContext";
import { MerchantOrders } from "@/components/store-builder/MerchantOrders";
import { StoreInsights } from "@/components/store-builder/StoreInsights";
import { HostedStorePanel } from "@/components/store-builder/HostedStorePanel";
import { StoreAgentPanel } from "@/components/store-builder/StoreAgentPanel";
import type { Stock } from "@/components/catalogue/HqFacts";
import { usd } from "@/lib/dropship";
import { aiBrief, fillPrices, priceForMargin, priceProduct, reviewStore, type Draft, type Shipping, type ShippingMap, type StoreProduct } from "@/lib/store-builder";

const STEPS = ["Products", "Pricing", "Design", "Review"];
const ASSISTANTS = [["ChatGPT", "https://chatgpt.com/"], ["Claude", "https://claude.ai/new"], ["Gemini", "https://gemini.google.com/app"], ["Grok", "https://grok.com/"]];
/** A margin the merchant typed, in basis points. NaN when it is not from 1 to 90%. */
const marginOf = (s: string) => { const n = hundredths(s); return n >= 100 && n <= 9000 ? n : NaN; };
const INPUT = "mt-1 min-h-11 w-full rounded-control border border-[#CBD2DC] bg-white px-3 text-[15px]";
const disabled = " disabled:cursor-not-allowed disabled:opacity-50";
const primary = buttonClass.primary + " min-h-11" + disabled;
const link = "min-h-11 text-start text-[13px] font-semibold text-[#275dab] underline underline-offset-4";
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
    <details data-testid={"price-" + p.id} className={css.price}>
      <summary className="grid">
        <Thumb p={p} size="h-12 w-12" />
        <strong>{p.title}</strong>
        <span>Delivered cost<b>{r.cost == null ? missing : usd(r.cost)}</b></span>
        <span>Selling price<b>{r.price ? usd(r.price) : "Set price"}</b></span>
        <span>Profit<b>{r.profit == null ? "—" : (r.profit < 0 ? "−" : "") + usd(Math.abs(r.profit))}</b></span>
        <span>Margin<b>{r.marginBp == null ? "—" : (r.marginBp/100).toFixed(1) + "%"}</b></span>
        <b>{invalid || marginBad ? "Fix input" : r.state === "low" ? "Low" : r.state === "loss" ? "Loss" : "Edit"}</b>
      </summary>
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
    </details>
  );
}

type SaveState = { state: "saved" | "saving" | "failed" | "conflict"; message?: string };
const storeAction = "mt-3 flex min-h-11 w-full items-center justify-between gap-2 rounded-md bg-[#bd2526] px-3 py-2 text-left text-sm font-bold text-white hover:bg-[#a11f20] disabled:bg-slate-500";
function ProductFacts({ stock, cents }: { stock?: Stock; cents: number | null }) {
  const clear = stock?.qc_passed !== false;
  const lines = stock ? [
    [stock.own_units == null ? "Supplier stock" : "Own stock: " + stock.own_units, (stock.own_units ?? 0) > 0, "M2 21V7l10-5 10 5v14H2ZM6 21V10h12v11M6 14h12M6 18h12"],
    [stock.qc_passed == null ? "QC pending verification" : clear ? "QC passed" : "QC failed", stock.qc_passed === true, "M8 5H4v17h16V5h-4M8 2h8v5H8zM8 14l3 3 5-6"],
    [clear && stock.ready_to_ship ? "Ready to ship" : "Not ready to ship", clear && stock.ready_to_ship, "M4 18H2V5h12v13H8m6 0h2m4 0h2v-6l-4-4h-4M8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0m12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0"],
    [clear && stock.samples_available ? "Samples available" : "Samples unavailable", clear && stock.samples_available, "M2 7l10-5 10 5v10l-10 5-10-5zM2 7l10 5 10-5M12 12v10M7 5l10 5v5"],
  ] as const : [];
  return <>
    <p className="mt-2 text-sm text-slate-600">{cents != null && cents > 0
      ? <>From <strong className="text-base text-heading">{usd(cents).replace("US$ ", "US$")}</strong> each</>
      : "Price unavailable"}</p>
    <ul aria-label="Warehouse availability" className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs font-semibold">
      {lines.map(([label,ok,path]) => <li key={label} className="flex items-start gap-1.5" style={{color:ok ? "#11694f" : "#546377"}}>
        <svg aria-hidden="true" width="16" height="16" className="shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={path}/></svg>{label}
      </li>)}
      {!stock && <li>Warehouse details unavailable</li>}
    </ul>
  </>;
}

type Discovery = {
  rows: { id: string; title: string; category: string; image: string | null; cents: number | null; unavailable: boolean; held: boolean; stock?: Stock }[];
  total: number;
};

function CatalogueChoices({ catalogue, country, query = "", add, canEdit }: {
  catalogue: Discovery | null; country: string; query?: string;
  add: (id: string) => Promise<string | null>; canEdit: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState({id:"", message:""});
  async function choose(id: string) {
    if (busy || !canEdit) return;
    setBusy(id);
    setNotice({id, message:""});
    try {
      const message = await add(id);
      setNotice({id, message:message || "Added to your private store. Checking delivery…"});
      if (!message || message.startsWith("Saved to My Products. Not added")) router.refresh();
    } catch {
      setNotice({id, message:"Could not confirm the change. Check My Products and the saved draft before retrying."});
    } finally {
      setBusy("");
    }
  }
  const rows = catalogue?.rows.filter(p =>
    (p.title + " " + p.category).toLowerCase().includes(query.trim().toLowerCase())
  );
  return <section className="space-y-3" aria-label="Dropshipping catalogue">
    {rows?.length === 0 && <p role="status">No more products match this search.</p>}
    <p className="text-sm text-slate-600">{catalogue
      ? "Add to store saves the item to My Products and your private draft. Delivery and handling are calculated separately."
      : "The catalogue could not load. Your saved products are unchanged."}</p>
    <div className="cc-drop-grid">
      {rows?.map(p => <article className="cc-drop" key={p.id}>
        <div className="cc-drop-photo"><Photo src={p.image ?? ""} alt="" /></div>
        <div className="cc-drop-body">
          <span className="cc-category">{p.category || "Dropshipping"}</span>
          <h3 title={p.title} style={{display:"block",height:"auto",maxHeight:"none",whiteSpace:"normal",color:"#0b1036",fontWeight:700}}>{p.title}</h3>
          <div className="grow" />
          <ProductFacts stock={p.stock} cents={p.cents}/>
          {p.held && <p className="mt-2 text-xs text-slate-600">Saved in My Products. This listing isn’t eligible for Store Builder.</p>}
          <button type="button" className={storeAction} disabled={!canEdit || !!busy || p.unavailable || !p.cents || p.cents < 0}
            onClick={() => void choose(p.id)}>{busy === p.id ? "Adding…" : p.unavailable || !p.cents ? "Unavailable" : "Add to store"}{!p.unavailable && !!p.cents && <span aria-hidden="true">↗</span>}</button>
          {notice.id === p.id && <p role="status" className="mt-2 text-sm">{notice.message}</p>}
          <a className="mt-2 py-2 text-center text-sm font-semibold text-primary underline" href={"/dropshipping/" + encodeURIComponent(p.id) + "?country=" + encodeURIComponent(country) + "#store-import"}>View details</a>
        </div>
      </article>)}
    </div>
    <a className="block text-sm font-semibold text-primary underline" href={"/dropshipping?country=" + encodeURIComponent(country) + "&q=" + encodeURIComponent(query.trim())}>
      {query.trim() ? "Search the full catalogue" : "View full catalogue" + (catalogue ? " (" + catalogue.total + ")" : "")}
    </a>
  </section>;
}

type Props = {
  publishedAt?:string|null;
  published?: Published;
  warehouse?: Record<string, Stock | undefined>;
  catalogue?: Discovery | null;
  privatePreview?: boolean;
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
    if (rest.privatePreview || !initial.canEdit) return;
    latest.current = { ...latest.current, ...patch };
    if(patch.productIds && latest.current.studio)latest.current.studio=readStudio(latest.current.studio,patch.productIds);
    dirty.current = true;
    setDraft(latest.current);
    if (stopped.current) return;
    setSave({ state: "saving" });
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 800);
  };

  const addFromCatalogue = async (id: string) => {
    if (rest.privatePreview || !initial.canEdit || !await flush()) return "Save your changes before adding a product.";
    const problem = await prepareStoreProduct(id);
    if (problem) return problem;
    const ids = latest.current.productIds;
    if (!ids.includes(id)) set({ productIds: [...ids, id] });
    return await flush() ? null : "Saved to My Products. Check the draft save warning above.";
  };

  // The prices belong to a country, so choosing another one is a change to the store.
  useEffect(() => { if (latest.current.country !== country) set({ country, prices: {} }); }, [country]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current || running.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); if (dirty.current) void flush(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <LiveRatesProvider key={ratesKey} items={items}>
      {!rest.privatePreview && <div className={css.save}>
      <a href="/dropship" className={link}>← My stores</a>
      <div className={css.identity}>
      <h1>Store Studio</h1>
      <p className="flex flex-wrap items-center gap-x-3 text-[13px] text-slate-600" role="status" data-testid="save-state">
        {!initial.canEdit ? "You can look at this store. Ask the account owner if you need to change it."
          : save.state === "saving" ? "Saving…" : save.state === "saved" ? (revision.current ? "Draft saved" : "Autosave on")
          : <><span className="text-red-700">{save.message}</span>
              <button type="button" className="min-h-11 font-semibold text-[#275dab] underline underline-offset-4" onClick={() => { if (save.state === "conflict") { dirty.current = false; location.reload(); } else void flush(); }}>{save.state === "conflict" ? "Reload" : "Try again"}</button></>}
      </p>
      </div>
      <a className={link} href="/dropship/pushed?tab=import">My Products</a>
      {initial.canEdit && revision.current>0 &&
        <a className="inline-flex min-h-11 items-center rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-semibold text-blue-900 hover:bg-blue-100" href="/dropship/store-builder/history" onClick={e=>{if(dirty.current||running.current||stopped.current)e.preventDefault()}} aria-disabled={save.state!=="saved"} aria-label="Design history">History</a>}
      </div>}
      <OptimizationContext.Provider value={{
        scope:rest.memoryScope, revision:revision.current,
        ready:!rest.privatePreview && initial.canEdit && save.state==="saved" && revision.current>0,
        accept:(expected,next)=>{
          if (dirty.current || running.current || stopped.current || revision.current!==expected) return false;
          revision.current=expected+1;
          latest.current=next;
          setDraft(next);
          setSave({state:"saved"});
          return true;
        }
      }}>
        <Steps {...rest} addFromCatalogue={addFromCatalogue} canEdit={initial.canEdit && save.state !== "conflict"} draft={draft} set={set} flush={flush} />
      </OptimizationContext.Provider>
      {!rest.privatePreview && initial.canEdit && revision.current>0 && <RestartStore
        revision={revision.current} publishedAt={rest.publishedAt??null} items={rest.published?.items??[]}
        current={draft.name} disabled={save.state!=="saved"}/>}
    </LiveRatesProvider>
  );
}

export function Steps({ published, warehouse, addFromCatalogue, catalogue, privatePreview, draft, set, flush, canEdit, memoryScope, products, country, countryLabel, postcode, options }: Omit<Props, "initial" | "items" | "ratesKey"> & {
  addFromCatalogue: (id: string) => Promise<string | null>;
  draft: Draft; set: (patch: Partial<Draft>) => void; flush: () => Promise<boolean>; canEdit: boolean;
}) {
  const {phase,results}={...useContext(RatesContext),phase:String("ready"),results:new Map(products.map(p=>[p.id,{cheapest:{priceMinor:210,daysMin:5,daysMax:10}}] as const))};
  const checking = phase === "loading";
  const shipping = useMemo(() => {
    const m = new Map<string, Shipping>();
    for (const [id, r] of results) if (r.cheapest) m.set(id, { cents: r.cheapest.priceMinor, daysMin: r.cheapest.daysMin, daysMax: r.cheapest.daysMax });
    return m;
  }, [results]);
  const [step, setStep] = useState(0);
  const [welcome,showWelcome]=useState(!draft.productIds.length && !published?.items.length);
  const [mode,setMode]=useState<"manual"|"ai">("manual");
  const [undo,setUndo]=useState<Draft>();
  const removedBy=(next:Draft)=>draft.productIds.filter(id=>!next.productIds.includes(id));
  const approveReplacement=(next:Draft)=>{
    const removed=removedBy(next);
    return !removed.length || window.confirm("Replace your selection and remove "+removed.length+" products from the private draft?\n"+removed.map(id=>products.find(p=>p.id===id)?.title??"Unavailable item").join("\n"));
  };
  const [browsing, setDiscover] = useState(false);
  const discover = browsing && (catalogue === null || !!catalogue?.rows.length);
  const [fee, setFee] = useState(String(draft.feeBp / 100));
  const [allMargin, setAllMargin] = useState("");
  const [applied, setApplied] = useState(0);
  const [copied, setCopied] = useState("");
  const [editing, setEditing] = useState(true);
  const [showMessage, setShowMessage] = useState(false);
  const [route, setRoute] = useState<"ai" | "shopify">("ai");
  const setPrice = (id: string, cents: number | null) => {
    const prices = { ...draft.prices };
    if (cents == null) delete prices[id]; else prices[id] = cents;
    set({ prices });
  };
  const chosen = products.filter(p => draft.productIds.includes(p.id));
  const [query, search] = useState("");
  const [filterSelected, showSelected] = useState(chosen.length>0);
  const selectedOnly=filterSelected && chosen.length>0;
  const [expanded,expand]=useState(false);
  const needle = query.trim().toLowerCase();
  const visible = (selectedOnly ? chosen : products).filter(p =>
    !needle || (p.title + " " + p.category).toLowerCase().includes(needle)
  );
  const clearFilters = () => { search(""); showSelected(false); };
  const review = reviewStore(products, draft, shipping);
  const brief = aiBrief(review.live, draft, countryLabel);
  const feeBad = !(hundredths(fee) >= 0 && hundredths(fee) <= 2000);
  const goTo = (i: number) => { expand(false);showWelcome(false);setUndo(undefined); if(i!==2) setRoute("ai"); setStep(i); setCopied(""); window.scrollTo({ top: 0 }); };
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
  // Looking at a price must never write it into the merchant draft.
  const suggestions = step === 1 && phase === "ready" && canEdit
    ? fillPrices(products, draft, shipping) : null;
  const missing = suggestions ? chosen.filter(p => !draft.prices[p.id] && suggestions[p.id]) : [];
  const previewReady = phase === "ready" && review.live.length === draft.productIds.length &&
    !review.held.length && review.live.length <= 20;
  const copy = async () => {
    try { await navigator.clipboard.writeText(brief); setCopied("Message copied. Paste it into your AI."); return true; }
    catch { setShowMessage(true); setCopied("Copying is blocked in this browser. Select the message below and copy it."); return false; }
  };
  /** Copies first, because the browser refuses to copy once the new tab has the focus. */
  const openAi = async (name: string, href: string) => {
    if (!await copy()) return;
    const tab = window.open(href, "_blank");
    if (tab) tab.opener = null;
    setCopied(tab ? "Message copied. Paste it into " + name + "." : "Message copied. Open " + name + " and paste it.");
  };

  const unavailable = chosen.length !== draft.productIds.length || chosen.some(p => !shipping.has(p.id));
  const guide = setupGuide(draft, review, phase, unavailable);
  const followGuide = () => {
    const target = guide.target;
    if (target === "setup-products") { clearFilters(); setDiscover(false); }
    goTo(target === "agent-brand" ? 4 : target === "setup-prices" ? 1 :
      ["setup-destination", "setup-products"].includes(target) ? 0 : 3);
    if (target === "setup-prices") setEditing(true);
    requestAnimationFrame(() => {
      const element = document.getElementById(target === "setup-prices" ? "price-review" : target);
      const group = element?.closest("details");
      if (group) group.open = true;
      element?.focus({preventScroll:true});
      element?.scrollIntoView({block:"center"});
    });
  };
  if (privatePreview) return <div className="mt-4 space-y-4">
    <p>ChatGPT · Private preview only. Your saved store will stay unchanged.</p>
    <StoreAgentPanel previewOnly draft={draft} products={products} shipping={shipping} phase={phase}
      country={country} countryLabel={countryLabel} canEdit={canEdit} onApply={async () => false} />
    <a className="underline" href="/api/store-mcp/authorize">Manage ChatGPT access</a>
  </div>;
  return (
    <div data-testid="store-builder" className={css.workspace} data-design={step===2 && route==="ai" && !expanded}>
      <section aria-label="Store setup" className={css.setup}>
        <div className={css.intro}>
          <p className={css.meta}>{countryLabel} · {chosen.length} selected <span>Catalogue only · Checkout off</span></p>
          <h2>{draft.name.trim() || "Your storefront"}</h2>
          {(step === 3 || !canEdit || route === "shopify" || (step===0 && !welcome && guide.ready < guide.total && !checking)) && <p>{!canEdit ? "View only" : step === 3 ? "Verify stock and review the saved version before approving publication." : route === "shopify" ? "Check prices before sending drafts to your connected Shopify store." : guide.hint}</p>}
        </div>
        {route === "ai" && canEdit && !welcome && step === 0 && !checking && <div className={css.progress}>
          <label>Launch checks · {guide.ready} of {guide.total}
            <progress max={guide.total} value={guide.ready}/>
          </label>
          <button type="button" onClick={followGuide}>{guide.action}</button>
        </div>}
      </section>
      {published && (step===0 || step===3 || expanded) && !(welcome && !published.items.length) && <Recovery live={published} draft={draft} products={products} canEdit={canEdit} apply={async next=>{
        setUndo(undefined);
        set({...next,design:next.design,studio:next.studio});
        setFee(String(next.feeBp/100)); setApplied(a=>a+1);clearFilters();setDiscover(false);
        const ok=await flush();if(ok)goTo(0);return ok;
      }}/>}
      <nav aria-label="Store builder steps">
        <ol className={css.steps}>
          {STEPS.map((label, i) => <li key={label}>
            <button type="button" aria-current={i === step ? "step" : undefined} onClick={() => goTo(i)}>
              <span>{i + 1}</span>{label}
            </button>
          </li>)}
        </ol>
        {step===2 && route==="ai" && <button type="button" className={css.moreTools} aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?"Hide tools":"Store tools"} {expanded?"−":"+"}</button>}
        <div className={css.utility}>
          {canEdit && <button type="button" aria-pressed={welcome} onClick={()=>{goTo(0);showWelcome(!welcome)}}>Setup guide</button>}
          {["AI assistant", "Analytics", "Orders"].map((label, i) =>
            (i === 0 || (canEdit && (i !== 2 || memoryScope))) &&
            <button type="button" key={label} aria-pressed={step === i+4} onClick={() => goTo(i+4)}>{label}</button>)}
        </div>
      </nav>
      <fieldset disabled={!canEdit} className="flex min-w-0 flex-col gap-4">

      {step === 0 && <>
        {welcome && <section className={css.welcome}>
          <h2>Set up your store</h2>
          <p>Choose a name and market, then select how you want to build. Changes save privately. Check prices, design your store and review it before publishing.</p>
          <label>Store name<input className={INPUT} placeholder="Your brand" maxLength={60} value={draft.name} onChange={e=>set({name:e.target.value})}/></label>
          <div>{(["manual","ai"] as const).map(m=><button type="button" key={m} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m==="manual"?"Choose products myself":"Build with AI"}</button>)}</div>
        </section>}
        <details className={css.destination} open={welcome || !country || undefined}>
          <summary className="flex items-center justify-between gap-3">
            <span>Delivery to {countryLabel || "your market"}{postcode ? " · " + postcode : ""}</span>
            <span className="shrink-0 underline underline-offset-4">Change</span>
          </summary>
          <div id="setup-destination" tabIndex={-1} className="max-w-[460px]"><DestinationPicker scope={memoryScope} label="Selling country" current={country} postcode={postcode} options={options} /></div>
          <p className="mt-2 text-[13px] text-slate-600" aria-live="polite">{{
            idle: "No live delivery prices for these products.", loading: "Checking live delivery prices to " + countryLabel + "…",
            ready: "Live delivery prices to " + countryLabel + ", per piece.", verification: "Verify your company to see live delivery prices.",
            limited: "Too many price checks. Wait a minute, then reload.", error: "Delivery prices are unavailable right now. Reload to try again.",
          }[phase]}</p>
        </details>
        {phase !== "ready" && <p role="status" className="text-sm text-slate-700">{checking ? "Checking delivery…" : "Delivery unavailable. Open delivery settings to check the destination."}</p>}
        {welcome ? <div className={css.next}><button type="button" className={primary} disabled={!draft.name.trim()||!country} onClick={()=>goTo(mode==="ai"?4:0)}>{mode==="ai"?"Open assistant":"Choose products"} →</button></div> : <>
        {undo && <div className={css.recovery} role="status">Product removed from draft<button type="button" onClick={()=>{set({productIds:undo.productIds,studio:undo.studio});setUndo(undefined)}}>Undo removal</button></div>}
        <div className={css.switcher} role="group" aria-label="Product lists">
          {chosen.length>0 && <button type="button" aria-pressed={selectedOnly && !discover} onClick={()=>{setDiscover(false);search("");showSelected(true)}}>Selected ({chosen.length})</button>}
          <button type="button" aria-pressed={!discover && !selectedOnly} onClick={()=>{setDiscover(false);clearFilters()}}>My Products ({products.length})</button>
          {catalogue!==undefined && (catalogue===null || catalogue.rows.length>0) && <button type="button" aria-pressed={discover} onClick={()=>{setDiscover(true);clearFilters()}}>Discover</button>}
        </div>
        <div id="setup-products" tabIndex={-1} className={css.tools}>
          <h2>{discover ? "More products" : selectedOnly ? "In your store" : "Choose products"} <span role="status">{discover ? chosen.length+" selected" : chosen.length+" selected from "+products.length+" saved products"}</span></h2>
          <input type="search" placeholder="Find by name or category" aria-label="Search products" value={query} onChange={e => search(e.target.value)} />

          {query && <button type="button" onClick={()=>search("")}>Clear search</button>}
        </div>
        {discover && catalogue !== undefined && (catalogue === null || catalogue.rows.length > 0) ? <CatalogueChoices add={id=>{setUndo(undefined);return addFromCatalogue(id)}} canEdit={canEdit} catalogue={catalogue} country={country} query={query} /> : <>
        {!visible.length && <p role="status">{!products.length ? "No eligible products. Check availability in My Products." : selectedOnly ? "No matches in this store. Try My Products to search all saved items." : "No matching saved products."}</p>}
        <div className="cc-drop-grid">
          {visible.map(p => {
            const on = draft.productIds.includes(p.id);
            const { cost } = priceProduct(p, draft, shipping);
            const ship = shipping.get(p.id);
            return <article key={p.id} data-testid={"product-" + p.id} className={"cc-drop " + (on ? "!border-navy ring-1 ring-navy" : "")}>
              <div className="cc-drop-photo"><Photo src={p.image ?? ""} alt="" /></div>
              <div className="cc-drop-body">
                <span className="cc-category">{p.category || "Dropshipping"}</span>
                <h3 title={p.title} style={{display:"block",height:"auto",maxHeight:"none",whiteSpace:"normal",color:"#0b1036",fontWeight:700}}>{p.title}</h3>
                <div className="grow" />
                <ProductFacts stock={warehouse?.[p.id]} cents={p.goodsCents}/>
                <p className="mt-3 border-t border-line pt-2.5 text-[13px] text-slate-600"><strong className="block text-[15px] text-heading">{cost != null ? usd(cost) : checking ? "Checking…" : "Not known"}</strong>Your cost with delivery</p>
                {ship?.daysMin != null && ship.daysMax != null && <p className="mt-1 text-[12px] text-slate-600">{ship.daysMin}–{ship.daysMax} days</p>}
                <button type="button" aria-pressed={on} aria-label={(on ? "Remove " : "Add ") + p.title} className={on ? "mt-3 w-full " + secondary : storeAction}
                  onClick={() => {
                    if(on && !window.confirm("Remove "+p.title+" from your private draft? The public catalogue stays unchanged."))return;
                    setUndo(on?draft:undefined);
                    set({ productIds: on ? draft.productIds.filter(x => x !== p.id) : [...draft.productIds, p.id] }); }}>{on ? "Remove" : "Add to store"}{!on && <span aria-hidden="true">↗</span>}</button>
              </div>
            </article>;
          })}
        </div>
        </>}
        <div className={css.next + " " + css.selectionAction}><button type="button" className={primary} disabled={!chosen.length} onClick={() => goTo(1)}>Review pricing ({chosen.length}) →</button></div>
      </>}</>}
      {step === 4 &&
        <StoreAgentPanel draft={draft} products={products} shipping={shipping} phase={phase} country={country} countryLabel={countryLabel}
          canEdit={canEdit} onApply={async next => {
            if(!approveReplacement(next))return false;
            setUndo(undefined);set(next); setFee(String(next.feeBp / 100)); setApplied(n => n + 1);
            const saved = await flush();
            if (saved) goTo(1);
            return saved;
          }} />}
      {(step === 1 || step === 2) && (!draft.productIds.length
        ? <Card title="No products yet"><p className="mb-3 text-sm">Add at least one product first.</p><button type="button" className={primary} onClick={() => goTo(0)}>Choose products</button></Card>
        : checking ? <Card title="Checking live delivery prices…"><p role="status" className="text-sm">Your products appear here in a moment.</p></Card>
        : <>
          {step === 1 && <>
          <div id="price-review" tabIndex={-1} className={css.priceIntro}>
            <strong>Prices in USD · Delivery to {countryLabel} included</strong>
            {suggestions && missing.length > 0 && <details>
              <summary>Review {missing.length} suggested {missing.length === 1 ? "price" : "prices"}</summary>
              <p>Only blank selling prices will change. Applying these suggestions saves your private draft.</p>
              <ul>{missing.map(p=><li key={p.id}><span>{p.title}</span><b>{usd(suggestions[p.id])}</b></li>)}</ul>
              <button type="button" className={primary} onClick={() => {set({prices:suggestions});setApplied(n=>n+1)}}>Apply to blank prices</button>
            </details>}
          </div>
          {review.live.length > 0 && !editing && <Card title={"Your products (" + review.live.length + ")"} id="saved-products">
            <p className="text-sm">Selling to {countryLabel}. Prices include delivery.</p>
            <ul className="divide-y divide-line">{review.live.map(p => <li key={p.id} className="flex items-center gap-3 py-3 text-sm">
              <Thumb p={p} size="h-12 w-12" /><strong className="min-w-0 flex-1">{p.title}</strong>
              <span className="shrink-0 text-end tabular-nums"><strong className="block">{usd(draft.prices[p.id])}</strong><span className="text-[13px] text-slate-600">You earn {usd(priceProduct(p, draft, shipping).profit!)}</span></span></li>)}</ul>
            <p className="text-[13px] text-slate-600">What you earn is after product, delivery and a {draft.feeBp / 100}% payment fee.</p>
          </Card>}
          {review.held.length > 0 && <Card title={"Left out (" + review.held.length + ")"} id="left-out"><ul className="divide-y divide-line">{review.held.map(h => <li key={h.id} className="py-3 text-sm"><strong className="block">{h.title}</strong>{h.reason}</li>)}</ul></Card>}
          {chosen.length > 0 && <div><button type="button" className={secondary} aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? "Show price summary" : "Edit prices"}</button></div>}
          {editing && <>
            <details className={css.extra}><summary>Payment fee · {draft.feeBp/100}% · Set margins in bulk</summary><div className="grid max-w-[760px] gap-5 @min-[760px]/workspace:grid-cols-2">
              <Field label="Fee your payment provider takes (%)" hint="3% is an estimate. Replace it with your provider's rate." error={feeBad && "Enter a fee from 0 to 20."}>
                <input id="setup-prices" className={INPUT} inputMode="decimal" value={fee} aria-invalid={feeBad} onChange={e => { setFee(e.target.value); const n = hundredths(e.target.value); if (n >= 0 && n <= 2000) { set({ feeBp: n }); } }} />
              </Field>
              <div>
                <Field label="Margin for all products (%)" hint="Your profit as a share of the selling price, after every cost." error={allBad && "Enter a margin from 1 to 90."}>
                  <input className={INPUT} inputMode="decimal" value={allMargin} aria-invalid={allBad} onChange={e => setAllMargin(e.target.value)} />
                </Field>
                <button type="button" className={"mt-2 " + secondary} disabled={!marginOf(allMargin)} onClick={applyMargin}>Apply to all products</button>
              </div>
            </div></details>
            {chosen.map(p => <PriceCard key={p.id + applied} p={p} draft={draft} shipping={shipping} checking={checking} countryLabel={countryLabel} set={c => setPrice(p.id, c)} />)}
          </>}
          <div className={css.next}><button type="button" className={primary} onClick={()=>goTo(2)}>Design website →</button></div>
          </>}
          {step === 2 && <>
          {!previewReady && route === "ai" && <div role="status" className={css.priceIntro}>
            <strong>Draft preview unavailable</strong>
            <p>{phase !== "ready" ? "Check delivery for the selected country." : draft.productIds.length > 20
              ? "Choose up to 20 products." : review.held.length + " of " + draft.productIds.length + " items need attention before preview."}</p>
            <button type="button" className={secondary} onClick={()=>goTo(phase !== "ready" || draft.productIds.length > 20 ? 0 : 1)}>
              {phase !== "ready" || draft.productIds.length > 20 ? "Review products" : "Review pricing"}
            </button>
          </div>}
          {route==="ai" && chosen.length>0 && <Studio draft={draft} previewReady={previewReady} products={chosen} canEdit={canEdit} apply={async changes=>{set(changes);return flush()}}/>}
          {route === "ai" && <div className={css.next}><button type="button" className={primary} onClick={()=>goTo(3)}>Review website →</button></div>}
          {review.live.length > 0 && (route === "shopify" ? <ShopifyPanel products={review.live} countryLabel={countryLabel} flush={flush} /> :
          <details className={css.extra}><summary>Export a brief to another AI</summary><Card title="Website brief"><div className="flex flex-col gap-4">
            <div className="max-w-[460px]"><Field label="Store name"><input className={INPUT} maxLength={60} value={draft.name} onChange={e => { setCopied(""); set({ name: e.target.value }); }} /></Field></div>
            <div><p className="text-[15px] font-semibold">Choose your AI</p>
              <p className="mb-3 mt-1 text-[13px] text-slate-600">We copy a message with your products and prices, then open the AI. Paste the message there and send it.</p>
              <div className="grid max-w-[620px] grid-cols-2 gap-2 @min-[520px]/workspace:grid-cols-4">
                {ASSISTANTS.map(([name, href]) => <button key={name} type="button" className={primary} onClick={() => void openAi(name, href)}>{name}</button>)}
              </div>
              <p role="status" className="mt-3 min-h-5 text-sm font-semibold">{copied}</p></div>
            <div className="flex flex-wrap gap-x-5">
              <button type="button" className={link} aria-expanded={showMessage} onClick={() => setShowMessage(!showMessage)}>{showMessage ? "Hide message" : "See the message"}</button>
              <button type="button" className={link} onClick={() => void copy()}>Copy message only</button>
            </div>
            {showMessage && <Field label="Message for your AI" hint="Your costs and margins are not in it.">
              <textarea readOnly rows={12} className={INPUT + " py-2 font-normal"} value={brief} onFocus={e => e.target.select()} />
            </Field>}
          </div></Card></details>)}
          {review.live.length > 0 && <div><button type="button" className={link} onClick={() => { setCopied(""); setRoute(route === "ai" ? "shopify" : "ai"); }}>{route === "ai" ? "Have a Shopify store? Send your products there" : "Build with AI instead"}</button></div>}
          </>}
        </>)}
      {step === 3 && route === "ai" && <HostedStorePanel scope={memoryScope} draft={draft} set={patch => {
        set(patch);
        if (patch.prices) setApplied(n => n + 1);
      }} flush={flush} review={review} phase={phase} canEdit={canEdit} />}
      </fieldset>
      {canEdit && step === 5 && <div className={css.reports}><StoreInsights/></div>}
      {canEdit && step === 6 && memoryScope && <MerchantOrders key={memoryScope} scope={memoryScope} />}
    </div>
  );
}
