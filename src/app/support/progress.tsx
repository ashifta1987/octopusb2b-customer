import type {getViewer} from "@/lib/viewer";

type Progress={
  response:string;resolution:string;answered:string|null;paused:string|null;
  completed:string|null;escalated:string|null;reason:string|null;assigned:boolean;
  late:boolean;cycle:number;
};
type Client=Awaited<ReturnType<typeof getViewer>>["supabase"];
export async function progress(db:Client,ids:string[]){
  if(!ids.length)return {};
  const call=db.rpc.bind(db) as unknown as (name:"portal_ticket_progress",args:{ids:string[]})=>PromiseLike<{data:Record<string,Progress>|null;error:unknown}>;
  const {data,error}=await call("portal_ticket_progress",{ids});
  return error?null:data;
}
export function sendEscalation(db:Client,id:string,body:string,reopen:boolean){
  const call=db.rpc.bind(db) as unknown as (name:"portal_escalate_reply",args:{p_ticket:string;p_body:string;p_reopen:boolean})=>PromiseLike<{error:unknown}>;
  return call("portal_escalate_reply",{p_ticket:id,p_body:body,p_reopen:reopen});
}
const date=(s:string)=>new Date(s).toUTCString();
export function TicketTiming({p,compact=false}:{p?:Progress;compact?:boolean}){
  if(!p)return null;
  const stage=p.answered?"Resolution":"First response";
  const next=p.answered?p.resolution:p.response;
  const escalation=p.assigned?"Supervisor assigned":"Escalation requested";
  if(compact)return p.completed?null:<div className="mt-1 text-xs">
    {p.escalated&&<strong className="block text-blue-900">{escalation}</strong>}
    <span className={p.late?"font-semibold text-amber-900":"text-slate-600"}>{p.paused?"Waiting for your reply":p.late?stage+" overdue":stage+" target · "+date(next)}</span>
  </div>;
  return <div className="mt-2 space-y-1 border-t border-blue-200 pt-2">
    {p.cycle>1&&<strong>Reopened · Case cycle {p.cycle}</strong>}
    {p.escalated&&<p className="font-semibold text-blue-900">{p.completed?"Escalated":escalation} · {p.reason==="requested"?"Customer request":p.reason==="resolution"?"Resolution overdue":"First response overdue"} · {date(p.escalated)}</p>}
    {p.answered&&<p>First reply · {date(p.answered)} {Date.parse(p.answered)>Date.parse(p.response)?"(after target)":""}</p>}
    {p.completed?<p>Completed · {date(p.completed)}</p>:p.paused?<p>Resolution timer paused while we wait for your reply.</p>:<>
      {!p.answered&&<p>First response target · {date(p.response)}</p>}
      <p>Resolution target · {date(p.resolution)}</p>
      {p.late&&<p className="font-semibold text-amber-900">{Date.now()>Date.parse(p.resolution)?"Resolution":stage} overdue. {!p.escalated&&"Supervisor routing runs every five minutes."}</p>}
    </>}
  </div>;
}
