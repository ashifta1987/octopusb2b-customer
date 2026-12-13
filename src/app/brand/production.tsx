import {getViewer} from "@/lib/viewer";
async function client(){return (await getViewer()).supabase}
type Entry={seq:number;kind:string;completed:number;eta:string|null;inspected:number|null;defects:number|null;note:string;posted:string};
type Run={stage:string;pool:string;started:string;units:number;available:number|null;actions:string[];events:Entry[]};
type Rpc=(fn:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
const labels:Record<string,string>={progress:"Production update",pass:"Inspection passed",hold:"Quality hold",ready:"Ready for dispatch"};
const date=(iso:string)=>new Date(iso).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});

export async function Production({project}:{project:string}){
 const db=await client();
 const rpc=db.rpc.bind(db) as unknown as Rpc;
 const {data,error}=await rpc("brand_run",{p_project:project});
 if(error||!data)return <p role="alert">Production details unavailable. Refresh to try again.</p>;
 const run=data as Run;
 if(!run.pool)return <p className="rounded bg-slate-50 p-4 text-sm">{["production","stocked"].includes(run.stage)?"Production record unavailable. Contact your project team.":"Progress and inspection results will appear here when HQ starts production."}</p>;
 const current=run.events[0];
 const done=current?.completed??0;
 const inactive=run.stage==="closed"||["closed","closing"].includes(run.pool);
 const title=inactive?"Tracking closed":current?.kind==="progress"&&done===run.units?"Awaiting inspection":labels[current?.kind]??"Production started";
 
 return <div className="grid min-w-0 gap-4 text-sm text-slate-800">
  <section className={"rounded-lg border p-4 "+(current?.kind==="hold"?"border-amber-300 bg-amber-50":"border-blue-200 bg-blue-50")}>
   <h3 className="text-lg font-bold text-blue-950">{title}</h3>
   <p className="mt-2">{done.toLocaleString("en-US")} of {run.units.toLocaleString("en-US")} units completed</p>
   <progress aria-label="Units completed" value={done} max={run.units} className="my-2 w-full accent-blue-900"/>
   <p>Started {date(run.started)}{!inactive&&done<run.units&&current?.eta?" · Estimated completion "+date(current.eta):""}</p>
   {current?.kind==="hold"&&!inactive&&<p className="mt-2 font-semibold">Dispatch readiness is suspended until a new inspection passes and packing is confirmed.</p>}
  </section>
  <p>Warehouse availability for this item · <strong>{run.available==null?"Unconfirmed":run.available+" unreserved units"}</strong></p>
  <p>Dispatch readiness confirms factory checks only. Shipment booking and delivery are tracked separately.</p>
  
  <h3 className="font-bold text-blue-950">Production and inspection history</h3>
  {!current&&<p>Waiting for the first production update.</p>}
  <ol className="divide-y divide-slate-200">{run.events.map(e=><li key={e.seq} className="grid gap-1 py-3 [overflow-wrap:anywhere]">
   <div className="flex flex-wrap justify-between gap-2"><strong>{labels[e.kind]}</strong><time dateTime={e.posted}>{date(e.posted)} · {new Date(e.posted).toISOString().slice(11,16)} UTC</time></div>
   <p>{e.completed} completed{e.inspected!=null?" · "+e.inspected+" inspected · "+e.defects+" defective units":""}{e.kind==="progress"&&e.eta?" · Estimated completion "+date(e.eta):""}</p>
   {e.kind==="ready"&&<p>Packing and destination confirmed.</p>}
   <p className="whitespace-pre-wrap">{e.note}</p>
  </li>)}</ol>
 </div>
}
