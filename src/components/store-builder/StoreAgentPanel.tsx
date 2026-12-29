"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { StoreConversation } from "./StoreConversation";
import { Card } from "@/components/detail";
import { buttonClass } from "@/components/catalogue/parts";
import { StoreCanvas } from "./StoreCanvas";
import { checkStoreProposal } from "@/app/dropship/store-builder/review-actions";
import { previewOf } from "@/lib/store-conversation";
import { designScore } from "@/lib/design-score";
import { themes } from "@/lib/store-design";
import type { Slug } from "@/lib/store-pages";
import css from "./StoreAgentPanel.module.css";
import { usd } from "@/lib/dropship";
import { generateStoreConcept } from "@/app/dropship/store-builder/hosted-actions";
import { prepareStore, canApply, validatePreferences, visualBrief, type Visuals, type Preferences, type Proposal } from "@/lib/store-agent";
import type { Draft, ShippingMap, StoreProduct, Theme } from "@/lib/store-builder";

const input = "mt-1 min-h-11 w-full rounded-control border border-[#CBD2DC] bg-white px-3 text-sm";
const primary = buttonClass.primary + " min-h-11 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = buttonClass.secondary + " min-h-11";
const styles: {value:Theme; label:string}[] = [
  {value:"sea",label:"Modern"}, {value:"rose",label:"Boutique"},
  {value:"lime",label:"Natural"}, {value:"clay",label:"Warm minimal"},
];

type Props = {
  previewOnly?: boolean;
  draft: Draft; products: StoreProduct[]; shipping: ShippingMap;
  phase: string; country: string; countryLabel: string; canEdit: boolean;
  onApply: (draft: Draft) => Promise<boolean>;
};

