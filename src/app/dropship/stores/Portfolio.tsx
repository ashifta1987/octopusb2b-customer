"use client";
import {SellingCountry} from "@/components/country/country-picker";
import {useState,useEffect,useContext,useRef,useLayoutEffect} from "react";
import {LiveRatesProvider,RatesContext} from "@/components/catalogue/LiveRates";
import {destinations,validPostcode,needsPostcode} from "@/lib/shipping-parcel";
import {EMPTY_DRAFT,priceForMargin,priceProduct,type Shipping} from "@/lib/store-builder";
import {themes,defaults} from "@/lib/store-design";
import {previewOf} from "@/lib/store-conversation";
import {Shopping} from "@/components/store-builder/Shopping";
import {StoreCanvas} from "@/components/store-builder/StoreCanvas";
import {suggestDesign} from "../store-builder/hosted-actions";
import {changeOriginal,deleteArchivedProject,marketProducts,saveProject,changeWebsite,saveAddress,checkAddress,checkHosting} from "./actions";
import {suggestPages} from "../store-builder/content-actions";
import {freshContent} from "@/lib/studio-content";
import {Studio} from "@/components/store-builder/Studio";
import type {Draft} from "@/lib/store-builder";
import type {Slug} from "@/lib/store-pages";
import {Profile,Looks,Rules,Management,Review} from "./Panels";
import {visibleIds,issues,feeBp,type Workspace,type Listing,blank,copyMarket,selection,cents,type Project,type Settings,type Websites,type Addresses} from "./model";
import css from "./Stores.module.css";

