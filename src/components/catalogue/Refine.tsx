"use client";
import {PRODUCT_PAGE} from "@/lib/catalogue-page";
import {Children,useContext,useState,type ReactNode} from "react";
import {SamplePitch} from "./SamplePitch";
import {RatesContext} from "./LiveRates";

export function Filters({categories,category,stock,sort}:{categories:string[];category:string;stock:string;sort:string}){
 const [expanded,setExpanded]=useState(false);
 const applied=[category,stock,sort].filter(Boolean).length;
 const control="min-h-11 min-w-0 max-w-full flex-auto rounded-lg border border-line bg-white px-3 text-sm";
 const apply=(event:React.ChangeEvent<HTMLSelectElement>)=>event.currentTarget.form?.requestSubmit();
 return <>
   <button type="button" className="filter-toggle rounded-lg border border-line bg-white px-3 text-sm font-semibold text-primary"
     aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>
     {expanded ? "Hide filters" : "Filters & sort"}{applied ? " ("+applied+")" : ""}
   </button>
   <div data-expanded={expanded} className="catalogue-filters flex w-full flex-wrap items-center gap-2">
   <select aria-label="Product category" name="category" defaultValue={category} onChange={apply} className={control}>
     <option value="">All categories</option>
     {[...new Set([...categories,...(category?[category]:[])])].map(name=><option key={name} value={name}>{name}</option>)}
   </select>
   <select aria-label="Stock" name="stock" defaultValue={stock} onChange={apply} className={control}>
     <option value="">Any stock level</option><option value="available">In stock including low stock</option><option value="low">Low stock</option>
   </select>
   <select aria-label="Sort products" name="sort" defaultValue={sort} onChange={apply} className={control}>
     <option value="">Recommended</option><option value="landed">Lowest live landed cost</option><option value="goods">Lowest goods price</option><option value="name">Name A–Z</option>
   </select>
 </div>
 </>
}

type Item={id:string;sample?:boolean;price:number|null;processing:number|null};
export function rank(items:Item[],prices:Map<string,{cheapest:{priceMinor:number}|null}>){
 const cost=(item:Item)=>{
   const rate=prices.get(item.id)?.cheapest;
   return rate&&item.price!=null&&item.processing!=null?item.price+item.processing+rate.priceMinor:Infinity;
 };
 return items.map((item,index)=>({index,total:cost(item)})).sort((a,b)=>a.total-b.total||a.index-b.index);
}

export function Refine({items,children,live}:{items:Item[];children:ReactNode;live:boolean}){
 const {phase,results}=useContext(RatesContext);
 const [count,setCount]=useState<number>(PRODUCT_PAGE);
 const nodes=Children.toArray(children);
 const sorted=live&&phase==="ready"?rank(items,results):null;
 const indices=sorted ? sorted.map(r=>r.index) : nodes.map((_,i)=>i);
 const visible=indices.slice(0,count);
 const sample=visible.map(i=>items[i]).find(item=>item?.sample);
 return <>
   {live&&<p role="status" className="my-3 text-sm text-slate-600">
     {sorted?sorted.some(i=>Number.isFinite(i.total))?"Sorted across all matches. Products without a live rate appear last.":"No live rates available. Showing recommended order.":
      phase==="loading"?"Comparing live shipping across all matches…":"Live comparison unavailable. Showing recommended order."}
   </p>}
   {sample && <SamplePitch href={"#sample-"+sample.id}/>}
   <div className="cc-drop-grid mt-3">
     {visible.map(i=>nodes[i])}
   </div>
   {live&&count<nodes.length&&<button type="button" onClick={()=>setCount(c=>c+PRODUCT_PAGE)} className="my-4 min-h-11 rounded-lg bg-navy px-5 text-sm font-semibold text-white">Show more products ({count} of {nodes.length})</button>}
 </>;
}
