"use client";
import type {LinkChoice} from "@/lib/juniper";
import {useState,useEffect,useRef} from "react";
import {juniperPriceCents,type Sample} from "@/lib/theme-bank";
import css from "./Builder.module.css";

function Sprig(){
 return <svg viewBox="0 0 32 32" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
   <path d="M15 28V15C15 9 19 5 27 4c0 8-4 12-12 12ZM15 22C8 22 5 18 4 12c6 0 11 3 11 10Z"/>
 </svg>;
}

const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
function price(item:Sample){
 const p=item.priceCents;
 return typeof p==="number"&&Number.isSafeInteger(p)&&p>0?p:null;
}

type Props={editing:boolean;onUse:()=>void;name:string;items:Sample[];offline:boolean;links?:LinkChoice[];connected?:LinkChoice};
type Mode="all"|"search"|"compare"|"budget"|"category";
type Results={mode:Mode;term:string;matches:Sample[];engine?:string};

export default function PaidThemes({name,items,offline,links=[],connected,editing,onUse}:Props){
 const [choice,choose]=useState("");
 const site=connected??links.find(link=>link.id===choice);
 return <section className={css.paid} aria-label="Juniper paid theme">
  <div className={css.jShop}>
   {!connected&&!offline&&links.length>0&&<label className={css.jSource}>Search catalogue
    <select value={choice} onChange={e=>choose(e.target.value)}>
     <option value="">Selected products · Draft</option>
     {links.map(link=><option key={link.id} value={link.id}>MCP · {link.name} · {link.country} · {link.id.slice(0,6)}</option>)}
    </select>
   </label>}
   <Shop key={site?.id??"draft"} site={site} name={site?.name??name} draft={items} offline={offline}/>
  </div>
  <div className={css.jInfo}>
    <span>PAID THEME</span>
    <h3>Juniper</h3>
    <p>Describe what you need and Juniper finds matching products in your catalogue.</p>
    <ul><li>AI product search</li><li>Live prices from your MCP link</li><li>Light and dark appearance</li></ul>
    <strong>Test price · USD {(juniperPriceCents/100).toFixed(2)}</strong>
    {juniperPriceCents===0&&<>
     <button type="button" className={css.primary} onClick={onUse}>{editing?"Save Juniper & update prompt":"Use Juniper"}</button>
     <small>Free for testing. No payment required.</small>
    </>}
  </div>
 </section>
}