const names=new Intl.DisplayNames(["en"],{type:"region"});
const label=(c:string)=>c?names.of(c)||c:"";
const steps=["Market","Design","Products","Preview"];
const countLabel=(count:number,noun:string)=>count+" "+noun+(count===1?"":"s");
const usd=(n:number)=>"$"+(n/100).toFixed(2);
type Catalogue=NonNullable<Awaited<ReturnType<typeof marketProducts>>>;
type Props={originalState?:{id:string;revision:number;archived:boolean;published:boolean};startArchived?:boolean;initialAddresses?:Addresses|null;published?:Websites|null;initial:Project[];start:boolean;legacy?:Settings};
export default function Portfolio({initial,start,legacy:initialLegacy,originalState,startArchived=false,published={},initialAddresses={}}:Props){
 const [legacy,setLegacy]=useState(initialLegacy);
 const [meta,setMeta]=useState(originalState);
 const [archived,showArchived]=useState(startArchived),[filter,findStore]=useState("");
 const [links,setLinks]=useState(initialAddresses);
 const [sites,setSites]=useState(published);
 const [review,confirmSite]=useState<Project>();
 async function visibility(p:Project,action:"publish"|"unpublish"){
  if(busy||!sites)return;
  wait(true);fail("");
  try{
   const result=await changeWebsite(action,p.id,p.revision,sites[p.id]?.revision??null);
   if("error" in result){fail(result.error);return}
   setSites(result.sites);jump(-1);notify(action==="publish"?"Website published. Checkout is off.":"Website offline. Your draft is saved.");
  }catch{fail("Could not confirm visibility. Reload to check the website.")}
  finally{wait(false);confirmSite(undefined)}
 }
 const [all,list]=useState(initial),[step,go]=useState(start?0:-1);
 const [row,record]=useState<Project>(),[data,set]=useState<Settings>(blank);
 const [invalid,flag]=useState(false);
 const [cat,load]=useState<Catalogue>(),[busy,wait]=useState(false),[error,fail]=useState("");
 const [note,notify]=useState("");
 const [key,identify]=useState("");
 const dirty=step>=0&&data!==(row?.data??blank);
 useEffect(()=>{if(!dirty&&!invalid)return;
 const leave=(e:MouseEvent)=>{
  const a=e.target instanceof Element?e.target.closest("a[href]"):null;
  if(!a||a.getAttribute("target")==="_blank"||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;
  if(!window.confirm("Leave without saving these changes?")){e.preventDefault();e.stopPropagation()}
 };
 document.addEventListener("click",leave,true);
 const warn=(e:BeforeUnloadEvent)=>e.preventDefault();window.addEventListener("beforeunload",warn);return()=>{document.removeEventListener("click",leave,true);window.removeEventListener("beforeunload",warn)}},[dirty,invalid]);
 function jump(n:number){confirmSite(undefined);flag(false);notify("");go(n);fail("");window.scrollTo(0,0)}
 const previousStep=useRef(step);
 useLayoutEffect(()=>{if(previousStep.current!==step){previousStep.current=step;document.getElementById("studio-title")?.focus({preventScroll:true})}},[step]);
 function begin(d:Settings=blank){set(d);record(undefined);identify(crypto.randomUUID());load(undefined);jump(0)}
 function exit(){if((!dirty&&!invalid)||window.confirm("Leave without saving these changes?"))jump(-1)}
 async function open(p:Project,destination=2){
  record(p);set(p.data);identify(p.id);load(undefined);jump(destination);wait(true);
  try{const c=await marketProducts(p.data.country,p.data.postcode,p.id);if(!c)throw Error();load(c)}
  catch{fail("Unable to check products. Check your connection and try again.")}finally{wait(false)}
 }
 async function update(p:Project,next:Settings){
  if(busy)return;
  wait(true);fail("");notify("");
  try{
   const result=await saveProject(p.id,p.revision,next);
   if(!result.project){fail(result.error);return false}
   const saved=result.project;
   list(prev=>prev.map(x=>x.id===p.id?saved:x));
   if(step>=0){set(saved.data);record(saved);confirmSite(undefined)}
   notify("Private draft saved.");return true
  }catch{fail("Save could not be confirmed. Reload to check the draft.");return false}
  finally{wait(false)}
 }
 async function save(next:number,override?:Settings){
  const payload=override??data;
  if(issues(payload)){fail(issues(payload));return}
  if(busy)return;
  wait(true);fail("");
  try{
   let p=row;
   if(!p||dirty||override){
    const id=key||crypto.randomUUID();identify(id);
    const result=await saveProject(id,row?.revision??0,payload);
    if(!result.project){fail(result.error);return}
    p=result.project;record(p);set(p.data);
    list([p,...all.filter(s=>s.id!==id)]);
   }
   if(next===2&&!cat){await open(p);return}
   jump(next);
  }catch{fail("Save could not be confirmed. Check My stores before trying again.")}finally{wait(false)}
 }
 async function brandIdea(){
  wait(true);notify("");fail("");
  try{
   const result=await suggestDesign(data.name.trim(),data.country,data.brief.trim());
   if(!result.ok){fail(result.message);return}
   set({...data,preset:result.design.preset,headline:result.headline,workspace:{...data.workspace,design:result.design}});
   notify("Review the suggested headline and theme. You can edit both before saving.");
  }catch{fail("AI unavailable. Continue with a manual theme.")}finally{wait(false)}
 }
 const change=(patch:Partial<Settings>)=>{set({...data,...patch});fail("")};
 const customize=(patch:Workspace)=>change({workspace:{...data.workspace,...patch}});
 const [expanded,expand]=useState<string>();
 const includesStore=(d:Settings,id="")=>(d.name+" "+label(d.country)+" "+d.country+" #"+id.slice(0,8)).toLowerCase().includes(filter.trim().toLowerCase());
 const matches=all.filter(p=>!!p.data.workspace?.archived===archived&&includesStore(p.data,p.id));
 const original=legacy&&!!meta?.archived===archived&&includesStore(legacy,meta?.id)?legacy:undefined;
 const archivedCount=all.filter(p=>p.data.workspace?.archived).length+(legacy&&meta?.archived?1:0);
 const originalRow=original&&meta?{id:meta.id,revision:meta.revision,data:original,updated:""}:undefined;
 async function originalAction(action:"archive"|"restore"|"erase"|"unpublish",code=""){
  if(busy||!legacy||!meta)return;
  wait(true);fail("");notify("");
  try{
   if(!await changeOriginal(meta.id,meta.revision,action,code)){
    fail("Store unchanged. Reload to check its current status and your owner access.");
    return;
   }
   if(action==="erase"){
    setLegacy(undefined);setMeta(undefined);
    if(!all.length){showArchived(false);findStore("")}
   }else setMeta({...meta,revision:meta.revision+1,archived:action==="archive",published:false});
   notify(legacy.name+" · "+({archive:"Moved to Archived. You can restore it there.",restore:"Restored to Active.",erase:"Permanently deleted.",unpublish:"Website offline. You can now archive it."})[action]);
  }catch{fail("Could not confirm this change. Reload My Stores before trying again.")}
  finally{wait(false);document.getElementById("studio-title")?.focus()}
 }
 async function permanentlyDelete(p:Project,confirmation:string){
  if(busy||!sites||sites[p.id]||!p.data.workspace?.archived)return;
  wait(true);fail("");notify("");
  try{
   if(!await deleteArchivedProject(p.id,p.revision,confirmation)){
    fail("Could not delete this store. Reload to check its status and your owner access.");
    return;
   }
   list(prev=>prev.filter(x=>x.id!==p.id));
   expand(undefined);
   if(all.length===1&&!legacy){showArchived(false);findStore("")}
   notify(p.data.name+" · #"+p.id.slice(0,8)+" permanently deleted.");
  }catch{fail("Deletion could not be confirmed. Reload to check Archived before trying again.")}
  finally{wait(false);document.getElementById("studio-title")?.focus()}
 }
 async function moveStore(p:Project,toArchive:boolean){
  if(!sites||sites[p.id]||busy)return;
  const ok=await update(p,{...p.data,workspace:{...p.data.workspace,archived:toArchive}});
  if(ok){
   expand(undefined);
   notify(p.data.name+" · #"+p.id.slice(0,8)+(toArchive?" moved to Archived. You can restore it there.":" restored to Active."));
  }
  document.getElementById("studio-title")?.focus();
 }
 const pc=validPostcode(data.country,data.postcode);
 const brandOK=!!data.name.trim()&&data.target>=15&&data.target<=70&&Number.isInteger(data.target);
 return <div className={css.stores}>
 <nav className={css.trail} aria-label="Store navigation">
 {step<0?<><a href="/dropship">← My dropship store</a><a href="/dropship/pushed?tab=import">My Products</a><a href="/dropship/connected-sites/build">MCP AI Store Builder</a></>:<button disabled={busy} onClick={exit}>← My stores</button>}
 <span>Checkout off</span></nav>
 <header className="customer-title"><h1 id="studio-title" tabIndex={-1}>{step<0?"My stores":step===0?"Choose your market":data.name||"Create your store"}</h1>
 {step<0?<button disabled={busy} className={css.primary} onClick={()=>begin()}>＋ Create website</button>:step>0&&step<3?<button disabled={busy||!brandOK||invalid} onClick={()=>save(-1)}>Save & exit</button>:null}</header>
 {step<0?<><div aria-live="polite">{note}{error&&<p role="alert">{error}</p>}{!sites&&<p>Visibility unavailable. Reload to check live websites.</p>}</div><fieldset disabled={busy}>
 {(all.length>0||legacy)&&<div className={css.toolbar}>
 <div className={css.row}><button aria-pressed={!archived} onClick={()=>{expand(undefined);showArchived(false)}}>Active ({all.length-archivedCount+(legacy?1:0)})</button>
 <button aria-pressed={archived} onClick={()=>{expand(undefined);showArchived(true)}}>Archived ({archivedCount})</button></div>
 <input type="search" value={filter} placeholder="Search by store, market or ID" aria-label="Search by store, market or ID" onChange={e=>findStore(e.target.value)}/></div>}
 {(!!all.length||legacy)&&!matches.length&&!original&&<section><h2>{filter.trim()?"No matching stores":archived?"No archived stores":"No active stores"}</h2>{!filter.trim()&&<p>{archived?"Archived drafts can be restored or permanently deleted.":"Create a website or restore a store from Archived."}</p>}{filter&&<button onClick={()=>findStore("")}>Clear search</button>}</section>}
 <div className={css.directory}>{matches.map(p=>{
 const visible=visibleIds(p.data);
 const priced=visible.filter(id=>p.data.prices[id]).length;
 const live=sites?.[p.id];
 const reference="#"+p.id.slice(0,8);
 const summary=!p.data.ids.length?"No products yet":!visible.length?"All products hidden":priced===visible.length?"All visible items priced":countLabel(visible.length-priced,"price")+" missing";
 return <section className={css.card} key={p.id}>
 <div className={css.identity}>
 {sites?.[p.id]?.items?.[0]?.image?<img src={sites[p.id].items![0].image} alt=""/>:<b>{p.data.name.slice(0,2).toUpperCase()}</b>}
 <div><h2>{p.data.name}</h2><small>{label(p.data.country)} · USD</small><small>Store {reference} · {p.updated?.slice(0,10)}</small></div></div>
 <div className={css.state}><span data-live={!!sites?.[p.id]}>{!sites?"Status unknown":live?"Published":archived?"Archived":"Private draft"}</span>
 {sites?.[p.id]&&sites[p.id].revision!==p.revision&&<small>Unpublished edits</small>}</div>
 <div className={css.inventory}><strong>{countLabel(p.data.ids.length,"product")} in draft</strong>
 <small>{live?.items?countLabel(live.items.length,"product")+" at publication":summary}</small></div>
 <div className={css.actions}>
 {archived?<button disabled={!sites||!!live} onClick={()=>void moveStore(p,false)}>Restore store</button>:
 <div className={css.row}><button className={css.primary} onClick={()=>open(p)}>{live?"Edit store":!p.data.ids.length?"Add products":"Continue setup"}</button>
 <a className={css.paymentLink} href={"/dropship/stores/payments?store="+encodeURIComponent(p.id)}>Payments</a>
 {visible.length>0&&p.data.ids.every(id=>p.data.prices[id])&&<button onClick={()=>open(p,3)}>Preview</button>}</div>}</div>
 <div className={css.controls}>
 <button aria-expanded={expanded===p.id} onClick={()=>expand(expanded===p.id?undefined:p.id)} aria-label={"Manage "+p.data.name+" "+reference}>Manage</button>
 {archived?<EraseStore project={p} disabled={!sites||!!live} erase={code=>void permanentlyDelete(p,code)}/>:<DeleteStore project={p} known={!!sites} published={!!live} remove={()=>void moveStore(p,true)} unpublish={()=>void visibility(p,"unpublish")}/>}
 </div>
 {expanded===p.id&&
 <div className={css.options}><small>Version {p.revision} · {summary}</small>
 {!archived&&<><div className={css.row}><button onClick={()=>begin(copyMarket(p.data))}>Duplicate</button>
<button onClick={()=>{record(p);set(p.data);identify(p.id);load(undefined);jump(1)}}>Business & design</button>
</div></>}
 {!archived&&<>{sites?.[p.id]?<div className={css.live}>
 {sites[p.id].publishedAt&&<small>Published {sites[p.id].publishedAt?.slice(0,10)}</small>}
 <a href={links?.[p.id]?.name?"/shop/"+links[p.id].name:"/s/"+sites[p.id].handle} target="_blank" rel="noopener noreferrer">Open website ↗</a>
 <button onClick={()=>void navigator.clipboard.writeText(location.origin+(links?.[p.id]?.name?"/shop/"+links[p.id].name:"/s/"+sites[p.id].handle)).then(()=>notify("Website link copied."),()=>fail("Open the website and copy the address."))}>Copy URL</button>
 {links?<WebsiteAddress p={p} saved={links[p.id]} update={setLinks}/>:<p>Reload to manage addresses.</p>}
 <details className={css.offline}><summary>Manage visibility</summary>{review?.id===p.id?<div><p>Take this website offline? The draft and URL will be kept.</p><button onClick={()=>void visibility(p,"unpublish")}>Confirm unpublish</button> <button onClick={()=>confirmSite(undefined)}>Cancel</button></div>:<button onClick={()=>confirmSite(p)}>Unpublish</button>}</details>
 </div>:sites&&<p>Private draft · Not published</p>}
 
 <Management key={p.revision} project={p} restore={next=>void update(p,next)}/></>}
 </div>}</section>})}
 {original&&<section className={css.card}>
 <div className={css.identity}><b>{original.name.slice(0,2).toUpperCase()||"OS"}</b><div><h2>{original.name||"Original store"}</h2>
 <small>{label(original.country)} · USD</small>{meta&&<small>Store #{meta.id.slice(0,8)}</small>}</div></div>
 <div className={css.state}><span data-live={!!meta?.published}>{!meta?"Status unknown":archived?"Archived":meta.published?"Published":"Private draft"}</span><small>Original workspace</small></div>
 <div className={css.inventory}><strong>{countLabel(original.ids.length,"product")}</strong><small>Prices preserved</small></div>
 <div className={css.actions}>{archived?<button onClick={()=>void originalAction("restore")}>Restore store</button>:<>
 <a href="/dropship/store-builder?workspace=original">Open original store ↗</a>
 <a className={css.paymentLink} href="/dropship/stores/payments?store=original">Payments</a>
 <button onClick={()=>begin(copyMarket(original))}>Copy into Studio</button></>}</div>
 <div className={css.controls}>{originalRow&&meta&&(archived?
  <EraseStore original project={originalRow} disabled={meta.published} erase={code=>void originalAction("erase",code)}/>:
  <DeleteStore project={originalRow} known published={meta.published} remove={()=>void originalAction("archive")} unpublish={()=>void originalAction("unpublish")} allowArchive/>)}</div>
 </section>}
 {!all.length&&!legacy&&<section><h2>Start your first store</h2><p>Choose a market, select saved products and check delivery before setting prices.</p></section>}</div></fieldset></>:<>
 <ol aria-label="Store setup">{steps.map((s,i)=><li key={s} aria-current={i===step?"step":undefined} data-done={step>i}>{i<step&&i>0?<button disabled={busy||invalid} onClick={()=>jump(i)}><span>✓</span> {s}</button>:<><span>{step>i?"✓":i+1}</span> {s}</>}</li>)}</ol>
 {step>0&&<div className={css.bar}><strong>{label(data.country)} {data.postcode} · USD</strong><small role="status">{busy?"Working…":dirty?"Unsaved changes":row?"Saved privately":"New draft"}</small></div>}
 <fieldset className={step<2?css.setup:undefined} disabled={busy}>
 {step===0&&<section><h2>Delivery destination</h2>
 <p>Your market determines which products can ship and how much delivery costs.</p>
 <div className={css.row}>{["GB","US","AE","AU"].map(c=><button key={c} aria-pressed={data.country===c} onClick={()=>change({country:c,postcode:""})}>{label(c)}</button>)}</div>
 <div><label htmlFor="store-country">Selling country</label><SellingCountry id="store-country" codes={destinations} value={data.country} onChange={country=>change({country,postcode:""})}/></div>
 {data.country&&<><label>Delivery postcode {needsPostcode(data.country)?"(required)":"(optional)"}<input maxLength={20} autoComplete="off" value={data.postcode} onChange={e=>change({postcode:e.target.value})}/></label>
 {!pc&&<p role="alert">Enter a valid postcode for your delivery quote.</p>}</>}
 <p>Prices are in USD and include delivery. Duties may apply.</p>
 {data.ids.length>0&&<p>Copying {countLabel(data.ids.length,"product")}. New delivery prices will be calculated from scratch.</p>}
 <button className={css.primary+" "+css.next} disabled={!data.country||!pc} onClick={()=>jump(1)}>Continue to website design →</button></section>}
 {step===0 && (all.length>0 || legacy) && !dirty && <section>
  <h2>Continue an existing website</h2>
  {all.filter(p=>!p.data.workspace?.archived).slice(0,3).map(p=><button className={css.resume} key={p.id} onClick={()=>open(p)}>
    <strong>{p.data.name}</strong> <span>{label(p.data.country)} · {countLabel(p.data.ids.length,"product")} →</span>
  </button>)}
  {legacy && !meta?.archived && <a className={css.resume} href="/dropship/store-builder?workspace=original">{legacy.name||"Original store"} · {label(legacy.country)} →</a>}
  {all.length>3 && <button onClick={exit}>View all websites</button>}
 </section>}
 {step===1&&<section><h2>Store details</h2><label>Store name<input maxLength={60} value={data.name} onChange={e=>change({name:e.target.value})}/></label>
 <Profile data={data} change={customize}/><div className={css.assist}><h3>Design with AI</h3><p>Optional. Describe your customers and the look you want, or choose your own theme below.</p>
 <label>Describe your audience and style for AI<textarea maxLength={240} placeholder="Minimal home essentials for busy families" value={data.brief} onChange={e=>change({brief:e.target.value})}/></label>
 <button disabled={!data.name.trim()||data.brief.trim().length<3} onClick={brandIdea}>Suggest theme and headline</button>
 {note&&<p role="status">{note}</p>}</div>
 <label>Homepage headline<input maxLength={80} value={data.headline} placeholder="Optional" onChange={e=>change({headline:e.target.value})}/></label>
 <Looks data={data} choose={preset=>change({preset,workspace:{...data.workspace,design:defaults(themes.find(t=>t.id===preset)!)}})}/>
 <label>Target margin after fees (%)<input type="number" min={15} max={70} value={data.target||""} onChange={e=>change({target:Number(e.target.value)})}/></label>
 <p>Suggested prices include a 3% payment fee. Set a whole number from 15% to 70%.</p>{data.name.trim()&&!brandOK&&<p role="alert">Enter a whole percentage from 15 to 70 to continue.</p>}
 {row&&<p>To change country, copy this store from My stores. Current prices stay intact.</p>}

 {issues(data)&&<p role="alert">{issues(data)}</p>}
 <div className={css.dock}>{!row&&<button onClick={()=>jump(0)}>Back</button>}<button className={css.primary} disabled={!brandOK||!!issues(data)} onClick={()=>save(2)}>Save and choose products →</button></div></section>}
 {step>=2&&!cat&&row&&<section role="status">{busy?"Loading products…":<button onClick={()=>open(row)}>Retry loading products</button>}</section>}
 {step>=2&&cat&&row&&<LiveRatesProvider key={row?.id} items={cat.items}><Workbench project={row} saveStudio={next=>update(row,next).then(Boolean)} site={sites?.[row.id]} {...{cat,data,step,set,jump,save,flag}} visibilityKnown={!!sites} publish={row&&sites&&!dirty?()=>confirmSite(row):undefined} live={!!(row&&sites?.[row.id])}/></LiveRatesProvider>}
 {step===3&&review&&row&&!dirty&&<section aria-label="Publication review">
 <h2>Publish {row.data.name}?</h2><p>Anyone with the link will see the website name, design, {countLabel(visibleIds(row.data).length,"visible product")} and USD prices for {label(row.data.country)}. {sites?.[row.id]?"This replaces the current public version.":""} Checkout stays off.</p>
 <Review data={row.data} site={sites?.[row.id]} titles={Object.fromEntries((cat?.products??[]).map(p=>[p.id,p.title]))}/><button className={css.primary} onClick={()=>void visibility(row,"publish")}>{busy?"Checking…":"Confirm publication"}</button> <button onClick={()=>confirmSite(undefined)}>Cancel</button></section>}
 </fieldset>
 {error&&<p role="alert">{error}</p>}
 </>}
 </div>
}

function Workbench({project,saveStudio,site,cat,data,step,set,jump,save,flag,publish,visibilityKnown,live:published}:{project:Project;site?:Websites[string];saveStudio:(next:Settings)=>Promise<boolean>;visibilityKnown:boolean;publish? :()=>void;live:boolean;flag:(n:boolean)=>void;cat:Catalogue;data:Settings;step:number;set:React.Dispatch<React.SetStateAction<Settings>>;jump:(n:number)=>void;save:(n:number,override?:Settings)=>Promise<void>}){
 const {phase,results}=useContext(RatesContext);
 const [query,search]=useState(""),[ai,thinking]=useState(false),[message,tell]=useState("");
 const [selectedOnly,filterSelected]=useState(false),[compact,setCompact]=useState(false);
 const live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false}},[]);
 const [category,chooseCategory]=useState(""),[page,showPage]=useState<Slug>();
 const [detail,view]=useState(0);
 const [typed,type]=useState<Record<string,string>>({});
 const invalidCards=data.ids.filter(id=>typed[id]!=null&&!cents(typed[id]));
 const hasInvalid=invalidCards.length>0;
 useEffect(()=>{flag(hasInvalid)},[hasInvalid,flag]);
 const shipping=new Map<string,Shipping>();
 for(const [id,r] of results)if(r.cheapest&&phase==="ready")shipping.set(id,{cents:r.cheapest.priceMinor,daysMin:r.cheapest.daysMin,daysMax:r.cheapest.daysMax});
 const {ids,prices}=data;
 const w=data.workspace??{},profile=w.profile??{};
 const customize=(patch:Workspace)=>set(prev=>({...prev,workspace:{...prev.workspace,...patch}}));
 const item=(id:string,patch:Listing)=>customize({items:{...w.items,[id]:{...w.items?.[id],...patch}}});
 const shown=visibleIds(data);
 const draft:Draft={...EMPTY_DRAFT,projectRef:{id:project.id,revision:project.revision},feeBp:feeBp(data),productIds:shown,country:data.country,name:data.name,headline:data.headline||data.name,prices,design:w.design??defaults(themes.find(t=>t.id===data.preset)??themes[0]),studio:w.studio,email:profile.email??"",returns:profile.returns??""};
 const picked=ids.map(id=>cat.products.find(p=>p.id===id)).filter(p=>p!=null).map(p=>{
  const opt=w.items?.[p.id];
  return {...p,title:opt?.title?.trim()||p.title,image:opt?.cover&&p.gallery?.includes(opt.cover)?opt.cover:p.image}
 });
 const active=picked.filter(p=>shown.includes(p.id));
 const missing=ids.filter(id=>!cat.products.some(p=>p.id===id));
 function economics(p:Catalogue["products"][number],values:Settings["prices"]){
  const quote=priceProduct(p,{prices:values,feeBp:draft.feeBp},shipping);
  const reserve=Math.round((w.ad??0)*100)+Math.ceil((quote.price??0)*(w.tax??0)/100);
  const profit=quote.profit==null?null:quote.profit-reserve;
  const marginBp=profit!=null&&quote.price?Math.floor(profit*10000/quote.price):quote.marginBp;
  const floor=priceProduct(p,{prices:values,feeBp:Math.max(300,draft.feeBp)},shipping);
  const low=quote.price&&((marginBp??10000)<(w.minimum??15)*100||floor.state!=="ok"||(floor.profit!=null&&floor.profit-reserve<quote.price*(w.minimum??15)/100));
  return {...quote,profit,marginBp,state:low?"low":quote.state};
 }
 const displayed={...prices};
 if(step===2)for(const p of picked){
  if(displayed[p.id]||typed[p.id]!=null)continue;
  const value=suggestedSellingPrice(p.id,priceProduct(p,draft,shipping).cost);
  if(value)displayed[p.id]=value;
 }
 const usesSuggestions=ids.some(id=>!prices[id]&&displayed[id]);
 const rows=picked.map(p=>({p,...economics(p,displayed)}));
 const complete=ids.length>0&&!missing.length&&rows.every(r=>r.cost!=null);
 const priceIssue=issues({...data,prices:displayed});
 const ready=complete&&shown.length>0&&!priceIssue&&rows.every(r=>r.state==="ok");
 function remove(id:string){
  set(selection(data,ids.filter(x=>x!==id)));
  const rest={...typed};delete rest[id];type(rest);
 }
 function add(nextIds:string[]){
  const next={...prices};
  for(const id of nextIds){
   if(!ids.includes(id)){
    const product=cat.products.find(p=>p.id===id);
    if(!product)continue;
    const value=typed[id]!=null?cents(typed[id]):suggestedSellingPrice(id,priceProduct(product,draft,shipping).cost);if(value)next[id]=value;
   }
  }
  set({...data,ids:nextIds,prices:next});
 }
 function editPrice(id:string,raw:string){
  type({...typed,[id]:raw});
  if(!ids.includes(id))return;
  const value=cents(raw);
  if(value)set({...data,prices:{...prices,[id]:value}});

 }
 function restorePrice(id:string){
  const next={...typed};delete next[id];type(next);
  if(ids.includes(id)){
   const restored={...prices};
   if(project.data.prices[id])restored[id]=project.data.prices[id];else delete restored[id];
   set({...data,prices:restored});
  }
 }
 function suggestedSellingPrice(id:string,cost:number|null){
  if(cost==null)return null;
  const base=cost+Math.round((w.ad??0)*100)+(w.tax?1:0);
  const fees=Math.max(300,draft.feeBp)+Math.ceil((w.tax??0)*100);
  const margin=Math.max(w.minimum??15,w.items?.[id]?.target||data.target)*100;
  const value=priceForMargin(base,fees,margin);
  if(!value)return null;
  return w.round==="exact"?value:w.round==="00"?Math.ceil(value/100)*100:Math.ceil((value+1)/100)*100-1;
 }
 function fill(replace:boolean){
  const next={...prices};
  for(const r of rows){
   if(!replace&&next[r.p.id])continue;
   const value=suggestedSellingPrice(r.p.id,r.cost);
   if(value)next[r.p.id]=value;
  }
  type({});set({...data,prices:next})
 }
 const preview=()=>{try{return ready?previewOf(draft,active):undefined}catch{return undefined}};
 const rawStore=step===3?preview():undefined;
 const store=rawStore?{...rawStore,profile,returns:draft.returns,products:rawStore.products?.map((p,i)=>({...p,gallery:active[i]?.gallery,options:active[i]?.options?.filter(opt=>!w.items?.[active[i].id]?.excluded?.includes(opt)),compareAt:w.items?.[active[i]?.id]?.compareAt}))}:undefined;
 const changed=ids.filter(id=>w.quoted?.[id]!=null&&shipping.get(id)?.cents!==w.quoted[id]);
 const priced={...data,prices:displayed,workspace:{...w,quoted:Object.fromEntries(ids.map(id=>[id,shipping.get(id)?.cents??0]))}};
 const reorder=(id:string,to:number)=>{const order=ids.filter(x=>x!==id);order.splice(to,0,id);set({...data,ids:order})};
 const theme=(preset:string)=>set({...data,preset,workspace:{...w,design:defaults(themes.find(t=>t.id===preset)!)}});
 async function buildWebsite(){
  thinking(true);tell("");
  try{
   const categories=[...new Set(active.map(p=>p.category).filter(Boolean))].slice(0,8);
   const prompt=[data.brief,profile.category,profile.audience,"Design a storefront for "+(categories.join(", ")||data.name)].filter(Boolean).join(" · ").slice(0,240);
   const result=await suggestDesign(data.name,data.country,prompt);
   if(!result.ok){tell(result.message);return}
   const studio=w.studio??freshContent();
   const pages=studio.pages?.length?undefined:await suggestPages("Simple");
   if(!live.current)return;
   const generated=pages&&"pages" in pages?pages.pages.map(p=>({...p,enabled:p.slug==="about"&&!!p.body.trim()})):studio.pages;
   const groups=studio.groups.length?studio.groups:categories.map(title=>({title:title.slice(0,48),ids:active.filter(p=>p.category===title).map(p=>p.id)}));
   set({...data,headline:result.headline,preset:result.design.preset,workspace:{...w,design:result.design,studio:{...studio,groups,pages:generated,seoTitle:studio.seoTitle||data.name,summary:studio.summary||result.headline}}});
   view(0);showPage(undefined);
   tell("Review the design, collections and SEO before saving. "+(pages&&"error" in pages?"Page suggestions unavailable. Add pages in Studio.":"Check pages in Studio before publishing."));
  }catch{tell("Could not complete generation. Your draft is unchanged.")}finally{thinking(false)}
 }
 async function style(){
  thinking(true);tell("");
  try{const suggestion=await suggestDesign(data.name,data.country,[data.brief,profile.audience,active.map(p=>p.category).join(", ")].filter(Boolean).join(" · ").slice(0,240));
   if(!live.current)return;
   if(!suggestion.ok){tell(suggestion.message);return}
   set(previous=>({...previous,headline:suggestion.headline,preset:suggestion.design.preset,workspace:{...previous.workspace,design:suggestion.design}}));
   tell("AI suggestion applied to this preview. Save to keep it.");
  }catch{tell("AI unavailable. Choose a theme manually.")}finally{thinking(false)}
 }
 const visible=cat.products.filter(p=>(!category||p.category===category)&&(!selectedOnly||ids.includes(p.id))&&(p.title+" "+p.category).toLowerCase().includes(query.trim().toLowerCase()));
 return <>
 {phase!=="ready"&&<p role="status">{phase==="loading"?"Checking delivery…":phase==="verification"?"Verify your business to check delivery.":phase==="limited"?"Rate limit reached. Save, then retry later.":"Delivery unavailable. Check your products and destination."}</p>}
 {step===2&&<>
 <div className={css.bar}><h2>My Products · {ids.length} selected</h2><a href="/dropship/pushed?tab=import" target="_blank" rel="noreferrer">Manage products ↗</a></div>
 <p>Choose up to 20 products. Add a product at the displayed USD price or edit it here. Save & preview uses the displayed suggestions for any missing prices.</p>
 <p>Profit includes delivery, fees and cost allowances. Target {data.target}% · Fee {w.fee??3}% · Minimum margin {w.minimum??15}%. Duties and taxes may apply.</p>
 <Rules data={data} change={customize}/>
 {ids.length>0&&<div className={css.row}><button onClick={()=>fill(false)} disabled={!complete||!usesSuggestions||hasInvalid}>Apply suggested prices</button>
 <button disabled={!complete||hasInvalid} onClick={()=>{if(window.confirm("Replace every selling price in this draft with your target margin suggestions?"))fill(true)}}>Reprice all to target</button></div>}
 <div className={css.filters}><label>Category<select value={category} onChange={e=>chooseCategory(e.target.value)}><option value="">All categories</option>{[...new Set(cat.products.map(p=>p.category).filter(Boolean))].sort().map(c=><option key={c}>{c}</option>)}</select></label>
 <input type="search" aria-label="Search My Products" placeholder="Search by name or category" value={query} onChange={e=>search(e.target.value)}/></div>
 <div className={css.row}><button disabled={ids.length>=20||!visible.some(p=>!ids.includes(p.id)&&shipping.has(p.id))} onClick={()=>add([...new Set([...ids,...visible.filter(p=>shipping.has(p.id)).map(p=>p.id)])].slice(0,20))}>Add matching</button>
 <button aria-pressed={!selectedOnly} onClick={()=>filterSelected(false)}>All ({cat.products.length})</button><button aria-pressed={selectedOnly} onClick={()=>{chooseCategory("");search("");filterSelected(true)}}>Selected ({picked.length})</button>{query&&<button onClick={()=>search("")}>Clear search</button>}</div>
 {ids.length>=20&&<p role="status">20 product limit reached. Remove a selection to add another.</p>}
 {phase==="ready"&&rows.some(r=>r.cost==null)&&<p role="alert">Some selections have no delivery quote. Remove them or retry later.</p>}
 {missing.map((id,i)=><p role="alert" key={id}>Unavailable selection {i+1} <button onClick={()=>remove(id)}>Remove unavailable item</button></p>)}
 {!visible.length&&<p>{selectedOnly&&!picked.length?"Choose All to add products.":query?"No matches. Try another search.":"No eligible products. Add products to My Products to continue."}</p>}
 <div className={css.grid+" cc-products"}>{visible.map(p=>{
 const on=ids.includes(p.id),delivery=shipping.get(p.id);
 const {cost,price}=priceProduct(p,draft,shipping);
 const raw=typed[p.id];
 const suggested=suggestedSellingPrice(p.id,cost);
 const selling=raw!=null?cents(raw):price??suggested;
 const estimated=raw==null&&price==null&&selling!=null;
 const invalid=raw!=null&&!selling;
 const locked=!on&&(ids.length>=20||cost==null);
 const quote=selling&&cost!=null?economics(p,{[p.id]:selling}):null;
 const profit=quote?.profit,margin=quote?.marginBp;
 const pending=phase==="loading";
 const status=on?"✓ Selected":cost==null?pending?"Checking…":"Unavailable":ids.length>=20?"Limit reached":"＋ Add to store";
 const title=w.items?.[p.id]?.title?.trim()||p.title;
 const cover=w.items?.[p.id]?.cover;
 const image=cover&&p.gallery?.includes(cover)?cover:p.image;
 return <article key={p.id} aria-label={title} className={css.product} data-selected={on}>
  <div className={css.photo}>
   {image&&<img key={image} loading="lazy" src={image} alt="" onError={e=>{e.currentTarget.hidden=true}}/>}
   <span>Image unavailable</span>
  </div>
  <div className={css.productHeading}>
   {p.category&&<span className="cc-category">{p.category}</span>}
   <h3>{title}</h3>
  </div>
  <div className={css.productPrices}>
   <div><span>Delivered cost</span><strong>{cost==null?pending?"Checking…":"No quote":usd(cost)}</strong></div>
   <div>
    <label><span>Selling price</span>
     <span className={css.money}><span aria-hidden="true">$</span><input
      aria-label={"Selling price (USD) for "+title} inputMode="decimal" autoComplete="off"
      disabled={locked} aria-invalid={invalid} placeholder="—"
      value={raw??(selling!=null?(selling/100).toFixed(2):"")}
      onFocus={e=>e.currentTarget.select()} onChange={e=>editPrice(p.id,e.target.value)}
      onBlur={()=>{if(raw!=null&&selling)type(prev=>({...prev,[p.id]:(selling/100).toFixed(2)}))}}/></span>
    </label>
   </div>
  </div>
  <div className={css.returns} data-low={quote!=null&&quote.state!=="ok"} aria-live="polite">
   <div>Profit<strong>{profit==null?"—":(profit<0?"−":"")+usd(Math.abs(profit))}</strong></div>
   <div>Margin<strong>{margin==null?"—":(margin/100).toFixed(2)+"%"}</strong></div>
  </div>
  <div className={css.priceNote}>
   {invalid?<span role="alert">Enter a positive price with up to two decimals.</span>:
    quote&&quote.state!=="ok"?<span className={css.low}>Below minimum margin</span>:
    estimated?"Suggested price":price!=null?"Draft price":selling!=null?"Add to keep this price":cost!=null?"Set a price":"Waiting for delivery cost"}
   {raw!=null?<button type="button" onClick={()=>restorePrice(p.id)}>Reset</button>:
    estimated&&on&&<button type="button" onClick={()=>editPrice(p.id,(selling!/100).toFixed(2))}>Use price</button>}
  </div>
  {on&&<details><summary>Costs & price settings</summary>
 <p>Goods {usd(p.goodsCents)} + handling {usd(p.handlingCents)} + delivery {delivery?usd(delivery.cents):"unavailable"}</p>
  <label>Target margin (%)<input type="number" min={15} max={70} placeholder={String(data.target)} value={w.items?.[p.id]?.target||""} onChange={e=>item(p.id,{target:Number(e.target.value)})}/></label>
 <label>Original price (USD, optional)<input type="number" min="0" step="0.01" defaultValue={(w.items?.[p.id]?.compareAt??0)/100||""} onChange={e=>item(p.id,{compareAt:Math.round(Number(e.target.value)*100)})}/></label>
 <small>Use a genuine previous price. Set the current selling price above. Reprice all applies margin targets.</small></details>}
 <div className={css.productMeta}>
   <span>{p.units!=null?p.units+" in stock":"Stock checked"}</span>
   {delivery?.daysMin!=null&&<span>{delivery.daysMin}–{delivery.daysMax??delivery.daysMin} days</span>}
  </div>
  <button type="button" className={css.pick} aria-label={status+" · "+title} aria-pressed={on}
   disabled={locked||(!on&&invalid)} onClick={()=>on?remove(p.id):add([...ids,p.id])}>{status}</button>
 </article>})}</div>
 {hasInvalid&&<p role="alert">Correct or reset the price for {picked.filter(p=>invalidCards.includes(p.id)).map(p=>p.title).join(", ")} before continuing.
 <button onClick={()=>{chooseCategory("");search("");filterSelected(true)}}>Show selected</button></p>}
 {picked.length>0&&<details className={css.rules}><summary>Product names, photos, order & visibility ({picked.length})</summary>
 <p>Changes apply only to this website. Edit descriptions, collections and SEO in Preview.</p>
 {picked.map(p=>{const id=p.id,k=ids.indexOf(id),opt=w.items?.[id]??{};return <section key={id}>
 <h3>{k+1}. {p.title}</h3><label>Storefront title<input maxLength={160} value={opt.title??""} placeholder={cat.products.find(x=>x.id===id)?.title} onChange={e=>item(id,{title:e.target.value})}/></label>
 {(p.gallery?.length??0)>1&&<div className={css.row}><strong>Cover photo</strong>{p.gallery?.map((url,i)=><button key={url} aria-pressed={url===p.image} onClick={()=>item(id,{cover:url})}><img width={52} height={52} alt={"Photo "+(i+1)} src={url}/></button>)}</div>}
 {!!p.options?.length&&<div><strong>Show colour and size labels</strong><p>Same-price catalogue options only. Hiding a label does not modify inventory.</p><div className={css.row}>{p.options.map(option=>{
  const excluded=opt.excluded??[];
  return <button key={option} aria-pressed={!excluded.includes(option)} onClick={()=>item(id,{excluded:excluded.includes(option)?excluded.filter(x=>x!==option):[...excluded,option]})}>{option}</button>
 })}</div></div>}
 <div className={css.row}><button disabled={!k} onClick={()=>reorder(id,k-1)}>Move up</button><button disabled={k===ids.length-1} onClick={()=>reorder(id,k+1)}>Move down</button>
 <button onClick={()=>item(id,{hidden:!opt.hidden})}>{opt.hidden?"Show on website":"Hide from website"}</button></div></section>})}</details>}
 {cat.held.length>0&&<details><summary>Needs attention ({cat.held.length})</summary>{cat.held.map((l,i)=><p key={i}>{l}</p>)}</details>}
 {priceIssue&&<p role="alert">{priceIssue}</p>}
 {ids.length>0&&<>
 {shown.length===0&&<p role="alert">Show at least one product to preview.</p>}
 {changed.length>0&&phase==="ready"&&<p role="alert">Delivery changed. Check the updated costs before saving.</p>}
 {phase==="ready"&&!hasInvalid&&<p role="status">{rows.filter(r=>r.state==="ok").length} of {countLabel(ids.length,"price")} ready. {ready?"Save to preview your store.":"Check selected products for missing quotes or low margins."}</p>}
 </>}
 <div className={css.dock}><button disabled={hasInvalid} onClick={()=>jump(1)}>Back to design</button>
 <button className={css.primary} disabled={!ready||hasInvalid} onClick={()=>{type({});view(0);showPage(undefined);void save(3,changed.length||data!==project.data||usesSuggestions?priced:undefined)}}>Save & preview →</button></div></>}
 {step===3&&phase==="loading"&&<p role="status">Preparing Studio…</p>}
 {step===3&&phase!=="loading"&&<>
 <div className={css.engine}><Studio project draft={draft} products={active} canEdit={!ai&&!issues(data)} previewReady={ready} apply={async patch=>{
  const design=patch.design??draft.design;
  const next={...data,name:patch.name??data.name,headline:patch.headline??data.headline,preset:design?.preset??data.preset,workspace:{...w,studio:patch.studio,design}};
  const ok=await saveStudio(next);if(ok){showPage(undefined);view(0)}return ok
 }}/></div>
 <div className={css.inspector}><details className={css.rules}><summary>AI Store Builder · Business details & style</summary><p>{label(data.country)} · {shown.length} visible · USD including delivery. Checkout is off.</p><div className={css.assist}><h3>Build from your products</h3><p>AI uses your brief, audience and product categories. This replaces the theme and headline and fills missing collections, pages and SEO. Review before saving.</p>
 <button disabled={ai||!ready} onClick={buildWebsite}>{ai?"Designing…":"Generate website with AI"}</button>
 {message&&<p role="status">{message}</p>}</div>
 <Profile data={data} change={customize}/>
 <details><summary>Quick style & headline</summary>
 <label>Style brief<textarea value={data.brief} maxLength={240} disabled={ai} onChange={e=>set({...data,brief:e.target.value})}/></label>
 <button disabled={ai||data.brief.trim().length<3} onClick={style}>{ai?"Designing…":"Suggest theme and headline with AI"}</button>
 <p role="status">{message||"Enter a style brief or choose a theme below."}</p>
 <label>Theme<select disabled={ai} value={data.preset} onChange={e=>theme(e.target.value)}>{themes.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
 <label>Headline<input disabled={ai} maxLength={80} value={data.headline} placeholder={data.name} onChange={e=>set({...data,headline:e.target.value})}/></label></details></details>
 <details className={css.rules}><summary>Launch checklist & changes</summary><Review data={data} site={site} titles={Object.fromEntries(active.map(p=>[p.id,p.title]))}/></details></div>
 {changed.length>0&&<p role="alert">Delivery changed. Go back to Products to review and save the new costs.</p>}
 {issues(data)&&<p role="alert">{issues(data)}</p>}

 <div className={css.bar}><button disabled={ai} onClick={()=>jump(2)}>Back to products</button> {store&&<div className={css.sizes}><strong>Private preview</strong><button aria-pressed={!compact} onClick={()=>setCompact(false)}>Full width</button><button aria-pressed={compact} onClick={()=>setCompact(true)}>Phone width</button></div>}<button disabled={ai} onClick={()=>save(-1)}>Save draft & exit</button>{!visibilityKnown?<p role="alert">Publishing unavailable. Save your draft and reload.</p>:publish?<button disabled={ai||!store||!ready||!!changed.length} className={css.primary} onClick={()=>{publish();requestAnimationFrame(()=>document.querySelector('[aria-label="Publication review"]')?.scrollIntoView({block:"center"}))}}>{published?"Review changes":"Review & publish"}</button>:<button className={css.primary} disabled={ai} onClick={()=>save(4)}>Save for review</button>}</div>

 {store?<div className={css.preview+" "+css.engine} data-compact={compact}>
 <Shopping key={JSON.stringify([project.id,store.country,active.map(p=>p.id)])} store={store} root="" handle="" onBrowse={n=>{showPage(undefined);view(n)}}>
 <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3 text-sm text-slate-700">
 {detail>0&&<button type="button" className="min-h-11 font-semibold underline" onClick={()=>view(0)}>Back to collection</button>}
 <span>Try the cart and checkout here. No orders or payments.</span>
 </div>
 <StoreCanvas shoppingPreview store={store} detail={detail} page={page} onPage={slug=>{view(0);showPage(slug)}} onView={n=>{showPage(undefined);view(n)}}/>
 </Shopping></div>:<p role="alert">Check your prices, photos and store name before previewing.</p>}</>}
 </>
}
function WebsiteAddress({p,saved,update}:{p:Project;saved?:Addresses[string];update:(value:Addresses)=>void}){
 const [name,setName]=useState(saved?.name??p.data.name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,""));
 const [domain,setDomain]=useState(saved?.domain??"");
 const [msg,say]=useState(""),[busy,setBusy]=useState(false);
 const [result,show]=useState<Awaited<ReturnType<typeof checkAddress>>>();
 const [ready,availability]=useState<boolean>();
 const changed=domain.trim().toLowerCase()!==(saved?.domain??"")||name.trim().toLowerCase()!==saved?.name;
 async function submit(check:boolean){
  if(busy)return;
  if(!check&&saved?.domain&&domain.trim().toLowerCase()!==saved.domain&&!window.confirm("Disconnect "+saved.domain+" from this website? Your DNS records will stay in place."))return;
  setBusy(true);say("");show(undefined);
  try{
   if(check&&saved?.domain){
    const r=await checkAddress(p.id,saved.domain);
    show(r);if(r.state==="ready")availability(true);
   }else{
    const r=await saveAddress(p.id,name,domain,(saved?.name??"")+"/"+(saved?.domain??""));
    if("error" in r){say(r.error);return}
    update(r.addresses);setName(r.addresses[p.id].name??"");setDomain(r.addresses[p.id].domain??"");
    say(r.addresses[p.id].domain?"Address saved. Verify ownership below.":"Website address saved.");
   }
  }catch{say("Could not confirm this address. Reload and try again.")}finally{setBusy(false)}
 }
 async function copy(value:string){
  try{await navigator.clipboard.writeText(value);say("Copied.")}catch{say("Select the record value to copy it.")}
 }
 function record(type:string,host:string,value:string){
  return <div className={css.dns} key={type+host+value}>
   <strong>{type} record</strong><small>Full record name</small><code>{host}</code>
   <button onClick={()=>copy(host)}>Copy name</button>
   <small>Value</small><code>{value}</code><button onClick={()=>copy(value)}>Copy value</button>
  </div>;
 }
 return <div className={css.address}>

 <details onToggle={e=>{if(e.currentTarget.open)void checkHosting(p.id).then(availability,()=>availability(false))}}>
 <summary>Website URL & custom domain</summary>{saved?.domain&&<small>{saved.domain}</small>}
 <fieldset disabled={busy}>
 {saved?.name&&<a href={"/shop/"+saved.name} target="_blank" rel="noopener noreferrer">/shop/{saved.name}</a>}
 <label>URL name<input maxLength={60} value={name} onChange={e=>setName(e.target.value)} /></label>
 <small>app.octopusb2b.com/shop/{name}</small>
 <h3>Use your own domain</h3>
 <p>Optional. Keep your existing shop link or connect a domain you own. No domain purchase is needed to use your shop link.</p>
 <label>Custom domain (optional)<input maxLength={240} autoCapitalize="none" spellCheck={false} value={domain} placeholder="shop.yourbrand.com" onChange={e=>{setDomain(e.target.value);show(undefined);say("")}} /></label>
 <small>Use a hostname without https:// or a path. Clear it and save to disconnect.</small>
 <button disabled={!changed} onClick={()=>submit(false)}>{busy?"Working…":"Save address"}</button>
 {ready===false&&<p role="status">Automatic hosting is temporarily unavailable. You can save your address and set up DNS now.</p>}
 {ready===true&&<p>Automatic hosting available</p>}
 {saved?.domain&&!changed&&<div>
 <h3>1. Prove ownership</h3>
 <p>Add this TXT record at your DNS provider. If it adds your domain automatically, enter only the part before your domain. Keep this record in place.</p>
 {record("TXT","_octopus."+saved.domain,"octopus-site="+saved.challenge)}
 <h3>2. Connect {saved.domain}</h3>
 <p>Verification connects this domain to {p.data.name} and checks its DNS. It does not change your DNS records or enable checkout.</p>
 <button className={css.primary} onClick={()=>submit(true)}>{busy?"Checking…":result?"Check again":"Verify & connect"}</button>
 {result&&<div role="status"><p>{result.message}</p>
 {result.state==="ready"?<a href={"https://"+saved.domain} target="_blank" rel="noreferrer">Open website ↗</a>:<>
 {result.records.length>0&&<p>Use the records below only for this website. Check existing records first to avoid interrupting another site.</p>}
 {result.records.map(item=>record(item.type,item.name,item.value))}</>}
 </div>}
 </div>}
 </fieldset>
 <p role="status">{msg}</p></details></div>
}

