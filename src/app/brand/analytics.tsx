import Link from "next/link";
import {revalidatePath} from "next/cache";
import {getViewer} from "@/lib/viewer";
import {ReviewForm} from "./review-form";

type Metric={id:string;units:number|null;completed:number|null;latest:string|null;eta:string|null;late:boolean;inspections:number;holds:number;inspected:number|null;defects:number|null;received:string|null;cases:number;supplier:string|null;quality:number|null;service:number|null;rated:string|null;note:string|null;eligible:boolean};
type Job={id:string;ref:string;name:string;product:string;status:string;qty:number|null;created:string};
type Call=(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
const panel="rounded-lg border border-blue-200 bg-white p-4";
const link="font-semibold text-blue-800 underline underline-offset-2";
const num=(n:number)=>n.toLocaleString("en-US");
const project=(ref:string,tab="performance")=>"/brand?project="+encodeURIComponent(ref)+"&tab="+tab;
const score=(values:(number|null)[])=>{
 const scores=values.filter((v):v is number=>v!=null);
 return scores.length?(scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(1)+" / 5 ("+scores.length+")":"Unrated";
};
async function metrics(id:string|null){
 const {supabase}=await getViewer();
 const call=supabase.rpc.bind(supabase) as unknown as Call;
 const {data,error}=await call("brand_performance",{p_project:id});
 return error?null:data as Metric[];
}
function Cards({cards}:{cards:[string,string][]}){
 return <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map(([title,value])=><div className={panel} key={title}>
  <dt className="text-sm text-slate-600">{title}</dt><dd className="mt-1 text-xl font-bold text-blue-950">{value}</dd>
 </div>)}</dl>;
}
export async function Analytics({jobs,period}:{jobs:Job[];period?:string}){
 const rows=await metrics(null);
 if(!rows)return <p role="alert">Analytics unavailable. Refresh to retry.</p>;
 const days=period==="30"?30:period==="90"?90:0;
 const cutoff=Date.now()-days*86400000;
 const byId=new Map(rows.map(r=>[r.id,r]));
 const list=jobs.filter(j=>!days||Date.parse(j.created)>=cutoff).flatMap(j=>{
  const m=byId.get(j.id);return m?[{...j,...m}]:[];
 });
 const groups=(key:"supplier"|"product")=>{
  const map=new Map<string,typeof list>();
  for(const item of list){
   const id=item[key];if(!id)continue;
   const group=map.get(id)??[];group.push(item);map.set(id,group);
  }
  return Array.from(map.values()).sort((a,b)=>b.length-a.length);
 };
 const known=list.filter(x=>x.qty!=null);
 const runs=list.filter(x=>x.units!=null);
 const actions=list.filter(x=>x.late||x.eligible||x.cases||x.latest==="hold");
 const suppliers=groups("supplier");
 return <div className="grid min-w-0 gap-4 text-sm">
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-blue-950">Project analytics</h2>
   <nav aria-label="Project creation period" className="flex flex-wrap gap-2">{[0,30,90].map(n=><Link key={n} href={"/brand?view=analytics&period="+n} aria-current={n===days?"page":undefined} className={"rounded-md border px-3 py-2 font-semibold "+(n===days?"border-blue-900 bg-blue-900 text-white":"border-blue-200 bg-white text-blue-800")}>{n?"Last "+n+" days":"All time"}</Link>)}</nav>
  </div>
  <p>Current results for projects created in the selected period across your companies.</p>
  {!list.length?<p className={panel}>No projects created in this period.</p>:<>
   <Cards cards={[["Projects",num(list.length)],["Requested units",known.length?num(known.reduce((a,x)=>a+(x.qty??0),0)):"Unconfirmed"],["Runs started",num(runs.length)],["Receipts confirmed",num(list.filter(x=>x.received).length)]]}/>
   {known.length<list.length&&<p>{list.length-known.length===1?"One project has no confirmed quantity.":(list.length-known.length)+" projects have no confirmed quantity."} The total includes confirmed quantities only.</p>}
   <div className="grid gap-4 lg:grid-cols-2">
    <section className={panel}><h3 className="mb-3 font-bold text-blue-950">Current stages</h3>
     {Array.from(new Set(list.map(x=>x.status))).map(stage=>{
      const n=list.filter(x=>x.status===stage).length;
      return <div key={stage} className="mb-3"><div className="flex justify-between"><span className="capitalize">{stage==="stocked"?"In stock":stage}</span><strong>{n}</strong></div><progress className="block h-2 w-full accent-blue-800" aria-label={stage} value={n} max={list.length}/></div>;
     })}
    </section>
    <section className={panel}><h3 className="mb-3 font-bold text-blue-950">Needs attention</h3>
     {!actions.length?<p>No overdue production estimates, quality holds, open cases or pending ratings.</p>:actions.map(x=><div className="flex flex-wrap gap-2 border-t py-2" key={x.id}><strong>{x.ref}</strong>
      {x.late&&<Link className={link} href={project(x.ref,"production")}>Overdue · {x.eta}</Link>}
      {x.latest==="hold"&&<Link className={link} href={project(x.ref,"production")}>Quality hold</Link>}
      {!!x.cases&&<Link className={link} href={project(x.ref,"claims")}>Open cases ({x.cases})</Link>}
      {x.eligible&&<Link className={link} href={project(x.ref)}>Rate supplier</Link>}
     </div>)}
    </section>
   </div>
   <section className={panel}><h3 className="font-bold text-blue-950">Product performance</h3>
    <p className="my-2 text-slate-600">Completed units use the latest update for each run. Inspection counts include rechecks. Scores show the number of ratings in parentheses.</p>
    <div className="divide-y divide-blue-100">{groups("product").map(group=>{
     const first=group[0],reported=group.filter(x=>x.completed!=null),checks=group.reduce((a,x)=>a+(x.inspected??0),0);
     return <article key={first.product} className="grid gap-2 py-4 [overflow-wrap:anywhere]">
      <strong>{first.name}</strong>
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-4">{[["Projects",group.length],["Units completed",reported.length?num(reported.reduce((a,x)=>a+(x.completed??0),0)):"No update"],["Defects / inspected",checks?num(group.reduce((a,x)=>a+(x.defects??0),0))+" / "+num(checks):"No inspection"],["Quality",score(group.map(x=>x.quality))]].map(([a,b])=><div key={a}><dt className="text-slate-600">{a}</dt><dd className="font-semibold">{b}</dd></div>)}</dl>
      <div className="flex flex-wrap gap-3">{group.map(x=><Link className={link} key={x.id} href={project(x.ref)}>{x.ref} →</Link>)}</div>
     </article>;
    })}</div>
   </section>
   <section className={panel}><h3 className="font-bold text-blue-950">Supplier service ratings</h3>
    {!suppliers.length?<p className="mt-2">Supplier results appear after a catalogue project enters production. Ratings open after receipt.</p>:suppliers.map(group=><div key={group[0].supplier} className="mt-3 flex flex-wrap gap-3 border-t py-2">
     <strong>Supplier {group[0].supplier?.toUpperCase()}</strong><span>{score(group.map(x=>x.service))}</span>{group.map(x=><Link className={link} key={x.id} href={project(x.ref)}>{x.ref}</Link>)}
    </div>)}
   </section>
  </>}
 </div>
}

export async function Performance({id}:{id:string}){
 const x=(await metrics(id))?.[0];
 if(!x)return <p role="alert">Project performance unavailable.</p>;
 async function rate(form:FormData){
  "use server";
  if(!form.has("confirm"))return "Confirm your rating.";
  const {supabase}=await getViewer();
  const call=supabase.rpc.bind(supabase) as unknown as Call;
  const result=await call("brand_rate",{p_project:id,p_quality:Number(form.get("quality")),p_service:Number(form.get("service")),p_note:form.get("note")});
  if(result.error)return "Could not save. Refresh to check eligibility and existing ratings.";
  revalidatePath("/brand");
  return "";
 }
 return <div className="grid gap-4 text-sm">
  <div className="flex flex-wrap justify-between gap-2"><h2 className="font-bold">Project performance</h2><Link className={link} href="/brand?view=analytics">All project analytics →</Link></div>
  <Cards cards={[["Completed / agreed",x.units==null?"No run":x.completed==null?"No update":num(x.completed)+" / "+num(x.units)],["Inspection checks",num(x.inspections)],["Quality holds",num(x.holds)],["Open cases",num(x.cases)]]}/>
  {x.inspected!=null&&<p>{x.defects} defective units recorded across {x.inspected} inspected units, including rechecks.</p>}
  {x.received&&<p>Receipt confirmed · {x.received.slice(0,10)}</p>}
  <h3 className="font-bold text-blue-950">Product and supplier feedback</h3>
  {x.supplier&&<p>Catalogue supplier at production release · {x.supplier.toUpperCase()}</p>}
  {x.rated?<div className={panel}>
   <strong>Product quality {x.quality}/5 · Supplier service {x.service}/5</strong><p>Rated {x.rated.slice(0,10)}</p>
   {x.note&&<p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{x.note}</p>}
  </div>:x.eligible?<ReviewForm submit={rate} label="Submit private rating">
   <p>Visible to your company and authorized Octopus staff. Rate from 1 (poor) to 5 (excellent).</p>
   {["quality","service"].map(k=><label key={k}>{k==="quality"?"Product quality":"Supplier service"}<select name={k} required defaultValue="" className="mt-1 block w-full rounded border border-slate-400 bg-white p-2"><option disabled value="">Select score</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n} / 5</option>)}</select></label>)}
   <label>Optional feedback<textarea name="note" maxLength={1000} className="mt-1 block w-full rounded border border-slate-400 bg-white p-2"/></label>
   <label><input name="confirm" type="checkbox" required/> I confirm this final rating for my company. It can be submitted once.</label>
  </ReviewForm>:<p>{!x.received?"Ratings open for company owners after confirmed receipt on projects with a recorded catalogue supplier.":!x.supplier?"No catalogue supplier was recorded at production release.":"Only the company owner can submit feedback."}</p>}
 </div>
}
