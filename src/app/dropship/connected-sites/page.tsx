"use client";
import {useState,useEffect} from "react";
import {createClient} from "@/lib/supabase/client";
import {destinations} from "@/lib/shipping-parcel";

type Site={id:string;name:string;country:string;auto:boolean;handle:string|null};
type Item={id:string;title:string;visible:boolean;priceCents:number|null};
const btn="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const field="rounded-lg border border-slate-300 p-2 bg-white min-w-0";
const panel="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-sm";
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
 const [items,setItems]=useState<Item[]>([]);
 const [busy,wait]=useState(true);
 const [notice,say]=useState("");
 const [key,show]=useState("");
 const active=sites.find(s=>s.id===selected);
 useEffect(()=>{
   let live=true;
   rpc<Site[]>("list").then(x=>{if(live)setSites(x)}).catch(()=>{if(live)say("Sites unavailable. Sign in as the store owner and try again.")}).finally(()=>{if(live)wait(false)});
   return ()=>{live=false};
 },[]);
 async function run(op:string,id?:string,params?:object){
   if(busy)return;
   if(key&&!confirm("Have you saved the website key? Continuing will hide it."))return;
   wait(true);say("");show("");select("");setItems([]);
   try{
     const result=op==="open"?{id,key:""}:await rpc<{id:string;key:string|null}>(op,id,params);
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
  <a href="/dropship/store-builder" className="text-sm underline">← Store Studio</a>
  <h1 className="text-3xl font-bold">Connected sites</h1>
  <p>Manage independent websites alongside your hosted store. Each has its own selection, USD prices and access key. Catalogue only · Checkout off</p>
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
  </form>
  <p role="status">{busy?"Updating…":notice}</p>
  {key&&<section className={panel}><strong>Save this key now. It appears only once.</strong>
   <p>Set OCTOPUS_STORE_KEY in your hosting server’s secrets. Keep it out of chat and browser code.</p>
   <code className="block break-all">{key}</code><button className={btn} onClick={()=>show("")}>Hide key</button></section>}
  <div className="flex flex-wrap gap-2">{sites.map(s=><button className={btn} key={s.id} disabled={busy} aria-pressed={selected===s.id} onClick={()=>run("open",s.id)}>{s.name} · {s.country}</button>)}</div>
  {active&&<section className={panel}>
   <h2 className="text-xl font-bold">{active.name} · {active.country}</h2>
   <p>{active.auto?"Automatic imports":"Manual selection"} · {items.filter(i=>i.visible).length} visible</p>
   <p className="break-all">Website API · GET {root}v1</p>
   <p>Send the website key as a Bearer token from your server. Refresh the full catalogue every minute.</p>
   {active.handle?<><p className="break-all">Public read-only MCP link for ChatGPT or Claude · {root}mcp/{active.handle}</p>
    <button className={btn} onClick={()=>run("private",selected)}>Disable public MCP</button></>:
    <button className={btn} onClick={()=>{if(confirm("Anyone with this link can read all visible products and future additions. Enable public access?"))void run("public",selected)}}>Enable public MCP link</button>}
   <h3 className="font-bold">My Products</h3>
   {!items.length&&<p>No eligible single-unit products. Check My Products, approved photos and stock.</p>}
   {items.map(i=><form key={i.id} className="flex flex-wrap items-center gap-3 border-t py-3" onSubmit={e=>{
     e.preventDefault();const f=new FormData(e.currentTarget);
     void run("item",selected,{id:i.id,visible:f.has("visible"),priceCents:f.get("price")?Math.round(Number(f.get("price"))*100):null});
   }}>
    <label className="min-w-48 flex-1"><input type="checkbox" name="visible" defaultChecked={i.visible}/> {i.title}</label>
    <input className={field+" w-32"} aria-label={"USD for "+i.title} name="price" type="number" placeholder="USD" min=".01" max="999999.99" step=".01" defaultValue={i.priceCents===null?"":i.priceCents/100}/>
    <button className={btn}>Save item</button>
   </form>)}
   <div className="flex flex-wrap gap-4 border-t pt-4">
    <button onClick={()=>{if(confirm("Replace this website key immediately? Update your hosting secret afterwards."))void run("rotate",selected)}}>Rotate key</button>
    <button className="text-red-700" onClick={()=>{if(confirm("Disconnect this site and disable its public feed?"))void run("revoke",selected)}}>Disconnect site</button>
   </div>
  </section>}
 </main>
}