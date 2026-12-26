"use client";

import { useState } from "react";
import { Card } from "@/components/detail";
import { buttonClass } from "@/components/catalogue/parts";
import { Photo } from "@/components/catalogue/Photo";
import { usd } from "@/lib/dropship";
import { prepareStore, canApply, previewStore, type Preferences, type Proposal } from "@/lib/store-agent";
import type { Draft, ShippingMap, StoreProduct, Theme } from "@/lib/store-builder";

const input = "mt-1 min-h-11 w-full rounded-control border border-[#CBD2DC] bg-white px-3 text-sm";
const primary = buttonClass.primary + " min-h-11 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = buttonClass.secondary + " min-h-11";
const colors: Record<Theme, string> = { sea: "#194c60", rose: "#864c5c", lime: "#465b33", clay: "#85553e" };
const styles: {value:Theme; label:string}[] = [
  {value:"sea",label:"Modern"}, {value:"rose",label:"Boutique"},
  {value:"lime",label:"Natural"}, {value:"clay",label:"Warm minimal"},
];

type Props = {
  draft: Draft; products: StoreProduct[]; shipping: ShippingMap;
  phase: string; country: string; countryLabel: string; canEdit: boolean;
  onApply: (draft: Draft) => Promise<boolean>;
};

export function StoreAgentPanel({ draft, products, shipping, phase, country, countryLabel, canEdit, onApply }: Props) {
  const [prefs, setPrefs] = useState<Preferences>({ name: draft.name, focus: "", count: 5, marginBp: 2500, theme: draft.theme });
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [message, setMessage] = useState("");
  const [applying, setApplying] = useState(false);
  const categories = [...new Set(products.map(x => x.category.trim().replace(/\s+/g, " ")).filter(Boolean))].sort();
  const edit = (patch: Partial<Preferences>) => { setPrefs(p => ({...p,...patch})); setProposal(null); setMessage(""); };
  const compute = () => prepareStore({ products, shipping, phase, current: draft, country, preferences: prefs });
  const prepare = () => {
    setProposal(null); setMessage("");
    try { setProposal(compute()); } catch (e) { setMessage(e instanceof Error ? e.message : "Could not prepare your store."); }
  };
  const apply = async () => {
    if (!canEdit || !proposal || applying) return;
    try {
      if (!canApply(proposal, compute())) { setProposal(null); setMessage("Your draft or product quotes changed. Review a fresh proposal."); return; }
    } catch { setProposal(null); setMessage("Fresh delivery quotes are required. Nothing was applied."); return; }
    setApplying(true);
    try {
      const saved = await onApply(proposal.draft);
      if (!saved) { setProposal(null); setMessage("The draft was not saved. Check the save status above before continuing."); }
    } catch {
      setProposal(null); setMessage("The draft save could not be verified. Check the save status above before continuing.");
    } finally { setApplying(false); }
  };
  const preview = proposal && previewStore(proposal);
  return <Card title="Store Agent — guided pilot">
    <p className="mb-4 text-sm text-slate-600">Prepare a store from eligible dropshipping products and verified delivery quotes to {countryLabel}. Guided recommendations are rule-based in this pilot; review before saving.</p>
    <div className="grid gap-4 @min-[760px]/workspace:grid-cols-2">
      <label className="text-sm font-semibold">Your brand name
        <input className={input} value={prefs.name} maxLength={60} placeholder="Or leave blank for a suggestion" onChange={e=>edit({name:e.target.value})}/>
      </label>
      <label className="text-sm font-semibold">Product category
        <select className={input} value={prefs.focus} onChange={e=>edit({focus:e.target.value})}><option value="">All available categories</option>{categories.map(c=><option key={c} value={c}>{c}</option>)}</select>
      </label>
      <label className="text-sm font-semibold">Number of products
        <input className={input} type="number" min={1} max={20} value={prefs.count} onChange={e=>edit({count:Number(e.target.value)})}/>
      </label>
      <label className="text-sm font-semibold">Minimum margin (%)
        <input className={input} type="number" min={15} max={70} step={1} value={prefs.marginBp/100} onChange={e=>edit({marginBp:Math.round(Number(e.target.value)*100)})}/>
      </label>
      <label className="text-sm font-semibold">Visual style
        <select className={input} value={prefs.theme} onChange={e=>edit({theme:e.target.value as Theme})}>{styles.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}</select>
      </label>
      <div className="self-end"><button type="button" className={primary} disabled={applying || !canEdit || phase!=="ready"} onClick={prepare}>Prepare store proposal</button></div>
    </div>
    {phase!=="ready" && <p className="mt-3 text-sm text-slate-600" role="status">Waiting for verified delivery quotes. Estimates and missing quotes cannot be used by this pilot.</p>}
    {message && <p role="alert" className="mt-3 text-sm text-red-800">{message}</p>}
    {proposal && preview && <div className="mt-5 flex flex-col gap-4">
      <section aria-label="Private storefront preview" className="overflow-hidden rounded-card border border-line">
        <div style={{backgroundColor:colors[preview.theme]}} className="p-6 text-white">
          <p className="text-xs uppercase tracking-widest">Private preview · checkout off</p>
          <h2 className="mt-2 text-2xl font-bold">{preview.name}</h2>
          <p className="mt-1 text-sm">{preview.headline}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 p-3 @min-[760px]/workspace:grid-cols-3">
          {preview.items.map((item,i)=><div key={proposal.lines[i].id} className="overflow-hidden rounded-control border border-line bg-white">
            <div className="grid aspect-square place-items-center bg-[#f3f7fc]"><Photo src={item.image??""} alt=""/></div>
            <div className="p-3"><p className="text-xs text-slate-600">{item.category}</p><p className="text-sm font-semibold">{item.title}</p><p className="mt-2 font-bold">{usd(item.price)}</p></div>
          </div>)}
        </div>
      </section>
      <div className="text-sm">
        <h3 className="font-semibold">Review changes to your saved store draft</h3>
        <p className="mt-1 text-slate-600">Proposes {proposal.lines.length} of {proposal.requestedCount} products. Applying replaces the selected products, selling prices, brand, headline and style; existing contact, returns and payment fee stay unchanged.</p>
        <ul className="mt-2 divide-y divide-line">{proposal.lines.map(p=><li key={p.id} className="flex justify-between gap-3 py-2"><span>{p.title}</span><span className="shrink-0 text-end tabular-nums"><strong>{usd(p.price)}</strong><br/><span className="text-slate-600">{(p.marginBp/100).toFixed(1)}% margin</span></span></li>)}</ul>
        {proposal.excluded.length>0 && <details className="mt-2"><summary>{proposal.excluded.length} products excluded</summary><ul className="mt-1">{proposal.excluded.map((p,i)=><li key={i}>{p.title}: {p.reason}</li>)}</ul></details>}
      </div>
      <div className="flex flex-wrap gap-2"><button type="button" className={primary} disabled={applying || !proposal.lines.length || !canEdit || phase!=="ready"} onClick={apply}>{applying ? "Saving draft…" : "Apply and save draft"}</button><button type="button" className={secondary} disabled={applying} onClick={()=>setProposal(null)}>Discard proposal</button></div>
      <p className="text-xs text-slate-600">No website is published, no payment account is connected, and no order is placed. Existing Shopify draft workflow remains available.</p>
    </div>}
  </Card>;
}