function Shop({site,name,draft,offline}:{site?:LinkChoice;name:string;draft:Sample[];offline:boolean}){
 const [dark,setDark]=useState(false);
 const [query,type]=useState("");
 const [request,setRequest]=useState<Results|null>(null);
 const [showMore,expand]=useState(false);
 const [live,update]=useState<Sample[]>([]);
 const [loading,wait]=useState(!!site);
 const [error,warn]=useState("");
 const [stamp,checked]=useState(0);
 const current=useRef<AbortController|null>(null);
 const items=site?live:draft;
 const matches=request?.matches??[];
 const priced=items.filter(i=>price(i)!==null);
 const difference=request?.mode==="compare"&&matches.length===2?
   Math.abs(price(matches[0])!-price(matches[1])!):null;

 async function run(mode:Mode|"refresh",term=""){
   current.current?.abort();
   const ticket=new AbortController();
   current.current=ticket;
   wait(true);warn("");setRequest(null);expand(false);
   let rows=draft,indices:number[]|undefined,engine="";
   const timer=setTimeout(()=>ticket.abort(),24000);
   try{
     if(site||(!offline&&mode==="search")){
       if(site){update([]);checked(0)}
       const response=await fetch("/api/juniper/search",{method:"POST",cache:"no-store",signal:ticket.signal,
         headers:{"Content-Type":"application/json"},body:JSON.stringify({
           site:site?.id??"",query:mode==="search"?term:"",
           draft:site?undefined:draft.map(({title,category,priceCents})=>({title,category,priceCents}))
         })});
       if(current.current!==ticket)return;
       if(response.status===429){warn("Too many searches. Try again in a minute.");return}
       if(!response.ok)throw Error();
       const data=await response.json();
       if(current.current!==ticket)return;
       if(data.site!==(site?.id??""))throw Error();
       if(site){
         if(!Array.isArray(data.items))throw Error();
         rows=data.items;update(rows);checked(Date.now());
       }
       if(mode==="search"){
         indices=data.result.indices;
         engine=data.result.engine;
         if(!Array.isArray(indices))throw Error();
       }
     }
     if(mode==="refresh")return;
     const pricedRows=rows.filter(p=>price(p)!==null);
     const found=mode==="search"?(indices?indices.map(i=>rows[i]).filter(Boolean):
        rows.filter(i=>[i.title,i.category].join(" ").toLowerCase().includes(term.toLowerCase()))):
       mode==="category"?rows.filter(i=>i.category===term):
       mode==="budget"?pricedRows.sort((a,b)=>price(a)!-price(b)!):
       mode==="compare"?pricedRows.slice(0,2):rows;
     setRequest({mode,term,matches:found,engine});type("");
   }catch{
     if(current.current!==ticket)return;
     update([]);checked(0);
     warn(site?"Could not verify this MCP catalogue. Refresh or check the link in Connected websites.":"Search unavailable. Please try again.");
   }finally{
     clearTimeout(timer);
     if(current.current===ticket)wait(false);
   }
 }
 useEffect(()=>{
   if(site)void run("refresh");
   return ()=>{const controller=current.current;current.current=null;controller?.abort()};
 },[site?.id]);
 // Discard results after a minute, including after a suspended tab wakes. Never repeat a billable AI query.
 useEffect(()=>{
   if(!site||!stamp)return;
   const refresh=()=>{if(Date.now()-stamp>=60000&&document.visibilityState==="visible")void run("refresh")};
   const timer=setTimeout(refresh,60001);
   document.addEventListener("visibilitychange",refresh);
   return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",refresh)};
 },[stamp,site?.id]);
 const start=(mode:Mode,term:string)=>{if(!loading)void run(mode,term)};
 const search=()=>{if(query.trim())start("search",query.trim())};
 return <div className={css.juniper} data-dark={dark}>
    <div className={css.jTop}>
     <span><Sprig/>{name}</span>
     <button type="button" onClick={()=>setDark(!dark)} aria-pressed={dark} aria-label="Dark mode">
       {dark?"Light mode":"Dark mode"}
     </button>
    </div>
    <div className={css.jStatus}>
     <span role="status">{loading?"Checking products…":error||
       (site?"Live MCP · "+site.country+" · "+items.length+" available · USD":"Draft · "+items.length+" selected · USD")}</span>
     {site&&<button type="button" disabled={loading} onClick={()=>run("refresh")}>Refresh</button>}
    </div>
    <div className={css.jPanel}>
     <div className={css.jRail}>
      <b>Shop</b>
      <button type="button" onClick={()=>{type("");setRequest(null)}}>＋ New search</button>
      <span>Collections</span>
      {Array.from(new Set(items.map(i=>i.category).filter((c):c is string=>!!c))).slice(0,5).map(c=>
       <button type="button" key={c} onClick={()=>start("category",c)}>{c}</button>)}
      {!items.some(i=>i.category)&&<span>Your categories will appear here.</span>}
     </div>
     <div className={css.jBody}>
      {!request?<div className={css.jWelcome}><Sprig/><strong>{loading?"Checking your catalogue…":error?"Search paused":!items.length?"No products available":"What can I help you find?"}</strong></div>:
       <div className={css.jResults} aria-live="polite">
        <div className={css.jQuestion}>{request.term}</div>
        {request.engine&&<span className={css.jEngine}>{request.engine==="ai"?"AI search":request.engine==="keyword"?"AI unavailable · Keyword results":"Price filter"}</span>}
        <strong>{!matches.length?"No matches. Try another product or category.":
         request.mode==="compare"?"Compare prices":request.mode==="budget"?"Lowest prices first":
         matches.length+" "+(matches.length===1?"product":"products")}</strong>
        {matches.slice(0,showMore?20:3).map((item,index)=>
         <div className={css.jItem} key={index}>
          {item.image&&<img alt="" src={item.image} referrerPolicy="no-referrer" loading="lazy"/>}
          <span>{item.title}</span><b>{price(item)===null?"Price pending":money.format(price(item)!/100)}</b>
         </div>)}
        {difference!==null&&<div>{difference===0?"Both products have the same price.":"The price difference is "+money.format(difference/100)+"."}</div>}
        {matches.length>3&&<button type="button" onClick={()=>expand(!showMore)}>{showMore?"Show fewer":"Show "+Math.min(20,matches.length)+" products"}</button>}
        {matches.length>20&&showMore&&<div>Search to narrow the results.</div>}
       </div>}
      <div className={css.jBar}>
       <input aria-label="Search Juniper products" disabled={!items.length||loading} value={query}
        type="search" maxLength={200} placeholder={items.length?"Try “something for dry air”":"No products to search"}
        onChange={e=>type(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing){e.preventDefault();search()}}}/>
       <button type="button" aria-label="Search selected products" disabled={loading||!query.trim()||!items.length} onClick={search}>↑</button>
      </div>
      <div className={css.jChips}>
       <button type="button" disabled={loading||!items.length} onClick={()=>start("all","Show all products")}>Browse all</button>
       <button type="button" disabled={loading||!priced.length} onClick={()=>start("budget","Show the lowest prices")}>Lowest price</button>
       <button type="button" disabled={loading||priced.length<2} onClick={()=>start("compare","Compare the first two priced items")}>Compare two</button>
      </div>
      <div className={css.jHint}>{offline?"Offline demo · Keyword search":site?"AI uses your question, product names, categories and retail prices. Live results expire after one minute.":"AI uses your question, product names, categories and retail prices. Draft search creates no MCP link."}</div>
     </div>
    </div>
   </div>
}
