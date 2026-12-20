import {Analytics,Performance} from "./analytics";
import {Documents,Schedule} from "./documents";
import {Claims} from "./claims";
import {Shipping} from "./shipping";
import {Production} from "./production";
import {Quotes} from "./quotes";
import {ReviewPanel} from "./reviews";
import Link from "next/link";
import Image from "next/image";
import { Shell, preloadShell } from "@/components/shell/Shell";
import {PageHead,formatDate} from "@/components/detail";
import {ButtonLink,LoadFailed} from "@/components/catalogue/parts";
import {gateState} from "@/components/states";
import {getViewer} from "@/lib/viewer";
import type {Database} from "@/lib/database.types";
import {methods,packs,routes,countryName,type Product} from "./options";
import {DraftLink} from "./new/client";
export const dynamic="force-dynamic";
type Job=Omit<Database["public"]["Tables"]["brand_projects"]["Row"],"division_id"|"created_by"|"admin_emailed_at"|"closed_from"|"stores">;
const stages:Record<string,string>={submitted:"Submitted",proof:"Digital proof",sample:"Sample",quoted:"Quoted",production:"Production",stocked:"In stock",closed:"Closed"};
const guide:Record<string,string>={
submitted:"Your account manager will review the brief and confirm quantities, pricing and timing.",
proof:"Review the artwork with your project team. Check colours, placement and spelling.",
sample:"Inspect the physical sample before confirming the production run with your team.",
quoted:"Open Quotes to review the terms, request changes or accept the latest offer.",
production:"Open Production to see completed units, quality checks and dispatch readiness.",
stocked:"Check warehouse availability and the latest inspection in Production.",
closed:"This project is closed. Use Repeat order to review a new draft."};
const panel="rounded-lg border border-blue-100 bg-white p-3 sm:p-5 [overflow-wrap:anywhere]";
const action="inline-flex min-h-11 items-center justify-center rounded-md border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50";
export default async function BrandPage({searchParams}:{searchParams:Promise<{project?:string;stage?:string;q?:string;tab?:string;view?:string;period?:string}>}){
  preloadShell();
 const sp=await searchParams;
 const {user,orgIds,supabase}=await getViewer();
 const gate=gateState(user,orgIds,"your brand projects","Brand projects");
 const head=<PageHead title="Brand projects" actions={<ButtonLink href="/brand/new" primary>+ New brand project</ButtonLink>}/>;
 if(gate||!user)return <Shell>{head}{gate}</Shell>;
 const {data,error}=await supabase.from("brand_projects").select("id,org_id,ref,status,brand_name,product_id,product_link,quantity,method,packaging,markets,needed_by,created_at,status_changed_at,colours,brand_carriers,note,artwork_route,logo_paths,stock_destination,bulk_country").in("org_id",orgIds).order("created_at",{ascending:false}).returns<Job[]>();
 if(error)return <Shell>{head}<LoadFailed what="Your brand projects"/></Shell>;
 const jobs=data??[];
 const ids=[...new Set(jobs.flatMap(j=>j.product_id?[j.product_id]:[]))];
 const products=ids.length?(await supabase.from("products").select("id,title,image_url").in("id",ids).returns<Product[]>()).data??[]:[];
 const lookup=new Map(products.map(p=>[p.id,p]));
 const title=(j:Job)=>lookup.get(j.product_id??"")?.title||j.product_link||"Product details pending";
 const project=(j:Job)=>"/brand?project="+encodeURIComponent(j.ref);
 const selected=jobs.find(j=>j.ref===sp.project);
 if(sp.project&&!selected)return <Shell>{head}<p className={panel}>Project unavailable. <Link className="text-primary" href="/brand">All projects</Link></p></Shell>;
 const stage=Object.keys(stages).includes(sp.stage??"")?sp.stage:"";
 const term=String(sp.q??"").trim().toLowerCase();
 const filtered=jobs.filter(j=>(!stage||stage===j.status)&&[title(j),j.ref,j.brand_name].join(" ").toLowerCase().includes(term));
 const status=(j:Job)=><span className={"inline-flex rounded-full px-3 py-1 text-xs font-semibold "+(["proof","sample","quoted"].includes(j.status)?"bg-amber-50 text-amber-900":j.status==="stocked"?"bg-green-50 text-green-900":j.status==="closed"?"bg-slate-100 text-slate-700":"bg-blue-100 text-blue-900")}>{stages[j.status]??j.status}</span>;
 function summary(j:Job){
  const image=lookup.get(j.product_id??"")?.image_url;
  return <article className={panel} key={j.id}>
    <div className="flex flex-wrap items-center justify-between gap-3">
     <div className="flex min-w-0 flex-1 items-center gap-4">
      {image && /^https?:|^\//.test(image)&&<Image alt="" width={88} height={88} src={image} className="h-16 w-16 shrink-0 rounded-md border border-slate-100 object-contain sm:h-24 sm:w-24"/>}
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-3"><Link href={project(j)} className="font-mono text-sm font-bold text-blue-700">{j.ref}</Link>{status(j)}</div>
       <h2 className="mt-1 text-xl font-bold text-heading"><Link href={project(j)}>{j.brand_name||"Brand project"}</Link></h2>
       <p className="mt-1 break-words text-sm text-slate-600">{title(j)}</p>
      </div>
     </div>
     {!selected&&<Link href={project(j)} className={action}>View project →</Link>}
    </div>
    <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-sm lg:grid-cols-4">
      {[["Run quantity",j.quantity?.toLocaleString("en-US")||"To confirm"],["Branding method",j.method?methods[j.method]??j.method:"To confirm"],["Markets",j.markets.map(countryName).join(", ")||"To confirm"],["Requested by",formatDate(j.needed_by)||"No date set"]].map(([k,v])=><div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="mt-1 font-semibold">{v}</dd></div>)}
    </dl>
    <div className="mt-4 rounded-md border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-950"><b>Next step · </b>{guide[j.status]}</div>
  </article>;
 }
 if(selected){
  const sections=["overview","artwork","documents","reviews","quotes","production","shipping","claims","performance","messages","timeline"];
  const j=selected,link=project(j),tab=sp.tab&&sections.includes(sp.tab)?sp.tab:"overview";
  const files=tab==="artwork"?await Promise.all(j.logo_paths.filter(x=>x.startsWith(j.org_id+"/")).map(async path=>({name:path.split("/").pop(),url:(await supabase.storage.from("brand-logos").createSignedUrl(path,300,{download:true})).data?.signedUrl}))):[];
  const tickets=tab==="messages"?await supabase.from("tickets").select("id,subject,status").eq("org_id",j.org_id).eq("subject","Brand project "+j.ref).order("updated_at",{ascending:false}).returns<{id:string;subject:string;status:string}[]>():null;
  return <Shell><div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><Link className={action} href="/brand">← All brand projects</Link><div className="flex flex-wrap gap-2"><Link className={action} href={"/support/new?brand="+encodeURIComponent(j.ref)}>Contact project team</Link><Link className="rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white" href={"/brand/new?repeat="+encodeURIComponent(j.ref)}>Repeat order</Link></div></div>
    <h1 className="text-xl font-bold text-heading">Project {j.ref}</h1>
    <div className="md:hidden">
     <div className="flex flex-wrap items-center justify-between gap-2"><strong className="min-w-0 break-words text-blue-950">{j.brand_name||"Brand project"}</strong>{status(j)}</div>
     <details className="mt-2 rounded-md border border-blue-100 bg-white px-3">
      <summary className="cursor-pointer py-3 text-sm font-semibold text-blue-900">Product and project details</summary>
      {summary(j)}
     </details>
     {tab==="overview"&&<p className="mt-2 rounded-md bg-blue-50 p-3 text-sm text-blue-950">{guide[j.status]}</p>}
    </div>
    <div className="hidden md:block">{summary(j)}</div>
    {j.status==="production"&&tab!=="documents"&&<Schedule project={j.id}/>}
    <details key={"menu-"+tab} className="rounded-md border border-blue-800 bg-white md:hidden">
     <summary className="cursor-pointer rounded bg-blue-900 px-3 py-3 font-semibold text-white">Project section · <span className="capitalize">{tab}</span></summary>
     <nav aria-label="Mobile project sections" className="grid grid-cols-2 gap-2 p-2">{sections.map(t=><Link key={t} href={link+"&tab="+t} aria-current={tab===t?"page":undefined} className={action+" capitalize aria-[current=page]:bg-blue-100"}>{t}</Link>)}</nav>
    </details>
    <nav aria-label="Project sections" className="hidden flex-wrap gap-2 md:flex">{sections.map(t=><Link key={t} href={link+"&tab="+t} aria-current={tab===t?"page":undefined} className={tab===t?"inline-flex min-h-11 items-center rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white capitalize":action+" capitalize"}>{t}</Link>)}</nav>
    <section key={"body-"+tab} className={panel}>
     {tab==="reviews"&&<><h2 className="mb-3 font-bold">Proof and sample reviews</h2><ReviewPanel project={j.id}/></>}
     {tab==="quotes"&&<><h2 className="mb-3 font-bold">Quotations and production</h2><Quotes project={j.id}/></>}
     {tab==="production"&&<><h2 className="mb-3 font-bold">Production tracking</h2><Production project={j.id}/></>}
     {tab==="performance"&&<Performance id={j.id}/>}
     {tab==="claims"&&<><h2 className="mb-3 font-bold">Returns, replacements and claims</h2><Claims project={j.id}/></>}
     {tab==="shipping"&&<><h2 className="mb-3 font-bold">Shipping and delivery</h2><Shipping project={j.id}/><Link className={action+" mt-4"} href={link+"&tab=claims"}>Report a shipment issue →</Link></>}
     {tab==="overview"&&<>{["production","stocked"].includes(j.status)&&<Link className={action+" mb-4 mr-2"} href={link+"&tab=shipping"}>Shipping and delivery →</Link>}{["production","stocked"].includes(j.status)&&<Link className={action+" mb-4"} href={link+"&tab=production"}>Track production →</Link>}{j.status==="quoted"&&<Link href={link+"&tab=quotes"} className={action+" mb-4"}>Review quotation →</Link>}{["proof","sample"].includes(j.status)&&<Link className={action+" mb-4"} href={link+"&tab=reviews"}>View proof and sample reviews →</Link>}<h2 className="font-bold">Production brief</h2><dl className="mt-3 divide-y divide-slate-100 text-sm">{[["Brand placement",j.brand_carriers.join(", ")],["Packaging",packs[j.packaging??""]],["Colours",j.colours],["Delivery",j.bulk_country?countryName(j.bulk_country):j.stock_destination==="warehouse"?"Octopus warehouse":""],["Instructions",j.note]].map(([k,v])=><div key={k} className="grid gap-2 py-3 sm:grid-cols-[180px_1fr]"><dt className="text-slate-500">{k}</dt><dd className="whitespace-pre-wrap break-words">{v||"To confirm with project team"}</dd></div>)}</dl><div className="mt-4 flex flex-wrap gap-2"><Link className={action} href="/quotes">All quotations</Link><Link className={action} href="/documents">All documents</Link>{j.product_id&&<Link className={action} href={"/sourcing/"+j.product_id}>Product details</Link>}</div></>}
     {tab==="documents"&&<><h2 className="mb-3 font-bold">Documents and certificates</h2><Documents project={j.id} link={link}/></>}
     {tab==="artwork"&&<><h2 className="font-bold">{routes[j.artwork_route??""]||"Project artwork"}</h2><p className="my-3 text-sm">Open Reviews to check a proof or respond to a physical sample.</p>{!files.length&&<p>No files attached.</p>}{files.map((file,i)=><div className="my-3 break-all" key={i}>{file.url?<a className="font-semibold text-primary" href={file.url}>Download {file.name}</a>:file.name+" · Request access from your team"}</div>)}<Link href={"/support/new?brand="+j.ref+"&revision=1"} className={action}>Request a revision</Link></>}
     {tab==="messages"&&<><h2 className="font-bold">Project conversations</h2>{tickets?.error?<p>Messages unavailable.</p>:tickets?.data?.length?tickets.data.map(t=><Link className="block py-3 text-primary" key={t.id} href={"/support/"+t.id}>{t.subject} · {t.status} →</Link>):<p className="my-2 text-sm">No conversations for this project yet.</p>}<Link href={"/support/new?brand="+j.ref} className={action}>New message</Link></>}
     {tab==="timeline"&&<History project={j.id} link={link} stage={stages[j.status]??j.status}/>} 
    </section></div></Shell>;
 }
 const analytics=sp.view==="analytics";
 const nav=<nav aria-label="Brand workspace" className="flex flex-wrap gap-2">{["Projects","Analytics"].map((item,i)=>{
  const current=analytics===(i===1);
  return <Link key={item} aria-current={current?"page":undefined} className={current?"rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white":action} href={i?"/brand?view=analytics":"/brand"}>{item}</Link>;
 })}</nav>;
 if(analytics)return <Shell>{head}<div className="min-w-0 space-y-4">{nav}<Analytics period={sp.period} jobs={jobs.map(j=>({id:j.id,ref:j.ref,name:title(j),product:j.product_id??j.product_link??j.id,status:j.status,qty:j.quantity,created:j.created_at}))}/></div></Shell>;
 return <Shell>{head}<div className="space-y-4">{nav}
  <p className="text-sm text-slate-600">Manage custom products, artwork and packaging from your first brief to warehouse stock.</p>
  {orgIds.length===1&&<DraftLink orgId={orgIds[0]} userId={user.id}/>}
  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[["All projects",jobs],["Proof & sample",jobs.filter(j=>["proof","sample"].includes(j.status))],["In production",jobs.filter(j=>j.status==="production")],["In stock",jobs.filter(j=>j.status==="stocked")]].map(([label,items])=><div key={String(label)} className="rounded-lg border border-blue-100 bg-white p-4"><div className="text-sm text-slate-600">{String(label)}</div><div className="mt-1 text-2xl font-bold text-heading">{items.length}</div></div>)}</div>
  <form className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex"><input aria-label="Search projects" name="q" placeholder="Brand, product or ref" key={term} defaultValue={term} className="min-h-11 min-w-0 flex-1 rounded-md border border-blue-200 bg-white px-3 py-2 text-base sm:text-sm"/><button className={action}>Search</button><select aria-label="Project stage" name="stage" key={stage} defaultValue={stage} className="min-h-11 min-w-0 rounded-md border border-blue-200 bg-white px-2 text-base sm:hidden"><option value="">All stages</option>{Object.entries(stages).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>{(term||stage)&&<Link href="/brand" className={action}>Clear</Link>}</form>
  <nav aria-label="Filter projects" className="hidden sm:flex flex-wrap gap-2">{Object.entries({all:"All",...stages}).map(([k,v])=><Link key={k} href={"/brand?stage="+k+"&q="+encodeURIComponent(term)} className={(stage||"all")===k?"rounded-md bg-blue-900 px-4 py-2 text-sm font-semibold text-white":action}>{v}</Link>)}</nav>
  {filtered.length?filtered.map(summary):<section className={panel}><h2 className="font-bold">{jobs.length?"No matching projects":"Create your first branded product"}</h2><p className="my-2 text-sm">{jobs.length?"Clear the filters to see every project.":"Select a product, add your artwork preferences and request a quote. No payment is taken."}</p><Link className={action} href={jobs.length?"/brand":"/brand/new"}>{jobs.length?"Show all":"+ Start project"}</Link></section>}
 </div></Shell>;
}
type Milestone={at:string;title:string;section:string};
async function History({project,link,stage}:{project:string;link:string;stage:string}){
 const {supabase}=await getViewer();
 type Call=(name:string,args:{p_project:string})=>PromiseLike<{data:Milestone[]|null;error:unknown}>;
 const call=supabase.rpc.bind(supabase) as unknown as Call;
 const {data,error}=await call("brand_history",{p_project:project});
 return <>
  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
   <h2 className="font-bold text-blue-950">Project timeline</h2>
   <span className="rounded-md bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-900">Current stage · {stage}</span>
  </div>
  {error||!data?<p role="alert">History unavailable. Refresh the page to try again.</p>:!data.length?<p>No activity recorded yet.</p>:
   <ol className="ml-2 border-l-2 border-blue-200">{data.map((event,i)=>
    <li key={i} className="relative pb-5 pl-5 last:pb-0">
     <span aria-hidden className={"absolute -left-2 top-1 h-3.5 w-3.5 rounded-full border-2 border-blue-800 "+(i?"bg-white":"bg-blue-800")}/>
     <Link className="flex flex-wrap items-start justify-between gap-1 rounded-md text-sm hover:bg-blue-50" href={link+"&tab="+event.section}>
      <span><strong className="block text-blue-950">{event.title}</strong><span className="capitalize text-blue-700">{event.section} →</span></span>
      <time className="text-slate-600" dateTime={event.at}>{new Date(event.at).toUTCString()}</time>
     </Link>
    </li>)}</ol>}
 </>;
}
