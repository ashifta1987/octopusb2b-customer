"use client";
import {useState,useEffect} from "react";
import {createClient} from "@/lib/supabase/client";
import {Handoff} from "./build/Builder";
import {destinations} from "@/lib/shipping-parcel";

type Site={id:string;name:string;country:string;auto:boolean;handle:string|null};
type Item={id:string;title:string;visible:boolean;priceCents:number|null};
type Review={client:string;site:string;country:string;before:Item;after:Omit<Item,"title">;expires:string};
const terms=(item:Pick<Item,"visible"|"priceCents">)=>
  (item.visible?"Visible":"Hidden")+" · "+(item.priceCents===null?"Price pending":"US$"+(item.priceCents/100).toFixed(2));
async function owner<T>(op:string,target:string,id?:string):Promise<T>{
 const db=createClient() as unknown as {rpc(n:string,a:object):Promise<{error:unknown;data:T}>};
 const r=await db.rpc("ds_site_owner",{op,target,payload:id?{id}:{}});
 if(r.error||!r.data)throw new Error("Unavailable");
 return r.data;
}
const btn="min-h-11 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const field="max-w-full rounded-lg border border-slate-300 p-2 bg-white min-w-0";
const panel="break-words rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-sm";
const root="https://app.octopusb2b.com/api/storefront/";
async function rpc<T>(op:string,site_id?:string,params:object={}):Promise<T>{
 const db=createClient() as unknown as {rpc(n:string,a:object):Promise<{error:unknown;data:T}>};
 const r=await db.rpc("ds_site_manage",{op,site_id:site_id??null,params});
 if(r.error)throw new Error();
 return r.data;
}
export default function Sites(){
 const [sites,setSites]=useState<Site[]>([]);
 const [selected,select]=useState("");
 const [filter,setFilter]=useState("");
 const [items,setItems]=useState<Item[]>([]);
 const [busy,wait]=useState(true);
 const [notice,say]=useState("");
 const [key,show]=useState("");
 const [proposal,setProposal]=useState<{id:string;target:string;review:Review}|null>(null);
 const [allowed,setAllowed]=useState(false);
 const active=sites.find(s=>s.id===selected);
 useEffect(()=>{
   let live=true;
   const query=new URLSearchParams(location.search);
   const target=query.get("site"),id=query.get("review");
   rpc<Site[]>("list").then(async x=>{
     if(!live)return;
     setSites(x);setAllowed(true);
     if(target&&!id&&x.some(s=>s.id===target)){
       const rows=await rpc<Item[]>("items",target);
       if(live){setItems(rows);select(target)}
     }
     if(target&&id){
       try{
         const review=await owner<Review>("review",target,id);
         if(live)setProposal({id,target,review});
       }catch{if(live)say("Review unavailable. The listing may have changed, expired or already been reviewed. Check your owner account.")}
     }
   }).catch(()=>{if(live)say("Sites unavailable. Sign in as the store owner and try again.")}).finally(()=>{if(live)wait(false)});
   return ()=>{live=false};
 },[]);
 async function decide(op:"approve"|"dismiss"|"disconnect"){
   const target=op==="disconnect"?selected:proposal?.target;
   if(busy||!target)return;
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
   wait(true);say("");show("");if(id!==selected)setFilter("");if(op!=="item"){select("");setItems([])}
   try{
     const result=op==="open"?{id,key:""}:await rpc<{id:string;key:string|null}>(op,id,params);
     show(result.key||"");
     setSites(await rpc<Site[]>("list"));
     if(op!=="revoke"){
       setItems(await rpc<Item[]>("items",result.id));select(result.id||"");
     }
     if(op!=="open")say(op==="item"?"Product saved. Refresh your website to check the updated catalogue.":op==="revoke"?"Connection revoked.":"Saved. Refresh your website to see changes.");
   }catch{say("Could not confirm the latest state. Reload before retrying.")}
   finally{wait(false)}
 }
 return <main className="mx-auto max-w-4xl space-y-5 p-5 text-slate-900">
  <a href="/dropshipping" className="text-sm underline">← Dropshipping</a>
  <h1 className="text-3xl font-bold">Connected websites</h1>
  <p>Manage products, USD prices and access for each MCP website. Live checkout is off.</p>
  <p role="status">{busy?"Updating…":notice}</p>
  {proposal?<section className={panel}>
   <h2 className="text-xl font-bold">Review a change from {proposal.review.client}</h2>
   <p>{proposal.review.site} · {proposal.review.country} · {proposal.target.slice(0,8)}</p>
   <strong className="block">{proposal.review.before.title}</strong>
   <p>Current listing · {terms(proposal.review.before)}</p>
   <p>Proposed listing · {terms(proposal.review.after)}</p>
   <p className="text-sm">Approval updates the website feed, including any public link. Check delivery costs first. This suggestion expires at {new Date(proposal.review.expires).toLocaleString()}.</p>
   <div className="flex flex-wrap gap-4">
    <button className={btn} disabled={busy} onClick={()=>decide("approve")}>Approve change</button>
    <button disabled={busy} onClick={()=>decide("dismiss")}>Dismiss</button>
   </div>
  </section>:allowed&&<>
  <a href="/dropship/connected-sites/build" className={btn+" inline-block"}>Open MCP AI Store Builder</a>
  <details><summary className="cursor-pointer py-3 font-semibold">Advanced setup with a private website key</summary>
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
   <label className="block"><input type="checkbox" name="auto"/> Automatically include current and future eligible My Products</label>
   <p className="text-sm">Leave unchecked to choose products manually. Items without a retail price show Price pending. Verify delivery costs before setting prices.</p>
   <button className={btn} disabled={busy}>Generate website key</button>
  </form></details>

  {key&&<section className={panel}><strong>Save this key now. It appears only once.</strong>
   <p>Set OCTOPUS_STORE_KEY in your hosting server’s secrets. Keep it out of chat and browser code.</p>
   <code className="block break-all">{key}</code><button className={btn} onClick={()=>show("")}>Hide key</button></section>}
  {!sites.length&&!busy&&<p>No connected websites yet. Start with MCP AI Store Builder to choose your market and products.</p>}
  <div className="flex flex-wrap gap-2">{sites.map(s=><button className={btn+" max-w-full break-all aria-pressed:ring-4 aria-pressed:ring-blue-300"} key={s.id} disabled={busy} aria-pressed={selected===s.id} onClick={()=>run("open",s.id)}>{s.name} · {s.country} · {s.id.slice(0,8)}</button>)}</div>
  {active&&<section className={panel}>
   <h2 className="text-xl font-bold">{active.name} · {active.country}</h2>
   <p>{active.auto?"Automatic imports":"Manual selection"} · {items.filter(i=>i.visible).length} visible</p>
   <details><summary className="cursor-pointer py-3 font-semibold">Private API settings</summary>
   <p className="break-all">Website API · GET {root}v1</p>
   <p>Send the website key as a Bearer token from your server. Refresh the full catalogue every minute.</p>
   </details>
   <section className="space-y-2 rounded-xl bg-blue-50 p-4">
    <h3 className="font-bold">Manage products with ChatGPT or Claude</h3>
    <p>Add this MCP address in your AI app and sign in as the owner. Select {active.name} · {active.country} · {active.id.slice(0,8)}.</p>
    <code className="block break-all">{root}assistant</code>
    <p>For one hour, your AI app can see eligible items, including hidden ones. Ask it to show or hide a listing or suggest a USD price. Review the link it returns before making the change.</p>
    <button type="button" className="min-h-11 font-semibold underline" disabled={busy} onClick={()=>decide("disconnect")}>Disconnect AI access</button>
   </section>
   <p className="font-semibold">{active.handle?"Public catalogue link enabled":"Public catalogue link disabled"} · Website publishing is separate</p>
   {active.handle?<><details><summary className="cursor-pointer py-3 font-semibold">Get MCP link and website prompt · Change theme</summary><Handoff key={active.handle} name={active.name} country={active.country} handle={active.handle} site={active.id} items={items.filter(i=>i.visible)}/></details>
    <button className={btn} onClick={()=>{if(confirm("Disable the public catalogue link? Connected websites may stop showing products."))void run("private",selected)}}>Disable public MCP</button></>:
    <button className={btn} onClick={()=>{if(confirm("Anyone with this link can read all visible products and future additions. Enable public access?"))void run("public",selected)}}>Enable public MCP link</button>}
   <h3 className="font-bold">My Products</h3>
   {!items.length&&<p>No eligible single-unit products. <a className="underline" href="/dropship/pushed?tab=import">Review My Products</a> for approved photos and stock.</p>}
   {!!items.length&&<><p className="text-sm">Only checked products appear in the shared feed. Save each item separately. A blank price displays as Price pending.</p>
    <input type="search" className={field+" w-full min-h-11"} aria-label="Find a website product" placeholder="Find a website product" value={filter} onChange={e=>setFilter(e.target.value)}/>
    {!items.some(i=>i.title.toLowerCase().includes(filter.trim().toLowerCase()))&&<p role="status">No matching products. <button className="underline" onClick={()=>setFilter("")}>Clear search</button></p>}</>}
   {items.map(i=><form key={selected+":"+i.id+":"+i.priceCents+":"+i.visible} style={i.title.toLowerCase().includes(filter.trim().toLowerCase())?undefined:{display:"none"}} className="flex flex-wrap items-center gap-3 border-t py-3" onSubmit={e=>{
     e.preventDefault();const f=new FormData(e.currentTarget);
     const next={id:i.id,visible:f.has("visible"),priceCents:f.get("price")?Math.round(Number(f.get("price"))*100):null};
     if(next.visible===i.visible&&next.priceCents===i.priceCents){say("No changes to save.");return}
     if(active.handle&&(i.visible||next.visible)&&!confirm(i.title+" · "+terms(i)+" → "+terms(next)+". Update the shared catalogue?"))return;
     void run("item",selected,next);
   }}>
    <label className="min-w-0 basis-48 grow break-words"><input type="checkbox" name="visible" disabled={busy} defaultChecked={i.visible}/> {i.title}</label>
    <input className={field+" w-32"} aria-label={"USD for "+i.title} name="price" disabled={busy} type="number" placeholder="USD" min=".01" max="999999.99" step=".01" defaultValue={i.priceCents===null?"":i.priceCents/100}/>
    <button disabled={busy} className={btn}>Save item</button>
   </form>)}
   <details><summary className="cursor-pointer py-3 font-semibold">Connection settings</summary><div className="flex flex-wrap gap-4 border-t pt-4">
    <button onClick={()=>{if(confirm("Replace this website key immediately? Update your hosting secret afterwards."))void run("rotate",selected)}}>Rotate key</button>
    <button className="text-red-700" onClick={()=>{if(confirm("Disconnect this site and disable its public feed?"))void run("revoke",selected)}}>Disconnect site</button>
   </div></details>
  </section>}
 </>}
 </main>
}
