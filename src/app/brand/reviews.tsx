import {getViewer} from "@/lib/viewer";
async function client(){return (await getViewer()).supabase}
import {ReviewForm} from "./review-form";
import {revalidatePath} from "next/cache";

type Review={id:string;kind:string;revision:number;reference:string;details:string;file:string|null;sent:string;current:boolean;decision:string|null;feedback:string|null;decided:string|null};
type State={stage:string;stage_at:string;can_send:boolean;can_decide:boolean;reviews:Review[]};
type Call=(fn:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
const input="mt-1 block w-full rounded-md border border-slate-400 bg-white p-2 text-slate-900";
const date=(iso:string)=>new Date(iso).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"});
export async function ReviewPanel({project}:{project:string}){
 const sb=await client();
 const rpc=sb.rpc.bind(sb) as unknown as Call;
 const {data,error}=await rpc("brand_review_list",{p_project:project});
 if(error||!data)return <p role="alert">Reviews unavailable. Refresh the page or check your project access.</p>;
 const {can_decide,reviews}=data as State;
 const items=await Promise.all(reviews.map(async r=>({...r,url:r.file?(await sb.storage.from("brand-reviews").createSignedUrl(r.file,300,{download:true})).data?.signedUrl:null})));
 async function decide(id:string,form:FormData){
  "use server";
  const db=await client();
  const call=db.rpc.bind(db) as unknown as Call;
  const feedback=String(form.get("feedback")??"").trim();
  const decision=form.get("decision");
  if(decision==="changes"&&!feedback)return "Describe the changes you need.";
  const result=await call("brand_review_decide",{p_project:project,p_id:id,p_decision:decision,p_feedback:feedback,p_confirm:form.has("confirm")});
  if(result.error)return "Could not record this decision. Refresh and check the latest version and your owner access.";
  revalidatePath("/brand");
  return "";
 }
 return <div className="grid min-w-0 gap-4 text-sm text-slate-800">
  <p>Each decision applies to one version. It does not start production or take payment.</p>
  
  {!items.length&&<p className="rounded-md bg-slate-50 p-4">No reviews yet. Proofs and sample references appear here when the project team shares them.</p>}
  {items.map(r=>{
   const title=(r.kind==="proof"?"Digital proof":"Physical sample")+" · v"+r.revision;
   const status=r.current?"Awaiting review":r.decision==="approved"?"Approved":r.decision==="changes"?"Changes requested":r.decision==="superseded"?"Replaced":"Review closed";
   return <article key={r.id} className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-blue-950">{title}</h3><span className="rounded bg-blue-50 px-2 py-1 font-semibold text-blue-900">{status}</span></div>
    <p>{r.reference} · Sent {date(r.sent)}</p>
    <p className="whitespace-pre-wrap">{r.details}</p>
    {r.file&&(r.url?<a className="font-semibold text-blue-800 underline" href={r.url}>Download {title} (link valid for 5 minutes)</a>:<p>File unavailable. Refresh to try again.</p>)}
    {r.decided&&<p>{status} · {date(r.decided)}</p>}
    {r.feedback&&<p className="whitespace-pre-wrap rounded bg-slate-50 p-3">Customer feedback — {r.feedback}</p>}
    {r.current&&(!can_decide?<p>Only the company owner can respond.</p>:(!r.file||r.url)&&
     <ReviewForm submit={decide.bind(null,r.id)} label="Submit decision">
      <label>Decision for {title}<select required name="decision" defaultValue="" className={input}><option value="" disabled>Select a decision</option><option value="changes">Request changes</option><option value="approved">Approve this version</option></select></label>
      <label>Feedback (required for changes)<textarea name="feedback" maxLength={1500} className={input}/></label>
      <label><input type="checkbox" required name="confirm"/> I have {r.kind==="sample"?"received and inspected":"reviewed"} {title} and confirm my final decision for this version.</label>
     </ReviewForm>)}
   </article>
  })}
 </div>
}
