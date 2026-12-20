"use client";
import {useEffect,useState} from "react";
import {historyPoints,sampleKey,sharingKey,type Metric,type Point} from "@/lib/quality";
import Link from "next/link";
type Row={metric:string;device:string;n:number;p75:number;misses:number;mean:number};
type Ops=Record<string,Record<string,number>>&{browsers:Array<{browser:string;sessions:number;errors:number}>};
export type Summary={metrics:Row[];ops:Ops};
type Goal=[string,string,Metric?,number?,number?,string?];
const sections:Array<[string,Goal[]]>=[
 ["Page experience",[
  ["Largest Contentful Paint","≤ 2.5 s · fewer than 5% slow","LCP",2500,5],
  ["Interaction to Next Paint","≤ 200 ms · fewer than 5% slow","INP",200,5],
  ["Layout stability","CLS ≤ 0.1 · fewer than 2% above","CLS",0.1,2,"score"],
  ["Initial response","TTFB ≤ 800 ms · uptime ≥ 99.9% · errors < 0.1%","TTFB",800]
 ]],
 ["Products and discovery",[
  ["Product images","WebP or AVIF · lazy load · hero < 200 KB · zero broken","hero",199999,0,"bytes"],
  ["Variant selection","≤ 150 ms · no price or SKU mismatches","variant",150],
  ["Search and filters","≤ 500 ms · empty < 5% · failures < 1%","search",500]
 ]],
 ["Cart and payments",[
  ["Quote cart and checkout","Cart ≤ 300 ms · checkout ≤ 2 s · failures < 0.5%","cart",300],
  ["Payment provider","≥ 98% authorized excluding declines · faults < 0.2%"],
  ["Shipping, tax and discounts","Live ≤ 1 s · correct totals on every order","shipping",1000]
 ]],
 ["Fulfilment",[
  ["Inventory sync","≤ 15 min for fast movers · oversells < 0.5%"],
  ["Supplier routing","Paid to supplier ≤ 5 min · failed pushes < 0.5%"],
  ["Tracking and email","Tracking ≤ 24 h · email ≤ 2 min · undelivered < 1%"]
 ]],
 ["Mobile and browser support",[
  ["Touch and layout","48 × 48 px · no horizontal scroll · overflow < 1%","tap",0,0,"count"],
  ["Browser stability","Chrome, Safari, Firefox, Edge · < 0.5% of sessions with errors"]
 ]],
 ["Security and attribution",[
  ["HTTPS and links","TLS 1.3 · HSTS · zero mixed content or top 100 landing errors · site 404s < 1%","mixed",0,0,"count"],
  ["Conversion events","GA4, Meta and TikTok ≤ 1.5 s · deduplicated · discrepancy < 2%"]
 ]]
];
const extra:Goal[]=[
 ["Checkout ready","Ready with a current quote","checkout",2000],
 ["Failed cart updates","< 0.5%","cartError",0,0.5,"rate"],
 ["Empty searches","< 5%","empty",0,5,"rate"],["Failed searches","< 1%","searchError",0,1,"rate"],
 ["Quote checks","No variant or total discrepancies","mismatch",0,0,"rate"],
 ["Image requests","No failed loads","imageError",0,0,"rate"],
 ["Image format","No non-WebP/AVIF responses","format",0,0,"rate"],
 ["Horizontal overflow","< 1% of viewports","overflow",0,1,"rate"]
];
const card="rounded-2xl border border-slate-200 bg-white";
function format(n:number,unit="ms"){
  if(unit==="bytes")return (n/1000).toFixed(1)+" KB";
  if(unit==="score")return n.toFixed(3);
  if(unit==="count")return n+" issues";
  return n>=1000?(n/1000).toFixed(2)+" s":Math.round(n)+" ms";
}
export function Board({signed,summary,unavailable}:{signed:boolean;summary:Summary|null;unavailable:boolean}){
 const [points,setPoints]=useState<Point[]>([]);
 const [sharing,setSharing]=useState(false);
 const [scope,setScope]=useState("tab");
 const [blocked,setBlocked]=useState(false);
 useEffect(()=>{
   const update=()=>setPoints(historyPoints());
   update();
   try{setSharing(localStorage.getItem(sharingKey)==="yes")}catch{setBlocked(true)}
   window.addEventListener("quality-update",update);
   return ()=>window.removeEventListener("quality-update",update);
 },[]);
 function read(goal:Goal){
   const [, ,metric,target=0,tolerance=0,unit]=goal;
   if(!metric)return null;
   let row=summary?.metrics.find(m=>m.metric===metric&&m.device===scope);
   if(scope==="tab"){
     const values=points.filter(p=>p.metric===metric).map(p=>p.value).sort((a,b)=>a-b);
     if(!values.length)return null;
     row={metric,device:scope,n:values.length,p75:values[Math.ceil(values.length*.75)-1],mean:0,misses:values.filter(v=>v>target).length};
   }
   if(!row?.n)return null;
   const rate=100*row.misses/row.n;
   return {value:unit==="rate"?rate.toFixed(2)+"%":format(row.p75,unit),n:row.n,misses:row.misses,slow:tolerance?rate>=tolerance:row.misses>0};
 }
 const goals=sections.flatMap(s=>s[1]);
 const primary=goals.map(read).filter(x=>x!==null);
 const ops=summary?.ops;
 function group(title:string,items:Goal[]){
  return <section key={title} className={card+" overflow-hidden"}>
    <h2 className="bg-slate-50 px-4 py-3 font-bold text-navy">{title}</h2>
    {items.map(goal=>{
      const stat=read(goal);
      return <div key={goal[0]} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-4">
        <div className="min-w-0 flex-1 basis-48"><h3 className="text-sm font-semibold text-navy">{goal[0]}</h3>
        <p className="mt-1 text-xs leading-5 text-slate-600">{goal[1]}</p></div>
        {stat?<div className="text-right tabular-nums"><strong className={stat.slow?"text-amber-800":"text-teal-800"}>{stat.value}</strong>
        <div className="text-xs text-slate-600">{stat.misses} over · {stat.n} samples</div></div>:
        <span className="text-xs font-medium text-slate-500">{goal[0]==="Conversion events"?"Off":goal[2]?"No samples":ops?"See operations":"No field data"}</span>}
      </div>
    })}
  </section>
 }
 return <div className="mx-auto max-w-6xl space-y-5 pb-10">
   <header className="portal-performance rounded-card border border-line bg-white p-4 text-heading sm:p-5">
    <div className="text-xs font-semibold uppercase tracking-widest text-slate-600">Octopus B2B · Service quality</div>
    <h1 className="mt-2 text-3xl font-bold text-heading">Performance</h1>
    <div className="mt-5 grid grid-cols-3 gap-3">{[[goals.length,"Benchmarks"],[primary.length,"Measured"],[primary.filter(r=>r.slow).length,"Over target"]].map(([value,label])=><div key={label} className="rounded-lg border border-line bg-slate-50 p-2 sm:p-3"><strong className="text-2xl">{value}</strong><div className="text-xs text-slate-600">{label}</div></div>)}</div>
   </header>
   <div className="flex flex-wrap items-center gap-2">
    {(summary?["tab","mobile","desktop"]:["tab"]).map(k=><button key={k} aria-pressed={scope===k} onClick={()=>setScope(k)} className="min-h-12 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-navy aria-pressed:bg-navy aria-pressed:text-white">{k==="tab"?"This tab":k==="mobile"?"Mobile · 30 days":"Desktop · 30 days"}</button>)}
    <Link className="ml-auto inline-flex min-h-12 items-center px-2 text-sm font-semibold text-navy underline" href="/sourcing">Browse products</Link>
    <button className="min-h-12 rounded-lg border border-line bg-white px-3 text-sm" onClick={()=>location.reload()}>Refresh</button>
   </div>
   <p className="text-sm leading-6 text-slate-600">{scope==="tab"?"This tab retains up to 600 measurements across visits. Visit a page, interact, then return here.":"Consenting signed-in sessions from the last 30 days."} Times show the 75th percentile. Colours reflect only the measured value and its tolerance. Other requirements need separate checks. Small samples are provisional.</p>
   {unavailable&&<p role="alert">Shared metrics are temporarily unavailable. Local results still work.</p>}
   <div className="grid items-start gap-4 lg:grid-cols-2">{sections.map(([label,goals])=>group(label,goals))}</div>
   {group("Additional checks",extra)}
   {ops&&<section className={card+" p-5"}><h2 className="text-lg font-bold">Operations · 30 days</h2>
    <p className="my-2 text-sm text-slate-600">Internal activity only. A checkout is not an authorization. Warehouse handoffs, sync timestamps and mail requests do not confirm supplier acceptance, SKU coverage or inbox delivery.</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(ops).filter(([k])=>k!=="browsers").map(([name,values])=><div key={name} className="rounded-xl bg-slate-50 p-4"><h3 className="mb-2 text-sm font-bold capitalize">{name}</h3>{Object.entries(values).map(([key,v])=><div key={key} className="flex justify-between gap-3 text-sm"><span>{key.replace(/([A-Z])/g," $1")}</span><strong>{String(v)}</strong></div>)}</div>)}</div>
    {ops.browsers.map(b=><p className="mt-3 text-sm" key={b.browser}>{b.browser} · {b.errors} of {b.sessions} sessions reported an error</p>)}
   </section>}
   <section className={card+" p-4 text-sm"}><h2 className="font-bold">Measurement preferences</h2>
    <p className="mt-1 text-slate-600">No advertising pixels. Optional sharing sends numeric results, browser family, device type and a random tab identifier. Reports cover 30 days. No search terms or page addresses are included.</p>
    {signed&&<button disabled={blocked} aria-pressed={sharing} className="mt-3 min-h-12 rounded-lg bg-navy px-4 text-white" onClick={()=>{try{localStorage.setItem(sharingKey,sharing?"no":"yes");setSharing(!sharing)}catch{setBlocked(true)}}}>{sharing?"Stop sharing measurements":"Share measurements on this browser"}</button>}
    <button className="min-h-12 px-4 underline" onClick={()=>{try{sessionStorage.removeItem(sampleKey);setPoints([])}catch{setBlocked(true)}}}>Clear this tab</button>
    {blocked&&<p>Browser storage is unavailable.</p>}
   </section>
 </div>
}
