import {getViewer} from "@/lib/viewer";
import Link from "next/link";
async function client(){return (await getViewer()).supabase}
type Doc={title:string;kind:string;issuer:string|null;number:string|null;expires:string|null;revision:number;path:string;date:string;latest:boolean};
type Data={staff:boolean;org:string;requested:string|null;eta:string|null;complete:boolean;stage:string;today:string;files:Doc[];artwork:string[];proofs:Pick<Doc,"kind"|"revision"|"path">[];certificates:Pick<Doc,"title"|"issuer"|"number"|"expires">[]};
type Call=(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
const kinds:Record<string,string>={certificate:"Certificate",inspection:"Inspection report",specification:"Specification",shipping:"Shipping document",other:"Other document"};
async function read(project:string){
 const db=await client();
 const call=db.rpc.bind(db) as unknown as Call;
 const result=await call("brand_files",{p_project:project});
 return result.error?null:result.data as Data|null;
}
function Deadline({d}:{d:Data}){
 const active=d.stage==="production"&&!d.complete;
 const days=d.eta?Math.round((Date.parse(d.eta)-Date.parse(d.today))/86400000):null;
 const alert=active&&days!==null&&days<=3;
 return <div className={"rounded-md border p-3 text-sm "+(alert?"border-amber-300 bg-amber-50 text-amber-950":"border-blue-200 bg-blue-50 text-blue-950")}>
  <strong>{d.complete?"Production quantity completed":!active?"Production schedule":days===null?"Awaiting factory estimate":days<0?"Production estimate overdue":days===0?"Production due today":days<=3?"Production due soon":"Production in progress"}</strong>
  <p>Requested date · {d.requested??"Not set"}</p>
  {active&&<p>Estimated factory completion · {d.eta??"To confirm"} (UTC)</p>}
  {active&&d.eta&&d.requested&&d.eta>d.requested&&<p className="font-semibold">The factory estimate is later than your requested date.</p>}
 </div>
}
export async function Schedule({project}:{project:string}){
 const d=await read(project);
 return d?<Deadline d={d}/>:<p role="alert">Production schedule unavailable.</p>;
}
export async function Documents({project,link}:{project:string;link:string}){
 const d=await read(project);
 if(!d)return <p role="alert">Documents unavailable. Refresh or check project access.</p>;
 const sb=await client();
 const entries=[
  ...d.files.map(x=>({bucket:"brand-documents",path:x.path,title:x.title,meta:[kinds[x.kind],"v"+x.revision,x.latest?"Latest":"Previous version",x.date.slice(0,10),x.issuer,x.number].filter(Boolean).join(" · "),expires:x.expires})),
  ...d.proofs.filter(x=>x.path.startsWith(project+"/")).map(x=>({bucket:"brand-reviews",path:x.path,title:(x.kind==="proof"?"Proof":"Sample")+" v"+x.revision,meta:"Review attachment",expires:null})),
  ...(d.artwork??[]).filter(x=>x.startsWith(d.org+"/")&&!x.includes("..")).map(x=>({bucket:"brand-logos",path:x,title:x.split("/").pop(),meta:"Original artwork",expires:null}))
 ];
 const rows=await Promise.all(entries.map(async x=>({...x,url:(await sb.storage.from(x.bucket).createSignedUrl(x.path,300,{download:true})).data?.signedUrl})));
 function expiry(value:string|null){
  return value&&<span className={value.slice(0,10)<d!.today?"font-bold text-red-800":"text-slate-700"}>{value.slice(0,10)<d!.today?"Expired":"Valid through"} {value.slice(0,10)}</span>;
 }
 
 return <div className="grid min-w-0 gap-4 text-sm text-slate-800 [overflow-wrap:anywhere]">
  <Deadline d={d}/>
  <nav className="flex flex-wrap gap-2" aria-label="Related records">{["quotes","reviews","production","claims","messages"].map(k=><Link key={k} className="rounded border border-blue-200 px-3 py-2 font-semibold capitalize text-blue-800" href={link+"&tab="+k}>{k==="claims"?"Claim evidence":k==="messages"?"Request a document":k}</Link>)}</nav>
  <section><h3 className="font-bold text-blue-950">Project files ({rows.length})</h3>
   {rows.length?<><p className="mt-1 text-slate-600">Private links expire after five minutes. Refresh to renew them.</p>
   <ul className="divide-y divide-slate-200">{rows.map((x,i)=><li key={i} className="flex flex-wrap items-center justify-between gap-2 py-3">
    <div className="min-w-0"><strong>{x.title}</strong><p>{x.meta}</p>{expiry(x.expires)}</div>
    {x.url?<a className="rounded border border-blue-200 px-3 py-2 font-semibold text-blue-800" href={x.url} aria-label={"Download "+x.title}>Download</a>:<span>Download unavailable</span>}
   </li>)}</ul></>:<p className="mt-2 rounded bg-slate-50 p-3">No files shared yet. Artwork, proofs and customer documents will appear here.</p>}
  </section>
  <section><h3 className="font-bold text-blue-950">Product certificates</h3>
   {d.certificates.length?d.certificates.map((x,i)=><div className="mt-2 rounded border border-blue-100 p-3" key={i}>
    <strong>{x.title}</strong><p>{[x.issuer,x.number].filter(Boolean).join(" · ")}</p>{expiry(x.expires)}
   </div>):<p className="mt-1">No verified catalogue certificates listed for this product.</p>}
   <p className="mt-2 text-slate-600">Customer copies shared by the team appear in Project files.</p>
  </section>
 </div>
}
