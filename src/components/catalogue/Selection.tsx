"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {resolveSelection} from "./resolve-products";

let pending=Promise.resolve();
let inFlight=0;
const pendingWrites=()=>inFlight>0;
const labels={saved:"Wishlist",compare:"Compare",recent:"Recently viewed"};
type List=keyof typeof labels;
type Lists=Record<List,string[]>;
const empty:Lists={saved:[],compare:[],recent:[]};
const limits={saved:60,compare:3,recent:24};
const Context=createContext({lists:empty, signed:false, change:(_list:List,_id:string)=>{}, open:(_list:List)=>{}});
const button="min-h-10 rounded-lg border border-line bg-white px-3 py-2 text-xs font-semibold text-navy hover:bg-slate-50 aria-pressed:bg-navy aria-pressed:text-white";
type Snapshot={saved:string[];recent:string[];revision:number};
type Operation={op:"read"|"add"|"view"|"clear"|"remove"|"merge";id?:string;saved?:string[];recent?:string[]};
export function SelectionProvider({scope,initial,children}:{scope:string;initial:Snapshot|null;children:ReactNode}){
  const [lists,setLists]=useState<Lists>({...empty,saved:initial?.saved??[],recent:initial?.recent??[]});
  const [mode,setMode]=useState<List>("saved");
  const [offset,setOffset]=useState(0);
  const [shown,setShown]=useState(false);
  const [error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  const [rows,setRows]=useState<Awaited<ReturnType<typeof resolveSelection>>|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const key="octopus.products.1."+scope;
  const current=useRef(lists);
  const confirmed=useRef(initial);
  const generation=useRef(0);
  const revision=useRef(initial?.revision??-1);
  const [dismissed,dismiss]=useState("");
  const [syncError,setSyncError]=useState("");
  const [saving,setSaving]=useState(false);
  const update=useCallback((next:Lists)=>{current.current=next;setLists(next)},[]);
  const send=useCallback((task:Operation)=>{
    if(!scope)return;
    // Serialize writes, even across client navigations. Never replace a whole wishlist on a toggle.
    const seq=task.op==="read"?generation.current:++generation.current;
    const run=async()=>{
      if(task.op!=="read")setSaving(true);
      try{
        const response=await fetch("/api/product-lists",{method:"POST",cache:"no-store",keepalive:true,
          headers:{"Content-Type":"application/json"},body:JSON.stringify({scope,...task}),signal:AbortSignal.timeout(15000)});
        if(!response.ok)throw Error(response.status===409?"full":response.status===403?"access":"sync");
        const result:Snapshot=await response.json();
        if(result.revision>=revision.current){
          revision.current=result.revision;
          confirmed.current=result;
          if(seq===generation.current)update({...current.current,saved:result.saved,recent:result.recent});
        }
        if(task.op!=="read"){
          try{
            if(task.op==="merge")localStorage.setItem(key,JSON.stringify({compare:current.current.compare}));
            localStorage.setItem(key+".revision",String(result.revision));
          }catch{}
        }
        setSyncError("");dismiss("");
      }catch(e){
        if(task.op!=="read")dismiss("");
        setSyncError(e instanceof Error&&e.message==="access"?"Product lists could not sync. Check your signed-in account.":e instanceof Error&&e.message==="full"?"Wishlist full. Remove an item first.":"Sync unavailable. Check your lists and retry.");
        if(seq===generation.current&&confirmed.current)update({...current.current,saved:confirmed.current.saved,recent:confirmed.current.recent});
      }finally{setSaving(false)}
    };
    inFlight++;
    pending=pending.then(run,run).finally(()=>{inFlight--});
  },[scope,key,update]);
  useEffect(()=>{
    if(!scope)return;
    const restore=()=>{
      try{
        const stored=JSON.parse(localStorage.getItem(key)||"{}");
        const valid=(k:List):string[]=>Array.isArray(stored[k])?stored[k].filter((id:unknown)=>typeof id==="string"&&/^[wd]:[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)).slice(0,limits[k]):[];
        update({...current.current,compare:valid("compare")});
        const saved=valid("saved"),recent=valid("recent");
        if(saved.length||recent.length){send({op:"merge",saved,recent});return;}
        if(Number(localStorage.getItem(key+".revision"))>revision.current){send({op:"read"});return;}
      }catch{}
      if(!initial||pendingWrites())send({op:"read"});
    };
    restore();
    const sync=()=>{if(document.visibilityState==="visible")send({op:"read"})};
    const storage=(e:StorageEvent)=>{if(e.key===key+".revision")sync();if(e.key===key)restore()};
    window.addEventListener("storage",storage);
    window.addEventListener("focus",sync);
    document.addEventListener("visibilitychange",sync);
    const timer=window.setInterval(sync,45000);
    return ()=>{window.clearInterval(timer);window.removeEventListener("storage",storage);window.removeEventListener("focus",sync);document.removeEventListener("visibilitychange",sync)};
  },[key,scope,initial,send,update]);
  const open=useCallback((list:List)=>{
    if(list!=="compare")send({op:"read"});
    setOffset(0);setMode(list);setShown(true);
    if(!dialog.current?.open)dialog.current?.showModal();
  },[send]);
  const change=useCallback((list:List,id:string)=>{
    if(!scope)return;
    const next={...current.current};
    const items=next[list];
    if(list!=="recent"&&items.includes(id))next[list]=items.filter(x=>x!==id);
    else {
      if(list!=="recent"&&items.length>=limits[list]){open(list);return;}
      next[list]=[id,...items.filter(x=>x!==id)].slice(0,limits[list]);
    }
    if(list==="compare"){
      try{
        const local=JSON.parse(localStorage.getItem(key)||"{}");
        localStorage.setItem(key,JSON.stringify({...local,compare:next.compare}));
      }catch{setError("Allow site storage to compare products.");}
    }else send({op:list==="recent"?"view":items.includes(id)?"remove":"add",id});
    update(next);
  },[scope,key,open,send,update]);
  const start=Math.min(offset,Math.max(0,Math.floor((lists[mode].length-1)/6)*6));
  const page=lists[mode].slice(start,start+6).join(",");
  useEffect(()=>{
    if(!shown)return;
    let active=true;
    setRows(null);setError("");
    if(page)resolveSelection(page.split(",")).then(data=>{if(active)setRows(data)}).catch(()=>{if(active)setError("Could not refresh products. Please retry.")});
    return ()=>{active=false};
  },[shown,page,retry]);
  return <Context.Provider value={{lists,signed:!!scope,open,change}}>
    {children}
    {!shown&&(error||(syncError&&dismissed!==syncError))&&<div className="fixed bottom-3 right-3 z-50 flex w-[min(94vw,420px)] flex-wrap items-center gap-2 rounded-xl bg-navy px-4 py-3 text-sm text-white shadow-lg">
      <p role="alert" className="min-w-0 flex-[1_1_190px]">{error||syncError}</p>
      {!error&&<button type="button" className="min-h-11 px-1 font-semibold underline" onClick={()=>send({op:"read"})}>Refresh</button>}
      <button type="button" className="min-h-11 px-1 font-semibold" onClick={()=>error?setError(""):dismiss(syncError)}>Dismiss</button>
    </div>}
    <dialog ref={dialog} aria-label="My products" onClose={()=>setShown(false)}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,840px)] overflow-y-auto rounded-2xl bg-white p-4 text-navy shadow-xl backdrop:bg-navy/50 sm:p-6">
      <div className="flex items-center justify-between"><h2 className="text-xl font-bold">My products</h2>
        <button type="button" className={button} onClick={()=>dialog.current?.close()}>Close ×</button></div>
      <div className="product-list-tabs my-3 flex flex-wrap gap-2">{(Object.keys(labels) as List[]).map(k=>
        <button type="button" className={button} key={k} aria-pressed={mode===k} onClick={()=>open(k)}>{labels[k]} ({lists[k].length})</button>)}</div>
      <p className="mb-3 text-sm text-slate-600">{mode==="compare"?"Comparison stays on this device. ":syncError?"Sync paused. ":saving?"Syncing… ":"Synced with your account. "}{mode==="compare"?"Compare up to 3 products. Prices exclude shipping and duties. ":""}{lists[mode].length===limits[mode]&&mode!=="recent"?"List full. Remove a product to add another.":""}</p>
      {syncError&&<p role="alert" className="my-2 text-sm text-amber-900">{syncError} <button className={button} onClick={()=>send({op:"read"})}>Refresh</button></p>}
      {error?<p role="alert">{error} <button className={button} onClick={()=>setRetry(n=>n+1)}>Retry</button></p>:
       !page?<p className="rounded-xl bg-slate-50 p-5 text-sm">{mode==="recent"?"Open a product to see it here.":mode==="compare"?"Choose Compare on two or three products to see them together.":"Choose Save on a product to add it here."} <Link className="font-semibold underline" href="/sourcing" onClick={()=>dialog.current?.close()}>Browse products</Link></p>:
       !rows?<p role="status">Updating product details…</p>:
       mode!=="compare"?<ul className="divide-y divide-slate-200">{rows.map(r=><li className="flex flex-wrap items-center gap-2 py-3" key={r.key}>
         <div className="min-w-0 grow basis-60 text-sm">{r.href?<Link prefetch={false} className="font-semibold underline" href={r.href} onClick={()=>dialog.current?.close()}>{r.title}</Link>:r.title}
           {r.href&&<p className="mt-1 text-xs text-slate-600">{r.type} · {r.price} · {r.status}</p>}</div>
         {r.href&&<button className={button} aria-pressed={lists.compare.includes(r.key)} onClick={()=>change("compare",r.key)}>Compare</button>}
         {mode==="saved"&&<button type="button" className={button} onClick={()=>change("saved",r.key)}>Remove</button>}
       </li>)}</ul>:
       <div className="product-comparison overflow-x-auto"><table className="w-full table-fixed text-left text-sm" style={{minWidth:96+rows.length*150,"--compare-count":rows.length} as React.CSSProperties}>
         <thead><tr><th className="w-24 p-2">Product</th>{rows.map(r=><th key={r.key} className="break-words p-2 align-top">{r.href?<Link prefetch={false} className="underline" onClick={()=>dialog.current?.close()} href={r.href}>{r.title}</Link>:r.title}</th>)}</tr></thead>
         <tbody>{([["type","Source"],["price","Goods"],["minimum","Minimum"],["status","Availability"],["detail","Terms / SKU"]] as const).map(([field,name])=>
           <tr className="border-t border-line" key={field}><th className="p-2">{name}</th>{rows.map(r=><td className="break-words p-2" key={r.key}>{r[field]}</td>)}</tr>)}
           <tr><th className="p-2">Actions</th>{rows.map(r=><td className="p-2" key={r.key}>
             <button type="button" className={button} onClick={()=>change("compare",r.key)}>Remove</button>

           </td>)}</tr>
         </tbody></table></div>}
      <div className="mt-3 flex flex-wrap justify-between gap-2">{start>0&&<button className={button} onClick={()=>setOffset(start-6)}>Previous</button>}{start+6<lists[mode].length&&<button className={button} onClick={()=>setOffset(start+6)}>Next</button>}
      {mode==="recent"&&page&&<button className={button} onClick={()=>{update({...current.current,recent:[]});send({op:"clear"})}}>Clear history</button>}</div>
    </dialog>
  </Context.Provider>
}
export function ProductLists(){
  const {lists,signed,open}=useContext(Context);
  if(!signed)return null;
  return <div className="product-list-tabs my-3 flex flex-wrap gap-2">{(Object.keys(labels) as List[]).map(k=>
    <button key={k} type="button" className={button} onClick={()=>open(k)}>{labels[k]} ({lists[k].length})</button>)}</div>
}
export function ProductActions({id,view=false}:{id:string;view?:boolean}){
  const {signed,lists,change}=useContext(Context);
  useEffect(()=>{if(view&&signed)change("recent",id)},[id,signed,change,view]);
  if(!signed)return null;
  return <div className="flex flex-wrap gap-1.5 p-2 pt-1">
    {(["saved","compare"] as const).map(k=><button key={k} type="button" aria-pressed={lists[k].includes(id)} className={button+" grow"} onClick={()=>change(k,id)}>
      {k==="saved"?(lists.saved.includes(id)?"♥ Saved":"♡ Save"):(lists.compare.includes(id)?"✓ Compare":"Compare")}</button>)}
  </div>
}
