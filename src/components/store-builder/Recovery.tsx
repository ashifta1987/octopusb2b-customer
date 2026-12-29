"use client";
import { useEffect, useRef, useState } from "react";
import { draftVersions } from "@/app/dropship/store-builder/recovery-actions";
import { restoreSelection,selectionDiff,type Published } from "@/lib/store-selection";
import type { Draft,StoreProduct } from "@/lib/store-builder";
import css from "./Workspace.module.css";

type Version = NonNullable<Awaited<ReturnType<typeof draftVersions>>>[number];
export function Recovery({live,draft,products,apply,canEdit}:{live:Published;draft:Draft;products:StoreProduct[];apply:(next:Draft)=>Promise<boolean>;canEdit:boolean}){
 const modal=useRef<HTMLDialogElement>(null);
 const [versions,list]=useState<Version[]|null>();
 const [choice,choose]=useState<Version>();
 const [busy,wait]=useState(false);
 const [message,notify]=useState("");
 useEffect(()=>{if(!message)return;const timer=setTimeout(()=>notify(""),6000);return ()=>clearTimeout(timer)},[message]);
 const diff=selectionDiff(live,draft);
 const eligible=new Set(products.map(p=>p.id));
 const restored=restoreSelection(live,draft.country,eligible);
 const next=choice?.draft ?? (restored ? {...draft,...restored} : null);
 const blocked=!next || next.country!==draft.country || next.productIds.length>20 || next.productIds.some(id=>!eligible.has(id));
 const title=(id:string)=>products.find(p=>p.id===id)?.title||live.items.find(p=>p.id===id)?.title||"Unavailable product";
 async function recover(){
   if(busy||blocked||!next||!canEdit)return;
   wait(true);
   try{
     if(await apply(next)){modal.current?.close();notify("Private draft saved. Check delivery and prices before publishing.")}
     else notify("Save failed. Check the save status and reload before retrying.");
   }finally{wait(false)}
 }
 return <section className={css.recovery} data-warning={diff.removed.length>0}>
  <div><strong>Published {live.items.length} · Draft {draft.productIds.length}</strong>
   {diff.removed.length>0 && <p role="alert">Publishing would remove {diff.removed.length} {diff.removed.length===1?"product":"products"}.</p>}
   {(diff.added.length>0||diff.changed.length>0||diff.reordered)&&<p>{diff.added.length} added · {diff.changed.length} repriced{diff.reordered?" · Order changed":""}</p>}
  </div>
  {canEdit && <button type="button" onClick={()=>{choose(undefined);notify("");list(undefined);modal.current?.showModal();void draftVersions().then(list).catch(()=>list(null))}}>Compare & restore</button>}
  {message&&<p role="status">{message}</p>}
  <dialog ref={modal} aria-label="Restore private draft" onCancel={e=>{if(busy)e.preventDefault()}}>
   <header><strong>Restore private draft</strong><button type="button" disabled={busy} onClick={()=>modal.current?.close()}>Close</button></header>
   <p>Review the replacement before saving. Your public website stays unchanged.</p>
   <label>Restore from
    <select disabled={busy} value={choice?.revision??"live"} onChange={e=>{choose(versions?.find(v=>String(v.revision)===e.target.value));notify("")}}>
     <option value="live">Published selection and prices</option>
     {versions?.map(v=><option value={v.revision} key={v.revision}>Draft {v.revision} · {v.draft.productIds.length} products · {new Date(v.at).toLocaleString()}</option>)}
    </select>
   </label>
   {versions===undefined?<p>Loading previous drafts…</p>:versions===null?<p>Previous drafts could not be loaded.</p>:!versions.length?<p>No earlier snapshots yet.</p>:null}
   {choice?<p>Full draft · {choice.draft.name} · {choice.draft.country} · Replaces design, contact, returns, products and prices.</p>:<p>Restores the published product order and prices. Keeps current design and contact details.</p>}
   {blocked&&<p role="alert">Restore unavailable. Check the original destination and eligibility of every product in My Products. Nothing will be silently skipped.</p>}
   {next&&<><h3>{draft.productIds.length} → {next.productIds.length} products</h3>
    <ul>{Array.from(new Set([...next.productIds,...draft.productIds])).map(id=>
     <li key={id}><span>{title(id)}</span><b>
       {draft.productIds.includes(id)&&draft.prices[id]!==next.prices[id]&&draft.prices[id] ? "$"+(draft.prices[id]/100).toFixed(2)+" → " : ""}{!next.productIds.includes(id)?"Remove":(draft.productIds.includes(id)?"":"Add · ")+(next.prices[id]?"$"+(next.prices[id]/100).toFixed(2):"Unpriced")}</b></li>)}</ul></>}
   {message&&<p role="status">{message}</p>}
   <button type="button" disabled={busy||blocked||!canEdit} onClick={recover}>{busy?"Saving…":"Restore to private draft"}</button>
  </dialog>
 </section>
}