export function StoreAgentPanel({ previewOnly, draft, products, shipping, phase, country, countryLabel, canEdit, onApply }: Props) {
  const [prefs, setPrefs] = useState<Preferences>({ name: draft.name, focus: previewOnly ? products[0]?.category ?? "" : "", count: previewOnly ? 1 : 5, marginBp: 2500, theme: draft.theme });
  const [brief, setBrief] = useState("");
  const [keepDesign, setKeepDesign] = useState(!!draft.design);
  const [review, setReview] = useState<{
    offer: Proposal;
    visuals?: Visuals;
    store: NonNullable<ReturnType<typeof previewOf>>;
    approved: boolean;
  }>();
  const [message, setMessage] = useState("");
  const [applying, setApplying] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [detail, setDetail] = useState(0);
  const [page, setPage] = useState<Slug>();
  const viewport = useRef<HTMLDivElement>(null);
  const categories = [...new Set(products.map(x => x.category.trim().replace(/\s+/g, " ")).filter(Boolean))].sort();
  const proposal = review?.offer;
  const busy = generating || applying;
  const generation = useRef(0);
  const saving = useRef(false);
  // Include quote changes even when rounding would produce the same retail price.
  const snapshot = JSON.stringify([draft, products, products.map(p => shipping.get(p.id)), phase, country, canEdit, previewOnly]);
  useLayoutEffect(() => {
    setReview(undefined);
    return () => { generation.current++; };
  }, [snapshot]);
  const edit = (patch: Partial<Preferences>) => {
    generation.current++;
    setPrefs(p => ({...p,...patch}));
    setReview(undefined);
    setMessage("");
  };
  const compute = (modelConcept?: unknown, visuals?: Visuals) => prepareStore({
    products, shipping, phase, current: draft, country, preferences: prefs, modelConcept, keepDesign, visuals,
  });
  const show = (offer: Proposal, visuals?: Visuals) => {
    if (!offer.lines.length) {
      setMessage(offer.excluded[0]?.reason || "No eligible products match these settings. Check My Products and the category.");
      return;
    }
    const store = previewOf(offer.draft, products);
    if (!store) throw Error("Check the approved photos, store details and prices before reviewing.");
    setDetail(0);
    setPage(undefined);
    setReview({ offer, store, visuals, approved: false });
  };
  const prepare = async (withGPT: boolean) => {
    if (!canEdit || phase !== "ready" || busy) return;
    const request = ++generation.current;
    setMessage("");
    setReview(undefined);
    try {
      const plan = compute();
      if (!plan.lines.length || !withGPT) return show(plan);
      const { name, focus, theme } = validatePreferences(prefs, products);
      const style = !previewOnly && !(keepDesign && draft.design) && brief.trim() ? visualBrief(brief) : undefined;
      setGenerating(true);
      const result = await generateStoreConcept({name, focus, country, theme, ...(style && {brief: style})}).catch(() => null);
      if (generation.current !== request) {
        setMessage("The selection or brief changed. Prepare a new proposal.");
        return;
      }
      if (!result?.ok) {
        setMessage(result?.message || "GPT is unavailable. Try the guided option.");
        return;
      }
      if (!!style !== !!result.visuals) throw Error("Incomplete design. Try again or use the guided option.");
      show(compute(result.concept, result.visuals), result.visuals);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not prepare your store.");
    } finally {
      setGenerating(false);
    }
  };
  const apply = async () => {
    if (previewOnly || !canEdit || !review?.approved || !proposal || busy || saving.current) return;
    const request = generation.current;
    saving.current = true;
    setApplying(true);
    setMessage("");
    let started = false;
    try {
      const ids = proposal.draft.productIds;
      const fresh = await checkStoreProposal(draft, ids);
      if (generation.current !== request || !fresh || fresh.length !== ids.length ||
          fresh.some((item, i) => {
            const seen = products.find(p => p.id === ids[i]);
            return !seen || !item || item.id !== ids[i] ||
              Object.entries(seen).some(([k,v]) => item[k as keyof StoreProduct] !== v);
          }) || !canApply(proposal, compute(proposal.source === "model-assisted" ? proposal.concept : undefined, review.visuals))) {
        throw Error();
      }
      started = true;
      if (!await onApply(proposal.draft)) throw Error();
    } catch {
      setMessage(started
        ? "The save could not be confirmed. Check the save status above before continuing."
        : "Could not verify this draft, stock or pricing. Refresh Store Builder and review a new proposal. Nothing was saved.");
    } finally {
      setReview(undefined);
      saving.current = false;
      setApplying(false);
    }
  };
  const removed = proposal ? draft.productIds.filter(id => !proposal.draft.productIds.includes(id)) : [];
  const score = review && designScore(review.store, review.store.products);
  const themeName = themes.find(t => t.id === review?.store.design.preset)?.name;
  return <Card title="Store assistant">
    {!previewOnly && <StoreConversation draft={draft} products={products} shipping={shipping} phase={phase} countryLabel={countryLabel} canEdit={canEdit&&!generating&&!applying} onApply={async next=>{setReview(undefined);return onApply(next)}}/>}
    <details open={previewOnly || undefined}>
    <summary className="my-2 min-h-11 cursor-pointer py-3 text-sm font-semibold">Use a detailed design brief</summary>
    <p className="mb-4 text-sm text-slate-600">Build from the dropshipping items you selected in My Products. Prices include verified delivery to {countryLabel}. Review the proposed store before saving.</p>
    <fieldset disabled={applying} className="grid min-w-0 gap-4 @min-[760px]/workspace:grid-cols-2">
      <label className="text-sm font-semibold">Your brand name
        <input id="agent-brand" className={input} value={prefs.name} maxLength={60} placeholder="Or leave blank for a suggestion" onChange={e=>edit({name:e.target.value})}/>
      </label>
      <label className="text-sm font-semibold">Product category
        <select className={input} value={prefs.focus} onChange={e=>edit({focus:e.target.value})}><option value="">All available categories</option>{categories.map(c=><option key={c} value={c}>{c}</option>)}</select>
      </label>
      <label className="text-sm font-semibold">Number of products
        <input disabled={previewOnly} className={input} type="number" min={1} max={20} value={prefs.count} onChange={e=>edit({count:Number(e.target.value)})}/>
      </label>
      <label className="text-sm font-semibold">Minimum margin (%)
        <input className={input} type="number" min={15} max={70} step={1} value={prefs.marginBp/100} onChange={e=>edit({marginBp:Math.round(Number(e.target.value)*100)})}/>
      </label>
      <label className="text-sm font-semibold">Visual style
        <select className={input} value={keepDesign && draft.design ? "keep" : prefs.theme} onChange={e=>{
          const choice = e.target.value;
          setKeepDesign(choice === "keep");
          edit({theme: choice === "keep" ? draft.theme : choice as Theme});
        }}>
          {draft.design && <option value="keep">Keep my current design</option>}{styles.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}</select>
      </label>
      {!previewOnly && !(keepDesign && draft.design) && <label className="text-sm font-semibold">
        Design brief for GPT (optional)
        <input className={input} aria-describedby="brief-help" maxLength={240} value={brief}
          placeholder="Ivory background, deep teal, airy layout"
          onChange={e => { setBrief(e.target.value); edit({}); }} />
        <span id="brief-help" className="mt-1 block text-xs font-normal text-slate-600">Describe colours, type or layout. Leave out private details. Guided uses the visual style only.</span>
      </label>}
      <div className="flex flex-wrap gap-2 self-end"><button type="button" className={primary} disabled={generating || applying || !canEdit || phase!=="ready"} onClick={() => void prepare(true)}>{generating?"Generating…":"Generate with GPT"}</button><button type="button" className={secondary} disabled={generating||applying||!canEdit||phase!=="ready"} onClick={() => void prepare(false)}>Guided option</button></div>
    </fieldset>
    </details>
    {generating && <p role="status" className="mt-3 text-sm">Preparing your private concept. Editing this brief will cancel the result.</p>}
    {phase!=="ready" && <p className="mt-3 text-sm text-slate-600" role="status">Waiting for verified delivery quotes. Estimates and missing quotes cannot be used by this pilot.</p>}
    {message && <p role="alert" className="mt-3 text-sm text-red-800">{message}</p>}
    {review && proposal && <div className={css.review}>
      <section aria-label="Private storefront preview" className={css.preview}>
        <header>
          <div>
            <strong>{themeName} · {proposal.source === "model-assisted" ? "GPT concept" : "Guided concept"}</strong>
            <span>Private preview · Checkout off</span>
          </div>
          <button type="button" disabled={!detail && !page} onClick={() => {
            setPage(undefined); setDetail(0); viewport.current?.scrollTo(0, 0);
          }}>Store home</button>
        </header>
        {review.visuals && <div className={css.palette}>
          <span style={{background:review.store.design.paper}} />{review.store.design.paper}
          <span style={{background:review.store.design.accent}} />{review.store.design.accent}
          <strong>{review.store.design.font} · {review.store.design.frame} · {review.store.design.columns} columns</strong>
          {review.visuals.accent !== review.store.design.accent && <small>Accent adjusted for contrast</small>}
        </div>}
        <div className={css.viewport} ref={viewport} tabIndex={0} role="region" aria-label="Explore proposed store">
          <StoreCanvas store={review.store} privateContacts detail={detail} page={page}
            onView={index => { setPage(undefined); setDetail(index); viewport.current?.scrollTo(0, 0); }}
            onPage={slug => { setPage(slug); setDetail(0); viewport.current?.scrollTo(0, 0); }} />
        </div>
      </section>
      <section className={css.summary} aria-label="Proposal review">
        <h3>{previewOnly ? "Private price review" : "Review your private draft"}</h3>
        <p>{proposal.lines.length} of {proposal.requestedCount} requested · {countryLabel} · USD with delivery</p>
        {score && <details className={css.score}>
          <summary>Design score · {score.score}/100</summary>
          {score.checks.map(check => <p key={check.label}>
            <strong>{check.label} · {check.ok ? check.points : 0}/{check.points}</strong>
            <br />{check.detail}
          </p>)}
          <p>Open the score in Store Studio after saving to preview changes. These checks do not predict sales.</p>
        </details>}
        <ul>{proposal.lines.map(p => {
          const prior = draft.country === country && draft.productIds.includes(p.id) && draft.prices[p.id];
          return <li key={p.id}><span>{p.title}</span><div>
            {prior && prior !== p.price ? <del>{usd(prior)}</del> : null}
            <strong>{usd(p.price)}</strong>
            <span>{(p.marginBp/100).toFixed(1)}% margin</span>
          </div></li>;
        })}</ul>
        {removed.length > 0 && <div className={css.removed}>
          <strong>Leaving this draft ({removed.length})</strong>
          {removed.map(id => <p key={id}>{products.find(p => p.id === id)?.title || "Previously selected product no longer available"}</p>)}
          <p>Product-specific edits for these items will leave the draft. My Products stays unchanged.</p>
        </div>}
        {proposal.excluded.length > 0 && <details><summary>{proposal.excluded.length} excluded</summary>
          {proposal.excluded.map((p,i) => <p key={i}>{p.title} · {p.reason}</p>)}</details>}
        {!previewOnly && <>
          <p>Contact details, returns and fees stay unchanged. This saves a private draft only.</p>
          <label><input type="checkbox" checked={review.approved} disabled={busy}
            onChange={e => setReview({...review, approved: e.currentTarget.checked})}/>
            I approve this design, selection and prices for my private draft.
          </label>
          <button type="button" className={primary} disabled={!review.approved || busy || !canEdit || phase !== "ready"} onClick={apply}>
            {applying ? "Checking and saving…" : "Apply and save draft"}
          </button>
        </>}
        <button type="button" className={secondary} disabled={applying} onClick={() => setReview(undefined)}>Discard proposal</button>
      </section>
    </div>}
  </Card>;
}
