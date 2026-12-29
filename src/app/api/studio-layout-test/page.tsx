"use client";
import {Steps} from "@/components/store-builder/StoreBuilder";
import {RatesContext} from "@/components/catalogue/LiveRates";
import {readDraft} from "@/lib/store-builder";
import {Suspense,useState} from "react";
const products=Array.from({length:11},(_,i)=>({id:"00000000-0000-4000-8000-0000000000"+String(i).padStart(2,"0"),title:["Portable humidifier with twin mist outlets and ambient light","Braided USB-C charging cable","Reusable kitchen sponge holder","Manual herb mill"][i%4],category:"Household",image:null,minQty:1,description:"Example item",goodsCents:710,handlingCents:25}));
const results=new Map(products.map(p=>[p.id,{services:1,status:200,cheapest:{serviceName:"Test",priceMinor:973,daysMin:2,daysMax:12}}]));
export default function Test(){
 const [empty,change]=useState(false);const [draft,set]=useState(()=>readDraft({productIds:products.slice(0,2).map(p=>p.id),prices:Object.fromEntries(products.slice(0,2).map(p=>[p.id,4299])),name:"Studio test",country:"GB",feeBp:300,email:"test@example.com",returns:"Sample terms"}))
 return <Suspense><main className="@container/workspace mx-auto max-w-[1240px] px-4 py-4">
 <h1>Layout test · Synthetic data · No saves</h1>
 <button onClick={()=>{change(true);set(readDraft({country:"GB"}))}}>Start empty test</button><RatesContext.Provider value={{phase:"ready",results}}>
 <Steps key={String(empty)} canEdit draft={draft} set={patch=>set(d=>({...d,...patch}))} flush={async()=>true} published={{country:'GB',items:empty?[]:products.map((p,i)=>({id:p.id,title:p.title,priceCents:4299+i}))}} products={products} country="GB" countryLabel="United Kingdom" memoryScope="layout-test" postcode="" options={[{country:"GB",label:"United Kingdom",hasRoutes:true}]} addFromCatalogue={async()=>"Unavailable in layout test"} catalogue={{rows:products.slice(0,3).map(p=>({...p,id:p.id+"x",cents:710,held:false,unavailable:false})),total:3}} />
 </RatesContext.Provider></main></Suspense>
}