import {PurchaseGate} from "@/components/PurchaseControls";
import {getViewer} from "@/lib/viewer";
async function client(){return (await getViewer()).supabase}
import {ReviewForm} from "./review-form";
import {revalidatePath} from "next/cache";

type Quote={id:string;rev:number;units:number;currency:string;total:number;terms:string;valid_until:string;sent_at:string;decision:string|null;feedback:string|null;decided_at:string|null;authorized_at:string|null;released_at:string|null;active:boolean;expired:boolean};
type State={staff:boolean;owner:boolean;stage:string;stamp:string;quantity:number|null;items:Quote[]};
type Rpc=(fn:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
const field="mt-1 block w-full min-w-0 rounded-md border border-slate-400 bg-white p-2 text-slate-900";
const day=(iso:string)=>iso.slice(0,10);

export async function Quotes({project}:{project:string}){
 const db=await client();
 const rpc=db.rpc.bind(db) as unknown as Rpc;
 const {data,error}=await rpc("brand_quote",{p_project:project});
 if(error||!data)return <p role="alert">Quotations unavailable. Refresh to try again.</p>;
 const state=data as State;
 const {items,stamp}=state;
 const latest=items[0];
 const version=latest?.id??null;

 async function submit(form:FormData){
  "use server";
  const action=String(form.get("action"));
  if(!["accepted","changes","authorize"].includes(action)||!form.has("confirm"))return "Choose and confirm your action.";
  if(action==="changes"&&!String(form.get("feedback")??"").trim())return "Describe the changes you need.";
  const sb=await client();
  const call=sb.rpc.bind(sb) as unknown as Rpc;
  const result=await call("brand_quote",{p_project:project,p_version:version,p_action:action,p_data:{
   stamp,confirm:"yes",feedback:form.get("feedback"),units:form.get("units"),currency:form.get("currency"),
   total:form.get("total"),terms:form.get("terms"),expires:form.get("expires")
  }});
  if(result.error)return "Could not save. Refresh to check the latest version, validity and project stage.";
  revalidatePath("/brand");
  return "";
 }
 return <div className="grid min-w-0 gap-4 text-sm text-slate-800">
  <p>Accept the terms first, then authorize production separately. Neither step collects payment. HQ checks the order before starting production.</p>
  
  {!latest&&<p className="rounded bg-slate-50 p-4">No quotations yet. Your project team will share pricing and terms here.</p>}
  {items.map(q=>{
   const status=q.released_at?"Production started":q.rev!==latest.rev?"Replaced":q.expired?"Expired":!q.active?"Closed":q.authorized_at?"Production authorized":q.decision==="accepted"?"Accepted":q.decision==="changes"?"Changes requested":"Awaiting decision";
   return <article key={q.id} className="grid min-w-0 gap-3 rounded-lg border border-blue-200 bg-white p-4 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-blue-950">Quotation v{q.rev}</h3><strong className="rounded bg-blue-50 px-2 py-1 text-blue-900">{status}</strong></div>
    <div><strong className="text-xl text-blue-950">{q.currency} {q.total.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:3})}</strong> total for {q.units} units</div>
    <p>Sent {day(q.sent_at)} · Valid through {q.valid_until} UTC</p>
    <p className="whitespace-pre-wrap">{q.terms}</p>
    {q.decided_at&&<p>{q.decision==="accepted"?"Accepted":"Changes requested"} · {day(q.decided_at)}</p>}
    {q.feedback&&<p className="whitespace-pre-wrap rounded bg-slate-50 p-3">Customer feedback — {q.feedback}</p>}
    {q.authorized_at&&<p>Production authorized · {day(q.authorized_at)}</p>}
    {q.released_at&&<p>Released by HQ · {day(q.released_at)}</p>}
    {q.active&&!q.decision&&<PurchaseGate kind="brand" id={q.id}/>}
    {q.active&&!q.authorized_at&&q.decision!=="changes"&&(!state.owner?<p>Only the company owner can respond.</p>:q.decision==="accepted"?
     <ReviewForm key="authorize" submit={submit} label="Authorize production">
      <input type="hidden" name="action" value="authorize"/>
      <label><input required type="checkbox" name="confirm"/> I authorize HQ to start production of {q.units} units under quotation v{q.rev}. This authorization is final for this version.</label>
     </ReviewForm>:
     <ReviewForm key="decision" submit={submit} label="Submit decision">
      <label>Decision<select required name="action" defaultValue="" className={field}><option disabled value="">Choose a decision</option><option value="changes">Request changes</option><option value="accepted">Accept quotation</option></select></label>
      <label>Feedback (required for changes)<textarea className={field} name="feedback" maxLength={1500}/></label>
      <label><input type="checkbox" name="confirm" required/> I reviewed the total and terms of quotation v{q.rev} and confirm my decision.</label>
     </ReviewForm>)}
   </article>
  })}
 </div>
}
