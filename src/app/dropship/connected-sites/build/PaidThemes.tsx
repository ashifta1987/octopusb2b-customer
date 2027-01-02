"use client";
import {useState} from "react";
import type {Sample} from "@/lib/theme-bank";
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

// Merchants can explore the preview without granting access to the licensed theme.
// Keep interactions in this component. No catalogue mutation, model call or checkout.
export default function PaidThemes({name,items,offline}:{name:string;items:Sample[];offline:boolean}){
 const [dark,setDark]=useState(false);
 const [query,type]=useState("");
 const [request,setRequest]=useState<{mode:"all"|"search"|"compare"|"budget";term:string}|null>(null);
 const [showMore,expand]=useState(false);
 const start=(mode:NonNullable<typeof request>["mode"],term:string)=>{
   setRequest({mode,term});type("");expand(false);
 };
 const search=()=>{if(query.trim())start("search",query.trim())};
 const words=request?.term.toLowerCase().split(/\s+/)??[];
 const priced=items.filter(i=>price(i)!==null);
 const matches=!request?[]:request.mode==="search"?items.filter(i=>{
   const text=[i.title,i.category].join(" ").toLowerCase();
   return words.every(w=>text.includes(w));
 }):request.mode==="budget"?priced.slice().sort((a,b)=>price(a)!-price(b)!):
 request.mode==="compare"?priced.slice(0,2):items;
 const difference=request?.mode==="compare"&&matches.length===2?
   Math.abs(price(matches[0])!-price(matches[1])!):null;
 return <section className={css.paid} aria-label="Juniper paid theme">
   <div className={css.juniper} data-dark={dark}>
    <div className={css.jTop}>
     <span><Sprig/>{name}</span>
     <button type="button" onClick={()=>setDark(!dark)} aria-pressed={dark} aria-label="Dark mode">
       {dark?"Light mode":"Dark mode"}
     </button>
    </div>
    <div className={css.jPanel}>
     <div className={css.jRail}>
      <b>Shop</b>
      <button type="button" onClick={()=>{type("");setRequest(null)}}>＋ New search</button>
      <span>Collections</span>
      {Array.from(new Set(items.map(i=>i.category).filter((c):c is string=>!!c))).slice(0,5).map(c=>
       <button type="button" key={c} onClick={()=>start("search",c)}>{c}</button>)}
      {!items.some(i=>i.category)&&<span>Your categories will appear here.</span>}
     </div>
     <div className={css.jBody}>
      {!request?<div className={css.jWelcome}><Sprig/><strong>What can I help you find?</strong></div>:
       <div className={css.jResults} aria-live="polite">
        <div className={css.jQuestion}>{request.term}</div>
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
       <input aria-label="Search Juniper products" disabled={!items.length} value={query}
        type="search" maxLength={80} placeholder={items.length?"Search your selection":"Choose products to try search"}
        onChange={e=>type(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();search()}}}/>
       <button type="button" aria-label="Search selected products" disabled={!query.trim()||!items.length} onClick={search}>↑</button>
      </div>
      <div className={css.jChips}>
       <button type="button" disabled={!items.length} onClick={()=>start("all","Show all products")}>Browse all</button>
       <button type="button" disabled={!priced.length} onClick={()=>start("budget","Show the lowest prices")}>Lowest price</button>
       <button type="button" disabled={priced.length<2} onClick={()=>start("compare","Compare the first two priced items")}>Compare two</button>
      </div>
      <div className={css.jHint}>{items.length?"Interactive preview · Searches selected products locally. No AI service is connected.":"Select products in Products & margins to test this preview with your catalogue."}</div>
     </div>
    </div>
   </div>
   <div className={css.jInfo}>
    <span>PAID THEME</span>
    <h3>Juniper</h3>
    <p>A chat-style shop where customers can search your catalogue, explore categories and compare prices.</p>
    <ul><li>Light and dark appearance</li><li>Mobile shopping layout</li><li>Product photos and USD prices</li></ul>
    {offline?<strong>Contact for pricing</strong>:
     <a href="/support/new?topic=juniper-theme" target="_blank" rel="noopener noreferrer">Contact for pricing</a>}
    <small>Preview only. {offline?"":"Opens a support draft in a new tab. "}Your selected theme stays unchanged.</small>
   </div>
 </section>
}
