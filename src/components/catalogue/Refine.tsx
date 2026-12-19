"use client";
import {Children,useState,type ReactNode} from "react";
import {useContext} from "react";
import {RatesContext} from "./LiveRates";

type Attribute={id:string;category:string;stock:string;price:number|null;name:string;processing:number|null};
export function Refine({items,children,multiple}:{items:Attribute[];children:ReactNode;multiple:boolean}) {
  const [category,setCategory]=useState("");
  const [stock,setStock]=useState("");
  const [sort,setSort]=useState("");
  const {results,phase}=useContext(RatesContext);
  const nodes=Children.toArray(children);
  const cost=(r:Attribute)=>{
    if(sort!=="landed")return r.price;
    const quote=results.get(r.id)?.cheapest;
    return phase==="ready"&&quote&&r.price!=null&&r.processing!=null?r.price+r.processing+quote.priceMinor:null;
  };
  const rows=items.map((item,index)=>({item,index})).filter(({item:r})=>
    (!category||category===r.category)&&(!stock||(stock==="low"?["low","low_stock"].includes(r.stock):["low","low_stock","in_stock"].includes(r.stock))));
  if(sort)rows.sort(({item:a},{item:b})=>{
    if(sort==="name")return a.name.localeCompare(b.name);
    const x=cost(a),y=cost(b);
    if(x==null||y==null)return x==null?(y==null?0:1):-1;
    return x-y;
  });
  const control="min-h-11 max-w-full flex-auto rounded-lg border border-line bg-white px-3 text-sm";
  return <>
    <div className="my-3 flex flex-wrap items-center gap-2">
      <select aria-label="Product category" value={category} onChange={e=>setCategory(e.target.value)} className={control}>
        <option value="">All categories</option>{[...new Set(items.map(i=>i.category))].sort().map(c=><option key={c}>{c}</option>)}
      </select>
      <select aria-label="Stock" value={stock} onChange={e=>setStock(e.target.value)} className={control}>
        <option value="">Any stock level</option><option value="available">In stock including low stock</option><option value="low">Low stock</option>
      </select>
      <select aria-label="Sort products" value={sort} onChange={e=>setSort(e.target.value)} className={control}>
        <option value="">Recommended</option><option value="landed">Lowest live landed cost</option><option value="goods">Lowest goods price</option><option value="name">Name A–Z</option>
      </select>
      {(category||stock||sort)&&<button className="min-h-11 px-2 text-sm font-semibold underline" onClick={()=>{setCategory("");setStock("");setSort("")}}>Reset filters</button>}
    </div>
    <p role="status" className="text-xs text-slate-600">{rows.length} of {items.length} products{multiple?" · Filters and sorting apply to this page":""}{sort==="landed"?" · Items without a live rate appear last":""}</p>
    {!rows.length&&<p className="mt-4 rounded-xl bg-white p-5">No matching products. Try another category or reset filters.</p>}
    <div className="mt-3 grid grid-cols-1 gap-3 @min-[460px]/workspace:grid-cols-2 @min-[720px]/workspace:grid-cols-3 @min-[980px]/workspace:grid-cols-4 @min-[1250px]/workspace:grid-cols-5 @min-[640px]/workspace:gap-4">
      {rows.map(({index})=>nodes[index])}
    </div>
  </>;
}