function DeleteStore({project,known,published,remove,unpublish,allowArchive=false}:{allowArchive?:boolean;
 project:Project;known:boolean;published:boolean;remove:()=>void;unpublish:()=>void
}){
 const dialog=useRef<HTMLDialogElement>(null);
 const {id,data}=project;
 const [archive,setArchive]=useState(false);
 const titleId="delete-"+id;
 const name=data.name+" · #"+id.slice(0,8);
 return <>
  {allowArchive&&!published&&<button onClick={()=>{setArchive(true);dialog.current?.showModal()}}>Archive</button>}
  <button className={css.danger} disabled={!known} aria-label={"Delete "+name} aria-haspopup="dialog"
   onClick={()=>{setArchive(false);dialog.current?.showModal()}}>Delete</button>
  <dialog ref={dialog} className={css.confirm} aria-labelledby={titleId} aria-describedby={titleId+"-detail"}>
   <h2 id={titleId}>{published?"Unpublish before deleting?":archive?"Archive this store?":"Delete this draft?"}</h2>
   <p><strong>{name}</strong><br/>{label(data.country)} · {countLabel(data.ids.length,"product")} in draft</p>
   <p id={titleId+"-detail"}>{published?
    "Unpublishing takes the website offline and keeps its draft and URL. Choose Delete again afterwards to move the draft to Archived.":
    "This moves the draft to Archived. You can restore it with its prices and settings. My Products stays unchanged."}</p>
   <div className={css.row}>
    <button onClick={()=>dialog.current?.close()}>Cancel</button>
    <button className={css.destructive} disabled={!known} onClick={()=>{
     dialog.current?.close();
     if(published)unpublish();else remove();
    }}>{published?"Unpublish website":archive?"Archive store":"Delete draft"}</button>
   </div>
  </dialog>
 </>
}

