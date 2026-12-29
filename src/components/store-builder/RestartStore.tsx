"use client";
import {useState,useRef} from "react";
import {restartStore} from "@/app/dropship/store-builder/restart-actions";
import type { Listing } from "@/lib/store-selection";
import css from "./Workspace.module.css";

export function RestartStore({revision,publishedAt,items,disabled,current}:{revision:number;publishedAt:string|null;items:Listing[];disabled:boolean;current:string}){
  const count=items.length;
  const modal=useRef<HTMLDialogElement>(null);
  const [name,rename]=useState("Demo Store"),[confirmation,confirm]=useState(""),[ids,copy]=useState<string[]>([]);
  const [busy,wait]=useState(false),[error,fail]=useState(false);
  const ready=!disabled&&!busy&&confirmation==="RESET"&&name.trim()&&name.trim()!==current.trim();
  async function restart(){
    if(!ready)return;
    wait(true);
    try{
      if(await restartStore(revision,publishedAt,confirmation,name.trim(),ids)){
        window.location.replace("/dropship/store-builder");return;
      }
    }catch{}
    fail(true);wait(false);confirm("");
  }
  return <div className={css.restart}>
    <details><summary>Store management</summary>
    <p>Only the owner can replace this store. Your new draft starts private.</p>
    <button type="button" disabled={disabled} onClick={()=>{confirm("");copy([]);rename(current.trim()==="Demo Store"?"New store":"Demo Store");fail(false);modal.current?.showModal()}}>Reset & start new store</button></details>
    <dialog ref={modal} aria-label="Reset store" onCancel={e=>{if(busy)e.preventDefault()}}>
      <h2>Start a new private store</h2>
      <p>Replace <strong>{current||"the current draft"}</strong>. The previous draft stays in version history for up to 20 edits. Your products and orders stay in your account.</p>
      {count>0 && <p role="alert">The public catalogue with {count} products will go offline. Its old address will be retired. Restoring a draft does not restore the address.</p>}
      <label>New store name<input type="text" maxLength={60} value={name} disabled={busy} onChange={e=>rename(e.target.value)}/></label>
      {count>0 && <fieldset className={css.picks} disabled={busy}>
        <legend>Copy products at published prices</legend>
        <div><strong aria-live="polite">{ids.length} of {count} selected</strong>
          <button type="button" onClick={()=>copy(ids.length===count?[]:items.map(p=>p.id))}>{ids.length===count?"Clear all":"Select all"}</button>
        </div>
        <section aria-label="Published products">{items.map(p=><label key={p.id}>
          <input type="checkbox" checked={ids.includes(p.id)} onChange={e=>copy(e.target.checked?[...ids,p.id]:ids.filter(id=>id!==p.id))}/>
          <span>{p.title}</span><strong>US${(p.priceCents/100).toFixed(2)}</strong>
        </label>)}</section>
      </fieldset>}
      <p>{ids.length>0?"Copy published selection and market only.":"Start with an empty selection."} Branding, contact and returns details will be blank. Checkout stays off.</p>
      <label>Type RESET to confirm<input autoComplete="off" type="text" disabled={busy} value={confirmation} onChange={e=>confirm(e.target.value)}/></label>
      {name.trim()===current.trim()&&<p>Choose a different name for the new store.</p>}
      {error&&<p role="alert">Reset could not be confirmed. Reload before retrying and check ownership and product eligibility.</p>}
      <footer><button disabled={busy} type="button" onClick={()=>modal.current?.close()}>Cancel</button>
        <button disabled={!ready} type="button" onClick={restart}>{busy?"Resetting…":"Reset and create draft"}</button></footer>
    </dialog>
  </div>
}
