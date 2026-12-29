"use client";
import {RestartStore} from "@/components/store-builder/RestartStore";
import {Steps} from "@/components/store-builder/StoreBuilder";
import {Suspense,useState} from "react";
import type {Draft,StoreProduct} from "@/lib/store-builder";
const products=Array.from({length:11},(_,i)=>({id:String(i+1),title:"Sample "+(i+1)+" · Soft cotton travel organiser with removable lining",category:"Travel",image:null,goodsCents:410,minQty:1,description:"Sample organiser",handlingCents:50,priceCents:2599+i})) as unknown as StoreProduct[];
export default function Stage(){return <Suspense fallback={null}><Screen/></Suspense>}
function Screen(){
const [draft,set]=useState({name:"UK Demo Store",country:"GB",productIds:["1","2","3","4","5"],prices:{"1":2599,"2":2600,"3":2601,"4":2602,"5":2603},returns:"",headline:"Travel essentials",email:"",theme:"sea",feeBp:300} as Draft);
return <main className="customer-content mx-auto max-w-7xl p-4">
<p>Layout test · Synthetic catalogue</p>
<Steps draft={draft} products={products} country="GB" countryLabel="United Kingdom" postcode="" memoryScope="" options={[]} canEdit={true} set={patch=>set({...draft,...patch})} flush={async()=>false} addFromCatalogue={async()=>"Disabled"}/>
<RestartStore items={products.map((p,i)=>({id:p.id,title:p.title,priceCents:2599+i}))} revision={1} publishedAt="2026-01-01" disabled={false} current="Example Home"/></main>
}