"use client";
import {useState,useRef} from "react";
import {restartStore} from "@/app/dropship/store-builder/restart-actions";
import css from "./Workspace.module.css";

export function RestartStore({revision,publishedAt,count,disabled,current}:{revision:number;publishedAt:string|null;count:number;disabled:boolean;current:string}){
  const modal=useRef<HTMLDialogElement>(null);
  const [name,rename]=useState("Demo Store"),[confirmation,confirm]=useState(""),[amount,copy]=useState(0);
  const [busy,wait]=useState(false),[error,fail]=useState(false);
  const ready=!disabled&&!busy&&confirmation==="RESET"&&name.trim()&&name.trim()!==current.trim();
  async function restart(){
    if(!ready)return;
    wait(true);
    try{
      if(await restartStore(revision,publishedAt,confirmation,name.trim(),amount)){
        window.location.replace("/dropship/store-builder");return;
      }
    }catch{}
    fail(true);wait(false);confirm("");
  }
  return <div className={css.restart}>
    <button type="button" disabled={disabled} onClick={()=>{confirm("");copy(0);fail(false);modal.current?.showModal()}}>Reset & start new store</button>
    <dialog ref={modal} aria-label="Reset store" onCancel={e=>{if(busy)e.preventDefault()}}>
      <h2>Start a new private store</h2>
      <p>Replace <strong>{current||"the current draft"}</strong>. The previous draft stays in version history for up to 20 edits. Your products and orders stay in your account.</p>
      {count>0 && <p role="alert">The public catalogue with {count} products will go offline. Its old address will be retired. Restoring a draft does not restore the address.</p>}
      <label>New store name<input type="text" maxLength={60} value={name} disabled={busy} onChange={e=>rename(e.target.value)}/></label>
      {count>0 && <label>Products to copy in published order
        <select value={amount} disabled={busy} onChange={e=>copy(Number(e.target.value))}>
          <option value={0}>None · empty store</option>
          {Array.from({length:Math.min(count,20)},(_,i)=><option key={i} value={i+1}>{i+1===count?"All":"First"} {i+1} at published prices</option>)}
        </select>
      </label>}
      <p>{amount>0?"Copy published selection and market only.":"Start with an empty selection."} Branding, contact and returns details will be blank. Checkout stays off.</p>
      <label>Type RESET to confirm<input autoComplete="off" type="text" disabled={busy} value={confirmation} onChange={e=>confirm(e.target.value)}/></label>
      {name.trim()===current.trim()&&<p>Choose a different name for the new store.</p>}
      {error&&<p role="alert">Reset could not be confirmed. Reload before retrying and check ownership and product eligibility.</p>}
      <footer><button disabled={busy} type="button" onClick={()=>modal.current?.close()}>Cancel</button>
        <button disabled={!ready} type="button" onClick={restart}>{busy?"Resetting…":"Reset and create draft"}</button></footer>
    </dialog>
  </div>
}
