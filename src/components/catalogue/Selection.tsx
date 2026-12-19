"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {resolveSelection} from "./resolve-products";

const labels={saved:"Wishlist",compare:"Compare",recent:"Recently viewed"};
type List=keyof typeof labels;
type Lists=Record<List,string[]>;
const empty:Lists={saved:[],compare:[],recent:[]};
const limits={saved:60,compare:3,recent:24};
const Context=createContext({lists:empty, signed:false, change:(_list:List,_id:string)=>{}, open:(_list:List)=>{}});
const button="min-h-10 rounded-lg border border-line bg-white px-3 py-2 text-xs font-semibold text-navy hover:bg-slate-50 aria-pressed:bg-navy aria-pressed:text-white";
export function SelectionProvider({scope,children}:{scope:string;children:ReactNode}){
  const [lists,setLists]=useState<Lists>(empty);
  const [mode,setMode]=useState<List>("saved");
  const [offset,setOffset]=useState(0);
  const [shown,setShown]=useState(false);
  const [error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  const [rows,setRows]=useState<Awaited<ReturnType<typeof resolveSelection>>|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const key="octopus.products.1."+scope;
  const read=useCallback(()=>{
    const value={...empty};
    try {
      const stored=JSON.parse(localStorage.getItem(key)||"{}");
      for(const k of Object.keys(labels) as List[]) if(Array.isArray(stored[k]))
        value[k]=stored[k].filter((id:unknown)=>typeof id==="string"&&/^[wd]:[a-f0-9-]{36}$/i.test(id)).slice(0,limits[k]);
    } catch {}
    return value;
  },[key]);
  useEffect(()=>{
    if(!scope)return;
    const sync=()=>setLists(read());
    sync(); window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[scope,read]);
  const open=useCallback((list:List)=>{
    setOffset(0);setMode(list);setShown(true);
    if(!dialog.current?.open)dialog.current?.showModal();
  },[]);
  const change=useCallback((list:List,id:string)=>{
    if(!scope)return;
    const next=read();
    const items=next[list];
    if(list!=="recent"&&items.includes(id))next[list]=items.filter(x=>x!==id);
    else {
      if(list!=="recent"&&items.length>=limits[list]){open(list);return;}
      next[list]=[id,...items.filter(x=>x!==id)].slice(0,limits[list]);
    }
    try{localStorage.setItem(key,JSON.stringify(next));setLists(next);setError("");}
    catch{setError("Allow site storage to use your product lists.");}
  },[scope,read,key,open]);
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
    {error&&!shown&&<p role="alert" className="fixed bottom-3 right-3 z-50 rounded-lg bg-navy p-3 text-white">{error}</p>}
    <dialog ref={dialog} aria-label="My products" onClose={()=>setShown(false)}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,840px)] overflow-y-auto rounded-2xl bg-white p-4 text-navy shadow-xl backdrop:bg-navy/50 sm:p-6">
      <div className="flex items-center justify-between"><h2 className="text-xl font-bold">My products</h2>
        <button type="button" className={button} onClick={()=>dialog.current?.close()}>Close ×</button></div>
      <div className="product-list-tabs my-3 flex flex-wrap gap-2">{(Object.keys(labels) as List[]).map(k=>
        <button type="button" className={button} key={k} aria-pressed={mode===k} onClick={()=>open(k)}>{labels[k]} ({lists[k].length})</button>)}</div>
      <p className="mb-3 text-sm text-slate-600">Saved in this browser. {mode==="compare"?"Compare up to 3 products. Prices exclude shipping and duties. ":""}{lists[mode].length===limits[mode]&&mode!=="recent"?"List full. Remove a product to add another.":""}</p>
      {error?<p role="alert">{error} <button className={button} onClick={()=>setRetry(n=>n+1)}>Retry</button></p>:
       !page?<p className="rounded-xl bg-slate-50 p-5 text-sm">{mode==="recent"?"Open a product to see it here.":mode==="compare"?"Choose Compare on two or three products to see them together.":"Choose Save on a product to add it here."} <Link className="font-semibold underline" href="/products" onClick={()=>dialog.current?.close()}>Browse products</Link></p>:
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
      {mode==="recent"&&page&&<button className={button} onClick={()=>{try{const next={...read(),recent:[]};localStorage.setItem(key,JSON.stringify(next));setLists(next)}catch{setError("Could not clear history.")}}}>Clear history</button>}</div>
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
