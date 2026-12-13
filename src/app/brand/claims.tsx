import Link from "next/link";
import {randomUUID} from "node:crypto";
import {getViewer} from "@/lib/viewer";
async function client(){return (await getViewer()).supabase}
import {ReviewForm} from "./review-form";
import {revalidatePath} from "next/cache";

type Case={id:string;ticket:string;code:string;state:string;revision:number;issue:string;remedy:string;qty:number;details:string;file:string|null;opened:string;response:string|null;updated:string|null;returnCode:string|null;returnState:string|null;replacement:string|null;replacementState:string|null};
type State={manager:boolean;owner:boolean;order:string|null;shipped:boolean;remaining:number;cases:Case[]};
type Rpc=(fn:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:{message:string}|null}>;
const field="mt-1 block w-full min-w-0 rounded border border-slate-400 bg-white p-2 text-slate-900";
const issues:Record<string,string>={damage:"Damaged goods",shortage:"Missing units",wrong_item:"Wrong item",defect:"Product defect",not_received:"Shipment not received",other:"Other issue"};
const remedies:Record<string,string>={return:"Return",replacement:"Replacement",claim:"Claim review"};
export async function Claims({project}:{project:string}){
 const db=await client();
 const rpc=db.rpc.bind(db) as unknown as Rpc;
 const {data,error}=await rpc("brand_case",{p_project:project});
 if(error||!data)return <p role="alert">Cases unavailable. Refresh or check your access.</p>;
 const s=data as State;
 const items=await Promise.all(s.cases.map(async c=>({...c,url:c.file?(await db.storage.from("brand-case-files").createSignedUrl(c.file,300,{download:true})).data?.signedUrl:null})));
 const id=randomUUID();
 async function openCase(form:FormData){
  "use server";
  const sb=await client();
  const call=sb.rpc.bind(sb) as unknown as Rpc;
  const note=String(form.get("note")??"").trim();
  if(!note||!form.has("confirm"))return "Describe the issue and confirm your request.";
  const file=form.get("evidence");
  let path:string|null=null;
  if(file instanceof File&&file.size){
   if(file.size>5242880)return "Choose a file up to 5 MB.";
   const header=Buffer.from(await file.slice(0,8).arrayBuffer()).toString("hex");
   const ext=file.type==="application/pdf"&&header.startsWith("255044462d")?"pdf":file.type==="image/png"&&header==="89504e470d0a1a0a"?"png":file.type==="image/jpeg"&&header.startsWith("ffd8ff")?"jpg":null;
   if(!ext)return "Choose a JPEG, PNG or PDF.";
   path=project+"/"+id+"."+ext;
   const result=await sb.storage.from("brand-case-files").upload(path,file,{contentType:file.type,upsert:false});
   if(result.error)return "Upload unavailable. Refresh and check existing cases before retrying.";
  }
  const result=await call("brand_case",{p_project:project,p_action:"open",p_data:{id,issue:form.get("issue"),remedy:form.get("remedy"),qty:form.get("qty"),note,file:path,confirm:"yes"}});
  if(result.error)return "Could not open a case. Refresh to check the remaining quantity and existing requests.";
  revalidatePath("/brand");
  return "";
 }
 return <div className="grid min-w-0 gap-4 text-sm text-slate-800 [overflow-wrap:anywhere]">
  {!s.shipped?<p className="rounded-md bg-slate-50 p-4">Returns and claims open once the warehouse ships this order. Use Messages for help before dispatch.</p>:
   <p>Order <strong>{s.order}</strong> · {s.remaining} units available for new requests. Report each affected unit once.</p>}
  {s.shipped&&s.remaining>0&&(s.owner?
   <details open={!items.length} key={id}>
    <summary className="cursor-pointer py-2 font-semibold text-blue-900">Report an issue</summary>
    <ReviewForm submit={openCase} label="Submit request">
     <label>Issue<select name="issue" className={field} required defaultValue=""><option value="" disabled>Choose an issue</option>{Object.entries(issues).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
     <label>Requested outcome<select name="remedy" className={field} required defaultValue=""><option value="" disabled>Choose an outcome</option>{Object.entries(remedies).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
     <label>Affected units<input type="number" min={1} max={s.remaining} name="qty" className={field} required/></label>
     <label>What happened? Include parcel or tracking details.<textarea name="note" className={field} maxLength={2000} required/></label>
     <label>Optional evidence (JPEG, PNG or PDF up to 5 MB)<input type="file" className={field} name="evidence" accept="image/jpeg,image/png,application/pdf"/></label>
     <label><input type="checkbox" name="confirm" required/> I confirm the details. I will wait for instructions before returning goods.</label>
    </ReviewForm>
   </details>:<p>Only the company owner can submit a request.</p>)}
  {items.map(c=><article key={c.id} className="grid min-w-0 gap-3 rounded-lg border border-blue-200 bg-white p-4">
   <div className="flex flex-wrap justify-between gap-2"><strong>{c.code} · {remedies[c.remedy]}</strong><span className="rounded bg-blue-50 px-2 py-1 font-semibold capitalize text-blue-950">{c.state}</span></div>
   <p>{issues[c.issue]} · {c.qty} units · {c.opened.slice(0,10)}</p>
   <p className="whitespace-pre-wrap">{c.details}</p>
   {c.file&&(c.url?<a href={c.url} className="font-semibold text-blue-800 underline">Download evidence (valid for 5 minutes)</a>:<p>Refresh to retry the evidence download.</p>)}
   {c.response&&<p className="whitespace-pre-wrap rounded bg-slate-50 p-3">Team update · {c.updated?.slice(0,10)}{"\n"}{c.response}</p>}
   {c.returnCode&&<p>Warehouse return {c.returnCode} · {c.returnState}</p>}
   {c.replacement&&<p>Replacement order {c.replacement} · {c.replacementState}</p>}
   <Link href={"/support/"+c.ticket} className="font-semibold text-blue-800 underline">View conversation →</Link>
  </article>)}
 </div>
}
