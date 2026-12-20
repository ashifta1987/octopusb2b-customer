"use client";
import {useState,useEffect,useRef} from "react";
import Link from "next/link";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import Image from "next/image";
import {useRouter} from "next/navigation";
import {createClient} from "@/lib/supabase/client";
import {startBrandJob,searchProducts,type ArtworkRoute} from "./actions";
import {routes,methods,packs,countries,countryName,surfaces,type Product} from "../options";
const steps=["Product","Brand & artwork","Customization","Quantity & delivery","Review"];
const field="mt-1 block w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm font-normal text-slate-900 focus:border-blue-600";
const btn="min-h-11 rounded-md border border-blue-200 px-4 py-2.5 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50";
const primary="min-h-11 rounded-md bg-blue-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-50";
const draftKey=(o:string,u:string)=>"octopus.brand.1."+o+"."+u;
const countryList=countries.map(c=>[c,countryName(c)]).sort((a,b)=>a[1].localeCompare(b[1],"en"));
type Logo={name:string;path:string;preview?:string};
const empty={selected:null as Product|null,link:"",brand:"",route:"" as ArtworkRoute|"",files:[] as Logo[],colours:"",carriers:[] as string[],method:"unsure",packaging:"unsure",markets:[] as string[],quantity:"",target:"",country:"",destination:"",date:"",notes:""};
export function DraftLink({orgId,userId}:{orgId:string;userId:string}){
 const [has,set]=useState(false);
 useEffect(()=>{try{set(!!localStorage.getItem(draftKey(orgId,userId)))}catch{}},[orgId,userId]);
 return has?<Link className={btn+" inline-block"} href="/brand/new?draft=1">Resume saved draft on this device →</Link>:null;
}
function choices(options:Record<string,string>,selected:string[],choose:(id:string)=>void){
 return <div className="mt-2 grid gap-2 sm:grid-cols-2">{Object.entries(options).map(([id,label])=>{
 const active=selected.includes(id);
 return <button type="button" key={id} aria-pressed={active} onClick={()=>choose(id)} className={"flex items-center gap-3 rounded-md border p-3 text-left text-sm font-semibold "+(active?"border-blue-600 bg-blue-50 text-blue-900":"border-slate-200 hover:border-blue-400")}><span aria-hidden className={"flex h-5 w-5 shrink-0 items-center justify-center rounded-full border "+(active?"bg-blue-700 text-white":"border-slate-300")}>{active?"✓":""}</span>{label}</button>})}</div>;
}
function Photo({item}:{item:Product}){return item.image_url&&/^https?:|^\//.test(item.image_url)?<Image src={item.image_url} alt="" width={60} height={60} className="h-14 w-14 shrink-0 rounded object-contain"/>:null}
export type RepeatBrief=Pick<typeof empty,"link"|"brand"|"route"|"files"|"colours"|"carriers"|"method"|"packaging"|"markets"|"quantity"|"country"|"destination"|"notes"> & {source:string};
export function BrandForm({orgId,userId,product,resume,brief}:{brief?:RepeatBrief;orgId:string;userId:string;product:Product|null;resume:boolean}){
 const key=draftKey(orgId,userId)+(brief?".repeat."+brief.source:""),router=useRouter();
 const [d,set]=useState({...empty,...brief,selected:product}),[step,go]=useState(0),[msg,say]=useState(""),[busy,wait]=useState(""),[dirty,mark]=useState(false),[done,finish]=useState(false);
 const [q,query]=useState(""),[items,results]=useState<Product[]>([]),[searching,loading]=useState(true),[searchError,fail]=useState(false);
 const [hasDraft,found]=useState(false);
 const top=useRef<HTMLDivElement>(null);
 const lock=useRef(false);
 const urls=useRef<string[]>([]);
 const [today,setToday]=useState("");
 useEffect(()=>{
   const now=new Date();setToday(new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10));
   try{const old=localStorage.getItem(key);found(!!old);if(old&&resume){set({...empty,...JSON.parse(old)});say("Saved draft restored. Review the details before submitting.")}}catch{say("This browser could not open the draft.")}
   return ()=>{urls.current.forEach(u=>URL.revokeObjectURL(u))};
 },[key,resume]);
 useEffect(()=>{
  if(!dirty||done)return;
  const leave=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
  const click=(e:MouseEvent)=>{if(e.target instanceof Element&&e.target.closest("a[href]")&&!e.ctrlKey&&!e.metaKey&&!confirm("Leave without saving your latest changes?")){e.preventDefault();e.stopPropagation()}};
  window.addEventListener("beforeunload",leave);document.addEventListener("click",click,true);
  return()=>{window.removeEventListener("beforeunload",leave);document.removeEventListener("click",click,true)};
 },[dirty,done]);
 useEffect(()=>{
  if(step!==0||d.selected)return;
  let alive=true;loading(true);fail(false);
  const timer=setTimeout(()=>{searchProducts(q).then(a=>{if(alive)results(a)}).catch(()=>{if(alive)fail(true)}).finally(()=>{if(alive)loading(false)})},320);
  return()=>{alive=false;clearTimeout(timer)};
 },[q,step,d.selected]);
 function patch(values:Partial<typeof d>){set(prev=>({...prev,...values}));mark(true);say("")}
 function save(){
  try{
   if(!resume && !saved.current && hasDraft && !confirm("Replace the existing draft on this device?"))return;
   localStorage.setItem(key,JSON.stringify({...d,files:d.files.map(({path,name})=>({path,name}))}));
   saved.current=true;mark(false);found(true);say(brief?"Draft saved. Open Repeat order on "+brief.source+" to resume.":"Draft saved on this browser. Resume it from Make My Brand.")
  }catch{say("Draft could not be saved. Check your browser storage.")}
 }
 function issue(i:number){
  if(i===0&&!d.selected){try{const u=new URL(d.link);if(!["http:","https:"].includes(u.protocol)||u.username||u.password||d.link.length>500)throw Error()}catch{return "Select a catalogue product or enter its full web address."}}
  if(i===1&&!d.brand.trim())return "Enter your brand name.";
  if(i===1&&!d.route)return "Choose how you want to supply artwork.";
  if(i===2&&!d.carriers.length)return "Select at least one place for your branding.";
  if(i===3){
   if(!/^\d+$/.test(d.quantity)||Number(d.quantity)<1||Number(d.quantity)>2147483647)return "Enter a whole number of units above zero.";
   if(d.target&&!/^\d{1,9}(\.\d{1,2})?$/.test(d.target))return "Enter the target price in USD with up to two decimals.";
   if(!d.markets.length)return "Add at least one selling market.";
   if(!d.destination||(d.destination==="bulk"&&!d.country))return "Choose a delivery option and destination.";
   if(d.date&&d.date<today)return "Choose today or a future date.";
  }
  return "";
 }
 function navigate(n:number){say("");go(n);top.current?.scrollIntoView({block:"start"})}
 async function upload(files:FileList|null){
  if(!files?.length||lock.current)return;
  const incoming=Array.from(files);
  if(d.files.length+incoming.length>8)return say("Attach up to eight files.");
  if(incoming.some(file=>!file.size||file.size>20971520||!/[.](pdf|ai|svg|png)$/i.test(file.name)))return say("Use non-empty AI, PDF, SVG or PNG files up to 20 MB each.");
  lock.current=true;wait("Uploading artwork…");say("");
  try{
   const bucket=createClient().storage.from("brand-logos");
   for(const file of incoming){
    const path=orgId+"/"+crypto.randomUUID()+"-"+file.name.replace(/[^a-zA-Z0-9_.-]/g,"-").replace(/\.{2,}/g,"-").slice(-90);
    const {error}=await bucket.upload(path,file,{upsert:false,contentType:file.type||"application/octet-stream"});
    if(error)throw Error();
    const preview=file.type==="image/png"?URL.createObjectURL(file):undefined;
    if(preview)urls.current.push(preview);
    set(prev=>({...prev,files:[...prev.files,{path,name:file.name,preview}]}));mark(true)
   }
  }catch{say("A file could not be uploaded. Check the list and retry missing files.")}finally{wait("");lock.current=false}
 }
 async function send(){
   if(lock.current||done)return;
   for(let i=0;i<4;i++){const problem=issue(i);if(problem){go(i);say(problem);return}}
   lock.current=true;wait("Submitting…");say("");
   try{
    const response=await startBrandJob({orgId,productId:d.selected?.id??"",productLink:d.link,brandName:d.brand,artworkRoute:d.route as ArtworkRoute,logoPaths:d.files.map(l=>l.path),neededBy:d.date,quantity:d.quantity,method:d.method,packaging:d.packaging,colours:d.colours,carriers:d.carriers,markets:d.markets,destination:d.destination,country:d.country,notes:d.notes,target:d.target});
    if(!response.ok){say(response.message);return}
    mark(false);finish(true);
    try{if(resume||saved.current)localStorage.removeItem(key)}catch{}
    router.replace("/brand"+(response.ref?"?project="+encodeURIComponent(response.ref):""));
   }catch{say("Submission could not be confirmed. Check your projects before trying again.")}finally{wait("");lock.current=false}
 }
 const saved=useRef(false);
 const review=[["Product",d.selected?.title||d.link],["Brand",d.brand],["Artwork",routes[d.route]],["Files",d.files.map(x=>x.name).join(", ")||"Provide later"],["Brand placement",d.carriers.join(", ")],["Method",methods[d.method]],["Packaging",packs[d.packaging]],["Colours",d.colours],["Quantity",d.quantity],["Target per unit",d.target?"US$ "+d.target:""],["Markets",d.markets.map(countryName).join(", ")],["Delivery",d.destination==="bulk"?countryName(d.country):d.destination?"Octopus warehouse":""],["Requested date",d.date],["Notes",d.notes]];
 if(done)return <p role="status" className="rounded border bg-white p-5">Project received. <Link href="/brand">View projects →</Link></p>;
 return <div ref={top} className="scroll-mt-20 space-y-3 text-sm [overflow-wrap:anywhere] sm:space-y-4">
 {brief&&<section className="rounded-md border border-blue-200 bg-blue-50 p-4 text-blue-950">
  <h2 className="font-semibold">New draft from {brief.source}</h2>
  <p className="mt-1">Review the copied brief. Pricing, dates and approvals start fresh.</p>
  {hasDraft&&!dirty&&!resume&&<Link className="mt-2 inline-block font-semibold underline" href={"/brand/new?repeat="+encodeURIComponent(brief.source)+"&draft=1"}>Resume saved repeat draft</Link>}
 </section>}
 <nav className="grid grid-cols-5 gap-1 md:gap-2" aria-label="Brand project steps">{steps.map((t,i)=><button key={t} aria-label={String(i+1)+" · "+t} type="button" aria-current={i===step?"step":undefined} disabled={i>step||!!busy} className={"min-h-11 rounded-md border p-1 text-center md:p-3 md:text-left font-semibold "+(i===step?"border-blue-900 bg-blue-900 text-white":i<step?"border-blue-300 bg-blue-50 text-blue-800":"border-slate-200 bg-white text-slate-500")} onClick={()=>navigate(i)}>{i<step?"✓":i+1}<span className="hidden md:inline"> · {t}</span></button>)}</nav>
 {hasDraft&&!brief&&!resume&&!dirty&&<Link className="block font-semibold text-primary" href="/brand/new?draft=1">Resume saved draft →</Link>}
 <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_290px]">
 <section className="min-w-0 rounded-lg border border-blue-200 bg-white">
 <h2 className="rounded-t-lg border-b border-blue-200 bg-blue-50 px-5 py-4 text-base font-bold text-blue-950">Step {step+1} of 5 · {steps[step]}</h2>
 <fieldset disabled={!!busy} className="min-w-0 space-y-5 p-3 sm:p-5">
 {step===0&&<>{d.selected?<div className="flex flex-wrap items-center gap-3 rounded border border-blue-200 p-3 [&>button]:w-full sm:[&>button]:w-auto"><div className="min-w-0 flex-auto"><ProductSummary compact title={d.selected.title} image={d.selected.image_url} description={d.selected.description} /></div><button className={btn} onClick={()=>patch({selected:null})}>Change product</button></div>:<>
 <label className="block font-semibold">Find a sourcing product<input className={field} type="search" placeholder="Search by product name" value={q} onChange={e=>query(e.target.value)}/></label>
 <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">{searching?"Searching…":searchError?"Catalogue unavailable. Enter a link below.":!items.length?"No matches. Try another name or use a link.":items.map(item=><button className="flex w-full items-center gap-3 p-2 text-left hover:bg-blue-50" key={item.id} onClick={()=>patch({selected:item,link:""})}><Photo item={item}/><span className="min-w-0 flex-1 line-clamp-2 [overflow-wrap:anywhere]">{item.title}</span><span className="text-primary">Select</span></button>)}</div>
 <label className="block font-semibold">Or paste a product link<input type="url" maxLength={500} className={field} value={d.link} placeholder="https://" onChange={e=>patch({link:e.target.value})}/></label></>}</>}
 {step===1&&<>
 <label className="block font-semibold">Brand name<input maxLength={120} className={field} value={d.brand} onChange={e=>patch({brand:e.target.value})}/></label>
 <div><b>Artwork preference</b>{choices(routes,[d.route],route=>patch({route:route as ArtworkRoute}))}<p className="mt-2 text-slate-600">{d.route==="design_for_me"?"Share references or describe your design in the notes.":"For print-ready files, outline fonts and include 3 mm bleed."}</p></div>
 <label className="block rounded-md border-2 border-dashed border-blue-200 bg-blue-50 p-5" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void upload(e.dataTransfer.files)}}><b>Drop artwork here or choose files</b><p>Optional · AI, PDF, SVG or PNG · 20 MB each · up to 8 files</p><input className="mt-3 max-w-full" type="file" multiple accept=".ai,.pdf,.svg,.png" onChange={e=>{void upload(e.target.files);e.target.value=""}}/></label>
 {d.files.map(l=><div key={l.path} className="flex items-center gap-2">{l.preview&&<Image src={l.preview} unoptimized width={50} height={50} alt="Logo preview"/>}<span className="flex-1 break-all">{l.name}</span><button className="text-red-700" onClick={()=>patch({files:d.files.filter(x=>x.path!==l.path)})}>Detach</button></div>)}
 <p className="text-xs text-slate-600">Uploads are stored privately for your company. Detaching removes the file from this brief only.</p></>}
 {step===2&&<>
 <div><b>Where should your brand appear?</b>{choices(Object.fromEntries(surfaces.map(x=>[x,x])),d.carriers,x=>patch({carriers:d.carriers.includes(x)?d.carriers.filter(y=>y!==x):[...d.carriers,x]}))}</div>
 <div><b>Preferred method</b><p className="text-slate-600">The factory will confirm suitability for this product.</p>{choices(methods,[d.method],method=>patch({method}))}</div>
 <div><b>Packaging</b>{choices(packs,[d.packaging],packaging=>patch({packaging}))}</div>
 <label className="block font-semibold">Colours or Pantone codes (optional)<input className={field} maxLength={300} value={d.colours} onChange={e=>patch({colours:e.target.value})}/></label></>}
 {step===3&&<>
 <div className="grid gap-4 sm:grid-cols-2"><label>Run quantity (units)<input className={field} type="number" min="1" value={d.quantity} onChange={e=>patch({quantity:e.target.value})}/></label><label>Target USD per unit (optional)<input className={field} type="number" min="0" step=".01" value={d.target} onChange={e=>patch({target:e.target.value})}/></label></div>
 <label className="block">Selling markets<select className={field} value="" onChange={e=>{if(e.target.value)patch({markets:[...new Set([...d.markets,e.target.value])]})}}><option value="">Add a country</option>{countryList.map(([c,name])=><option key={c} value={c}>{name}</option>)}</select></label>
 <div className="flex flex-wrap gap-2">{d.markets.map(c=><button key={c} className={btn} onClick={()=>patch({markets:d.markets.filter(m=>m!==c)})}>{countryName(c)} ×</button>)}</div>
 <div><b>Stock destination</b>{choices({warehouse:"Octopus warehouse",bulk:"Bulk shipment"},[d.destination],destination=>patch({destination}))}</div>
 {d.destination==="bulk"&&<label className="block">Delivery country<select className={field} value={d.country} onChange={e=>patch({country:e.target.value})}><option value="">Choose country</option>{countryList.map(([c,name])=><option key={c} value={c}>{name}</option>)}</select></label>}
 <label className="block">Requested delivery date (optional)<input className={field} type="date" min={today} value={d.date} onChange={e=>patch({date:e.target.value})}/></label>
 <label className="block">Project instructions (optional)<textarea rows={4} className={field} maxLength={1800} value={d.notes} onChange={e=>patch({notes:e.target.value})}/></label></>}
 {step===4&&<><p>Check your brief. Your team will confirm feasibility, pricing and timing before production.</p>{d.selected && <ProductSummary title={d.selected.title} image={d.selected.image_url} description={d.selected.description} />}<dl>{review.filter(([k])=>!d.selected||k!=="Product").map(([k,v])=><div key={k} className="grid gap-1 border-b border-slate-100 py-2 sm:grid-cols-[160px_1fr]"><dt className="text-slate-500">{k}</dt><dd className="whitespace-pre-wrap break-words font-semibold">{v||"Not specified"}</dd></div>)}</dl></>}
 </fieldset>
 {(msg||busy)&&<p role="status" className="mx-5 mb-3 rounded bg-amber-50 p-3 text-amber-950">{busy||msg}</p>}
 <div className="grid grid-cols-2 items-center gap-2 border-t border-slate-200 p-3 sm:flex sm:flex-wrap sm:gap-3 sm:p-4">
 {step>0&&<button className={btn} disabled={!!busy} onClick={()=>navigate(step-1)}>Previous</button>}
 <button className="min-h-11 font-semibold text-primary" disabled={!!busy} onClick={save}>Save draft</button>
 <button data-kyc={step === 4 ? "brand" : undefined} className={primary+(step>0?" col-span-2":"")+" sm:ml-auto"} disabled={!!busy} onClick={()=>{const problem=issue(step);if(problem)say(problem);else if(step===4)void send();else navigate(step+1)}}>{step===4?"Submit for quotation":"Continue →"}</button>
 </div></section>
 <aside className="min-w-0 rounded-lg border border-blue-100 bg-white xl:sticky xl:top-4"><h2 className="rounded-t-lg bg-blue-950 p-4 font-bold text-white">Project summary</h2>
 <div className="space-y-3 p-4">{d.selected&&<ProductSummary compact title={d.selected.title} image={d.selected.image_url} description={d.selected.description}/>} {review.filter(([k,v])=>(!d.selected||k!=="Product")&&v&&["Product","Brand","Quantity","Markets","Delivery","Artwork"].includes(k)).map(([k,v])=><div key={k}><p className="text-xs text-slate-500">{k}</p><p className="break-words font-semibold">{v}</p></div>)}
 <p className="rounded bg-blue-50 p-3 text-blue-950">No payment now. Your project team will review the brief and arrange a proof and quotation.</p><p className="text-xs text-slate-600">Drafts stay in this browser for this account and company.</p></div></aside>
 </div></div>
}