function EraseStore({project,disabled,erase,original=false}:{original?:boolean;project:Project;disabled:boolean;erase:(code:string)=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [code,setCode]=useState("");
 const {id,data}=project;
 const reference=id.slice(0,8);
 const title="erase-"+id;
 const confirmed=!disabled&&code.trim().toLowerCase()===reference;
 return <>
  <button className={css.danger} disabled={disabled} aria-haspopup="dialog"
   aria-label={"Delete permanently "+data.name+" #"+reference}
   onClick={()=>{setCode("");dialog.current?.showModal()}}>Delete permanently</button>
  <dialog ref={dialog} className={css.confirm} aria-labelledby={title} aria-describedby={title+"-warning"}>
   <h2 id={title}>Permanently delete this store?</h2>
   <p><strong>{data.name} · #{reference}</strong><br/>{label(data.country)} · {countLabel(data.ids.length,"product")}</p>
   <p id={title+"-warning"}>This cannot be undone. The draft, prices, saved versions, traffic history and website links will be deleted. {original?"Linked test payment settings will also be removed.":"Store addresses may become available to others."} My Products and your DNS records are unchanged.</p>
   <label>Type <strong>{reference}</strong> to confirm
    <input value={code} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={e=>setCode(e.target.value)}/>
   </label>
   <div className={css.row}>
    <button onClick={()=>dialog.current?.close()}>Cancel</button>
    <button className={css.destructive} disabled={!confirmed} onClick={()=>{
     if(!confirmed)return;
     dialog.current?.close();
     erase(code.trim().toLowerCase());
    }}>Delete permanently</button>
   </div>
  </dialog>
 </>
}
