"use client";
import {useState,useEffect} from "react";
import Link from "next/link";
const guides=[
 ["Wholesale","Browse factory products","/products","Request a quote","/rfq","Review supplier quotes","/quotes"],
 ["Dropshipping","Connect your store","/integrations","Choose products","/dropship-catalogue","Review your import list","/dropship/pushed?tab=import"],
 ["Build your brand","Start a brand project","/brand/new","Review project updates","/brand","Contact support","/support/new"]
];
export function Guide({scope}:{scope:string}){
 const key="octopus.guide."+scope;
 const [index,setIndex]=useState(0);
 const [opened,setOpened]=useState(false);
 useEffect(()=>{try{const saved=localStorage.getItem(key);setOpened(saved!=="closed");if(["0","1","2"].includes(saved||""))setIndex(Number(saved))}catch{setOpened(true)}},[key]);
 function select(i:number){setOpened(i>=0);if(i>=0)setIndex(i);try{localStorage.setItem(key,i<0?"closed":String(i))}catch{}}
 const steps=guides[index];
 return <section className="rounded-xl border border-line bg-white px-4 py-3">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h2 className="font-bold">Getting started</h2>
   <button className="min-h-10 text-sm font-semibold underline" aria-expanded={opened} onClick={()=>select(opened?-1:index)}>{opened?"Hide guide":"Show guide"}</button>
  </div>
  {opened&&<>
    <div className="flex flex-wrap gap-2">{guides.map(([name],i)=><button key={name} className="min-h-10 rounded-lg border border-line px-3 text-sm aria-pressed:bg-navy aria-pressed:text-white" aria-pressed={index===i} onClick={()=>select(i)}>{name}</button>)}</div>
    <ol className="mt-3 grid gap-2 sm:grid-cols-3">{[1,3,5].map((n,i)=><li key={n}>
      <Link href={steps[n+1]} className="block rounded-lg bg-slate-50 p-3 text-sm hover:bg-indigo-50"><strong>{i+1}. </strong>{steps[n]} →</Link></li>)}</ol>
  </>}
 </section>
}
