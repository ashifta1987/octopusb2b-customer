"use client";
import { useEffect,useState,useCallback } from "react";
import { useRouter } from "next/navigation";
import { PaymentReview } from "./PaymentReview";
import { Readiness, DomainSetup } from "./Readiness";
import { verified, type InventoryReport } from "@/lib/store-readiness";
import { LaunchReview } from "./LaunchReview";
import { launchChecks } from "@/lib/store-review";
import { Card } from "@/components/detail";
import { buttonClass } from "@/components/catalogue/parts";
import { hostedStoreStatus,publishHostedStore,unpublishHostedStore } from "@/app/dropship/store-builder/hosted-actions";
import type { Draft,Review } from "@/lib/store-builder";

export function HostedStorePanel({scope,draft,set,flush,review,phase,canEdit}:{scope:string;draft:Draft;set:(patch:Partial<Draft>)=>void;flush:()=>Promise<boolean>;review:Review;phase:string;canEdit:boolean}) {
  const router=useRouter();
  const [handle,setHandle]=useState<string|null>(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("Checking hosted storefront…"),[loaded,setLoaded]=useState(false);
  useEffect(()=>{let active=true;hostedStoreStatus().then(r=>{if(!active)return;if(r.ok){setHandle(r.handle);setLoaded(true);setMessage("");}else setMessage(r.message);}).catch(()=>{if(active)setMessage("Could not check hosted storefront.");});return()=>{active=false;};},[]);
  const [report,setReport]=useState<InventoryReport>();
  const [reviewed,setReviewed]=useState<number|null>(null);
  useEffect(()=>{setReport(undefined);setReviewed(null);setConfirmed(false)},[draft,phase,canEdit,handle]);
  const updateReport=useCallback((next?:InventoryReport)=>{setConfirmed(false);setReport(next)},[]);
  const [previous,setPrevious]=useState<string[]>([]),[removed,setRemoved]=useState<string[]>([]);
  const [accepted,accept]=useState(false);
  const current=verified(report,draft) && reviewed === report?.revision;
  const ready=current&&(!removed.length||accepted)&&loaded&&canEdit&&launchChecks(draft,review,phase).every(c=>c.ok);
  const publish=async()=>{if(!ready||!confirmed||busy||!report)return;setBusy(true);setMessage("");try{
    if(!await flush()){setMessage("Save the draft before publishing.");return;}
    const r=await publishHostedStore(draft,report,previous,accepted?removed:[]);
    updateReport();
    if(r.ok){router.refresh();setHandle(r.handle);setConfirmed(false);setReviewed(null);accept(false);setMessage("Your catalogue website is published. Checkout remains off.");}else setMessage(r.message);
  }catch{updateReport();setMessage("Publishing could not be verified. Reload before retrying.");}finally{setBusy(false);}};
  const unpublish=async()=>{if(busy||!canEdit||!handle)return;setBusy(true);try{const r=await unpublishHostedStore();if(r.ok){router.refresh();setHandle(null);setMessage("Storefront unpublished.");}else setMessage(r.message);}catch{setMessage("Could not verify unpublishing.");}finally{setBusy(false);}};
  const field="mt-1 min-h-11 w-full rounded-control border border-[#CBD2DC] bg-white px-3 text-sm";
  return <Card title="Review and publish"><div className="flex flex-col gap-4">
    <p className="text-sm text-slate-600">Generate a branded catalogue website on Octopus hosting. Your store uses the reviewed products, prices and current dropshipping availability. Online payment and order collection are not enabled.</p>
    {handle&&<div className="rounded-control border border-line p-3"><strong className="block text-sm">Current public catalogue</strong><a href={"/s/"+handle} target="_blank" rel="noreferrer" className="mt-2 block break-all text-sm font-semibold text-[#275dab] underline">Open your website</a><button type="button" className={buttonClass.secondary+" mt-3 min-h-11 disabled:opacity-50"} disabled={busy||!canEdit} onClick={()=>{if(window.confirm("Take the public website offline? This keeps the private draft."))void unpublish()}}>Unpublish website</button></div>}
    <label className="text-sm font-semibold">Store name<input id="setup-name" className={field} value={draft.name} maxLength={60} disabled={busy} onChange={e=>set({name:e.target.value})}/></label>
    <label className="text-sm font-semibold">Public support email<input id="setup-support" type="email" className={field} value={draft.email} maxLength={200} disabled={busy} onChange={e=>set({email:e.target.value})}/></label>
    <label className="text-sm font-semibold">Public returns policy<textarea id="setup-returns" className={field+" py-2"} rows={4} value={draft.returns} maxLength={1000} disabled={busy} onChange={e=>set({returns:e.target.value})}/></label>
    <div role="status" className="rounded-xl bg-slate-50 p-4 text-sm">
      <strong>{ready ? "Ready for your approval" : "Publication checks pending"}</strong>
      <ol className="mt-2 space-y-1">
        <li>1. Draft details · {launchChecks(draft,review,phase).every(c=>c.ok) ? "Complete" : "Finish the checklist below"}</li>
        <li>2. Stock and prices · {verified(report,draft) ? "Verified" : "Check required"}</li>
        <li>3. Saved website · {current ? "Reviewed" : "Review the verified version"}</li>
      </ol>
    </div>
    {canEdit && !!draft.productIds.length && <Readiness key={JSON.stringify([draft,phase,handle])}
      draft={draft} set={set} report={report} change={updateReport} disabled={busy} />}
    <LaunchReview onReview={(revision,ids=[],deletions=[])=>{setConfirmed(false);accept(false);setPrevious(ids);setRemoved(deletions);setReviewed(revision)}} key={JSON.stringify([draft,handle,phase,review.live.map(p=>p.id)])} draft={draft} review={review} phase={phase} enabled={loaded&&canEdit&&!busy} />

    {!current && <p className="text-sm text-slate-600">To enable catalogue approval, check stock and prices and review the same saved website revision. Checks expire after five minutes.</p>}
    {current && removed.length>0 && <label className="flex items-center gap-3 rounded-xl bg-red-50 p-4 text-sm font-bold text-red-900">
      <input type="checkbox" disabled={busy} checked={accepted} onChange={e=>{accept(e.target.checked);setConfirmed(false)}}/>
      I confirm removing {removed.length} products from the public catalogue ({previous.length} → {draft.productIds.length}).
    </label>}
    {draft.studio?.searchable&&<p className="text-sm font-semibold">This publication allows search engines to index your public store.</p>}
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirmed} disabled={!ready||busy} onChange={e=>setConfirmed(e.target.checked)}/><span>I approve publishing my design, uploaded artwork, descriptions, collections, enabled pages, navigation, search settings, headline, store name, support email, returns policy, selected product photos and selling prices as a public catalogue. Checkout remains disabled.</span></label>
    <button type="button" className={buttonClass.primary+" min-h-11 disabled:opacity-50"} disabled={!ready||!confirmed||busy} onClick={publish}>{busy?"Working…":handle?"Update public website":"Generate and publish website"}</button>
    {message&&<p role="status" className="text-sm text-slate-700">{message}</p>}
    <details><summary className="min-h-11 cursor-pointer py-3 font-semibold">Domain and payment settings · Checkout off</summary>
      <DomainSetup handle={handle} />
    {canEdit && scope && <PaymentReview key={JSON.stringify([scope,draft,handle])}
      scope={scope} draft={draft} report={report} disabled={busy} />}
    </details>
  </div></Card>;
}
