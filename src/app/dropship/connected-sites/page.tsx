"use client";
import {useState,useEffect} from "react";
import {createClient} from "@/lib/supabase/client";
import {IndependentStarter} from "@/components/store-builder/IndependentStarter";
import {sitePrices} from "./pricing";
import {destinations,validPostcode,needsPostcode} from "@/lib/shipping-parcel";

type Site={id:string;name:string;country:string;auto:boolean;handle:string|null};
type Item={id:string;title:string;image?:string|null;visible:boolean;priceCents:number|null};
type Review={client:string;site:string;country:string;before:Item;after:Omit<Item,"title">;expires:string};
const terms=(item:Pick<Item,"visible"|"priceCents">)=>
  (item.visible?"Visible":"Hidden")+" · "+(item.priceCents===null?"Price pending":"US$"+(item.priceCents/100).toFixed(2));
async function owner<T>(op:string,target:string,id?:string):Promise<T>{
 const db=createClient() as unknown as {rpc(n:string,a:object):Promise<{error:unknown;data:T}>};
 const r=await db.rpc("ds_site_owner",{op,target,payload:id?{id}:{}});
 if(r.error||!r.data)throw new Error("Unavailable");
 return r.data;
}
const btn="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const field="max-w-full rounded-lg border border-slate-300 p-2 bg-white min-w-0";
const panel="break-words rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-sm";
const root=process.env.NEXT_PUBLIC_PORTAL_ENV==="preview"?"/api/storefront/":"https://app.octopusb2b.com/api/storefront/";
async function rpc<T>(op:string,site_id?:string,params:object={}):Promise<T>{
 const db=createClient() as unknown as {rpc(n:string,a:object):Promise<{error:unknown;data:T}>};
 const r=await db.rpc("ds_site_manage",{op,site_id:site_id??null,params});
 if(r.error)throw new Error();
 return r.data;
}
export default function Sites(){
 const [sites,setSites]=useState<Site[]>([]);
 const [selected,select]=useState("");
 const [items,setItems]=useState<Item[]>([]);
 const [busy,wait]=useState(true);
 const [notice,say]=useState("");
 const [key,show]=useState("");
 const [proposal,setProposal]=useState<{id:string;target:string;review:Review}|null>(null);
 const [allowed,setAllowed]=useState(false);
 const [postcode,postal]=useState("");
 const [quotes,setQuotes]=useState<Awaited<ReturnType<typeof sitePrices>>>(null);
 const [edits,setEdits]=useState<Record<string,string>>({});
 const [origin,setOrigin]=useState("");
 const [stamp,checked]=useState(0);
 const active=sites.find(s=>s.id===selected);
 useEffect(()=>{
   let live=true;
   if(root.startsWith("/"))setOrigin(location.origin);
   const query=new URLSearchParams(location.search);
   const target=query.get("site"),id=query.get("review");
   rpc<Site[]>("list").then(async x=>{
     if(!live)return;
     setSites(x);setAllowed(true);
     if(target&&id){
       try{
         const review=await owner<Review>("review",target,id);
         if(live)setProposal({id,target,review});
       }catch{if(live)say("Review unavailable. The listing may have changed, expired or already been reviewed. Check your owner account.")}
     }
   }).catch(()=>{if(live)say("Sites unavailable. Sign in as the store owner and try again.")}).finally(()=>{if(live)wait(false)});
   return ()=>{live=false};
 },[]);
 const market=proposal?.review.country??active?.country??"";
 const targetSite=proposal?.target??selected;
 useEffect(()=>{
  setQuotes(null);setEdits({});postal("");checked(0);
 },[targetSite]);
 useEffect(()=>{
  if(!stamp)return;
  const timeout=setTimeout(()=>setQuotes(null),300000);
  return ()=>clearTimeout(timeout);
 },[stamp]);
 async function checkPrices(){
  if(!targetSite||!validPostcode(market,postcode)||busy)return;
  wait(true);say("");setQuotes(null);
  try{
   const prices=await sitePrices(targetSite,postcode);
   if(!prices?.length)throw Error();
   checked(Date.now());setQuotes(prices);
   say("Delivery checked. Review each price before showing it.");
  }catch{say("No verified delivery costs. Check stock and postcode, then retry.");}
  finally{wait(false)}
 }
 const delivery=<div className="space-y-3 rounded-xl bg-slate-50 p-4">
  <h3 className="font-bold">Review delivery and prices · {market}</h3>
  <p className="text-sm">Suggestions target 30% profit after delivery, handling and a 3% fee estimate. Visible listings need at least 15% margin. Taxes and duties may apply.</p>
  <label className="block">Delivery postcode {needsPostcode(market)?"(required)":"(optional)"} <input className={field} maxLength={20} disabled={busy} value={postcode} onChange={e=>{postal(e.target.value);setQuotes(null)}}/></label>
  <button className={btn} disabled={busy||!validPostcode(market,postcode)} onClick={checkPrices}>Check delivery and suggest prices</button>
 </div>;
 const proposed=proposal?.review.after;
 const minimum=quotes?.find(q=>q.id===proposed?.id)?.minimum;
 const blocked=!!proposed?.visible&&(!minimum||!proposed.priceCents||proposed.priceCents<minimum);
 async function decide(op:"approve"|"dismiss"|"disconnect"){
   const target=op==="disconnect"?selected:proposal?.target;
   if(busy||!target||(op==="approve"&&blocked))return;
   if(op==="approve"&&proposed?.visible&&Date.now()-stamp>300000){setQuotes(null);say("Delivery check expired. Check again before approving.");return}
   if(op==="disconnect"&&!confirm("Disconnect all your AI sessions for this website and discard pending suggestions?"))return;
   wait(true);say("");
   try{
     await owner(op,target,proposal?.id);
     setProposal(null);
     window.history.replaceState(null,"",location.pathname);
     say(op==="approve"?"Listing updated. Checkout is off.":op==="dismiss"?"Suggestion dismissed.":"AI access disconnected.");
     if(op!=="disconnect"){setItems(await rpc<Item[]>("items",target));select(target)}
   }catch{say("Unable to confirm. Refresh the website and check the listing before trying again.")}
   finally{wait(false)}
 }
 async function run(op:string,id?:string,params?:object){
   if(busy)return;
   if(key&&!confirm("Have you saved the website key? Continuing will hide it."))return;
   wait(true);say("");show("");if(op!=="item"){select("");setItems([]);}
   try{
     const result=op==="open"?{id,key:""}:await rpc<{id:string;key:string|null}>(op,id,params);
     if(op==="item"){
      const product=(params as {id:string}).id;
      setEdits(old=>{const next={...old};delete next[product];return next});
     }
     show(result.key||"");
     setSites(await rpc<Site[]>("list"));
     if(op!=="revoke"){
       setItems(await rpc<Item[]>("items",result.id));select(result.id||"");
     }
     if(op!=="open")say(op==="revoke"?"Connection revoked.":"Saved. Refresh your website to see changes.");
   }catch{say("Could not confirm the latest state. Reload before retrying.")}
   finally{wait(false)}
 }
 return <main className="mx-auto max-w-4xl space-y-5 p-5 text-slate-900">
  <a href="/dropship" className="text-sm underline">← My Stores</a>
  <h1 className="text-3xl font-bold">Independent AI Website</h1>
  <p>Manage independent websites alongside your hosted store. Each has its own selection, USD prices and access key. Catalogue only · Checkout off</p>
  <p role="status">{busy?"Updating…":notice}</p>
  {proposal?<section className={panel}>
   <h2 className="text-xl font-bold">Review a change from {proposal.review.client}</h2>
   <p>{proposal.review.site} · {proposal.review.country} · {proposal.target.slice(0,8)}</p>
   <strong className="block">{proposal.review.before.title}</strong>
   <p>Current listing · {terms(proposal.review.before)}</p>
   <p>Proposed listing · {terms(proposal.review.after)}</p>
   <p className="text-sm">Approval updates the website feed, including any public link. Check delivery costs first. This suggestion expires at {new Date(proposal.review.expires).toLocaleString()}.</p>
   <div className="flex flex-wrap gap-4">
    {proposed?.visible&&delivery}
    {blocked&&<p role="alert">{minimum?"Price too low. Minimum US$"+(minimum/100).toFixed(2):"Confirm delivery and a valid price before approving visibility."}</p>}
    <button className={btn} disabled={busy||blocked} onClick={()=>decide("approve")}>Approve change</button>
    <button disabled={busy} onClick={()=>decide("dismiss")}>Dismiss</button>
   </div>
  </section>:allowed&&<>
  <form className={panel} onSubmit={e=>{
    e.preventDefault();const f=new FormData(e.currentTarget);
    if(!confirm("Create a new independent website connection?"))return;
    void run("create",undefined,{name:f.get("name"),country:f.get("country"),auto:f.has("auto")});
  }}>
   <h2 className="font-bold">Connect a website</h2>
   <div className="flex flex-wrap gap-3">
    <select required name="country" aria-label="Selling country" defaultValue="" className={field}>
     <option disabled value="">Selling country</option>
     {destinations.map(c=><option key={c} value={c}>{new Intl.DisplayNames(["en"],{type:"region"}).of(c)}</option>)}
    </select>
    <input required name="name" maxLength={60} placeholder="Website name" aria-label="Website name" className={field}/>
   </div>
   <label className="block"><input type="checkbox" name="auto"/> Automatically queue eligible My Products for price review</label>
   <p className="text-sm">Leave unchecked to choose products manually. New items stay hidden until you approve a retail price and visibility.</p>
   <button className={btn} disabled={busy}>Generate website key</button>
  </form>

  {key&&<section className={panel}><strong>Save this key now. It appears only once.</strong>
   <p>Set OCTOPUS_STORE_KEY in your hosting server’s secrets. Keep it out of chat and browser code.</p>
   <code className="block break-all">{key}</code><button className={btn} onClick={()=>show("")}>Hide key</button></section>}
  <div className="flex flex-wrap gap-2">{sites.map(s=><button className={btn+" max-w-full break-all"} key={s.id} disabled={busy} aria-pressed={selected===s.id} onClick={()=>run("open",s.id)}>{s.name} · {s.country} · {s.id.slice(0,8)}</button>)}</div>
  {active&&<section className={panel}>
   <h2 className="text-xl font-bold">{active.name} · {active.country}</h2>
   <p>{active.auto?"Automatic imports":"Manual selection"} · {items.filter(i=>i.visible).length} visible</p>
   <IndependentStarter key={active.id} items={items}/>
   <details>
   <summary className="cursor-pointer font-semibold">Connect an existing website</summary>
   <p className="break-all">Website API · GET {origin}{root}v1</p>
   <p>Send the website key as a Bearer token from your server. Refresh the full catalogue every minute.</p>
   </details>
   <section className="space-y-2 rounded-xl bg-blue-50 p-4">
    <h3 className="font-bold">Manage products with ChatGPT or Claude</h3>
    {root.startsWith("/")?<p>AI account connections are available in production only.</p>:<>
    <p>Add this MCP address in your AI app and sign in as the owner. Select {active.name} · {active.country} · {active.id.slice(0,8)}.</p>
    <code className="block break-all">{root}assistant</code>
    <p>For one hour, your AI app can see eligible items, including hidden ones. Ask it to show or hide a listing or suggest a USD price. Review the link it returns before making the change.</p></>}
    <button type="button" className="min-h-11 font-semibold underline" disabled={busy} onClick={()=>decide("disconnect")}>Disconnect AI access</button>
   </section>
   {active.handle?<><p className="break-all">Public read-only MCP link for ChatGPT or Claude · {origin}{root}mcp/{active.handle}</p>
    <button className={btn} onClick={()=>run("private",selected)}>Disable public MCP</button></>:
    <button className={btn} onClick={()=>{if(confirm("Anyone with this link can read all visible products and future additions. Enable public access?"))void run("public",selected)}}>Enable public MCP link</button>}
   {items.length>0&&delivery}
   <h3 className="font-bold">My Products · {items.filter(i=>!i.priceCents).length} awaiting a price</h3>
   {!items.length&&<p>No eligible single-unit products. Check My Products, approved photos and stock.</p>}
   {items.map(i=>{
    const q=quotes?.find(x=>x.id===i.id);
    return <form key={i.id+String(i.visible)+String(i.priceCents)} className="flex flex-wrap items-center gap-3 border-t py-3" onSubmit={e=>{
     e.preventDefault();const f=new FormData(e.currentTarget);
     const priceCents=f.get("price")?Math.round(Number(f.get("price"))*100):null;
     if(f.has("visible")){
      if(!q||!priceCents||priceCents<q.minimum||Date.now()-stamp>300000){say("Recheck delivery and enter a price meeting the minimum.");return}
      if(!confirm("Show "+i.title+" for US$"+(priceCents/100).toFixed(2)+" on "+active.name+"?"))return;
     }
     void run("item",selected,{id:i.id,visible:f.has("visible"),priceCents});
   }}>
    <label className="min-w-0 basis-48 grow break-words"><input type="checkbox" name="visible" defaultChecked={i.visible}/> {i.title}</label>
    <input className={field+" w-32"} aria-label={"USD for "+i.title} name="price" type="number" placeholder="USD" min=".01" max="999999.99" step=".01" value={edits[i.id]??(i.priceCents===null?"":(i.priceCents/100).toFixed(2))} onChange={e=>setEdits({...edits,[i.id]:e.target.value})}/>
    <button className={btn}>Save item</button>
    {q?<div className="w-full text-sm">{q.pending?"Pending review · ":""}Delivered cost ${(q.cost/100).toFixed(2)} · Minimum ${(q.minimum/100).toFixed(2)} · <button type="button" className="underline" onClick={()=>setEdits({...edits,[i.id]:(q.suggested/100).toFixed(2)})}>Use ${(q.suggested/100).toFixed(2)}</button></div>:quotes&&<p>Delivery unavailable for this product.</p>}
   </form>})}
   <div className="flex flex-wrap gap-4 border-t pt-4">
    <button onClick={()=>{if(confirm("Replace this website key immediately? Update your hosting secret afterwards."))void run("rotate",selected)}}>Rotate key</button>
    <button className="text-red-700" onClick={()=>{if(confirm("Disconnect this site and disable its public feed?"))void run("revoke",selected)}}>Disconnect site</button>
   </div>
  </section>}
 </>}
 </main>
}
