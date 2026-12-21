import {SeaQuote} from "./SeaQuote";
import {progress,TicketTiming,sendEscalation} from "../progress";
import { SeenReplies } from "./SeenReplies";
import { SupportForm } from "../SupportForm";
import type { FormState } from "@/components/forms";
import { humanise } from "@/lib/status";
import {isObj} from "@/lib/untyped";
import type {Json,Database} from "@/lib/database.types";
import { Shell } from "@/components/shell/Shell";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { redirect, notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import Link from "next/link";

async function thread(id:string){
  const {user,orgIds,supabase}=await getViewer();
  if(!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  if(!user) redirect("/sign-in?next=/support/"+id);
  const {data:ticket}=await supabase.from("tickets").select("id,org_id,subject,status,code,priority,category,sla_due_at,csat").eq("id",id).in("org_id",orgIds).maybeSingle().returns<{id:string;status:string;subject:string;code:string;priority:string;category:string;sla_due_at:string|null;csat:number|null}|null>();
  if(!ticket) notFound();
  return {ticket,supabase};
}

async function reply(id:string,_state:FormState,form:FormData):Promise<FormState>{
  "use server";
  const {ticket,supabase}=await thread(id);
  const body=String(form.get("body")??"").trim();
  const escalate=form.get("escalate")==="yes";
  const done=["resolved","closed"].includes(ticket.status);
  if(done !== (form.get("reopen")==="yes")) return {ok:false,message:"Ticket status changed. Copy your draft and refresh before replying."};
  if(!body || body.length>4000) return {ok:false,message:"Enter a reply of up to 4,000 characters."};
  const {error}=escalate?await sendEscalation(supabase,id,body,done):await rpc(supabase,"reply_ticket",{p_ticket:id,p_body:body,p_internal:false});
  if(error) return {ok:false,message:"Couldn’t confirm delivery. Check the conversation before retrying."};
  revalidatePath("/support");
  redirect("/support/"+id+"?sent=1");
}

async function rate(id:string,_state:FormState,form:FormData):Promise<FormState>{
  "use server";
  const {supabase}=await thread(id);
  const csat=Number(form.get("score"));
  if(!Number.isInteger(csat)||csat<1||csat>5)return {ok:false,message:"Select a score from 1 to 5."};
  // Validate against the generated update type before adapting the client's never inference.
  const patch = {csat} satisfies Database["public"]["Tables"]["tickets"]["Update"];
  const {data,error}=await supabase.from("tickets").update(patch as never).eq("id",id).in("status",["resolved","closed"]).is("csat",null).select("id").maybeSingle();
  if(error||!data)return {ok:false,message:"Couldn’t save the rating. Refresh to check whether your team already rated this ticket."};
  revalidatePath("/support");
  redirect("/support/"+id);
}

export default async function Conversation({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{failed?:string;sent?:string;shipment?:string}>}){
  const {id}=await params;
  const sp=await searchParams;
  const {ticket,supabase}=await thread(id);
  const {data,error}=await supabase.from("ticket_messages").select("id,body,is_staff,created_at,attachments").eq("ticket_id",ticket.id).eq("internal",false).order("created_at").returns<{id:string;body:string;attachments:Json;is_staff:boolean;created_at:string}[]>();
  const context = ticket.category==="warehouse" ? (await rpc(supabase,"wh_ticket_context",{p_ticket:ticket.id})).data : null;
  const shipment=isObj(context)&&context.kind==="shipment";
  const sea=shipment && isObj(context) && context.mode==="sea";
  const timing=await progress(supabase,[ticket.id]);
  const clock=timing?.[ticket.id];
  const links=new Map<string,string>();
  const {data:org}=await rpc(supabase,"my_org_id");
  if(org) for(const m of data??[]){
    const a=Array.isArray(m.attachments)?m.attachments[0]:null;
    if(!isObj(a)||typeof a.path!=="string"||!a.path.startsWith(org+"/")||!/^[-a-f0-9]{36}\.(pdf|jpg|png)$/i.test(a.path.slice(org.length+1)))continue;
    const signed=await supabase.storage.from("tickets").createSignedUrl(a.path,300,{download:true});
    if(signed.data?.signedUrl)links.set(m.id,signed.data.signedUrl);
  }
  const done=["resolved","closed"].includes(ticket.status);
  return <Shell><div className="mx-auto max-w-3xl space-y-4">
    {shipment?<Link href="/requests?path=shipment" className="text-primary">← Shipment requests</Link>:<Link href="/support" className="text-primary">← Support</Link>}
    {shipment && sp.shipment==="received" && <p role="status" className="rounded-lg bg-emerald-50 p-4 text-emerald-900">Request received. Our team will reply here with the cost and estimated delivery time. Review and approve the final quote before booking.</p>}
    <h1 className="break-words text-xl font-bold text-heading">{ticket.code} · {ticket.subject}</h1>
    {sea && <SeaQuote ticket={ticket.id}/>}
    <section className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-heading">
      <strong>{shipment && ticket.status==="new"?"Requested":humanise(ticket.status)}</strong> · {humanise(ticket.category)} · {humanise(ticket.priority)} priority
      {timing===null?<p>Ticket timing is temporarily unavailable.</p>:<TicketTiming p={clock}/>}
      {sea && ticket.status==="waiting_customer" && <p>Use replies for questions or changes. Only the requester can use “Approve sea freight quote” when a final quote is ready and still valid.</p>}
      {!sea && ticket.status==="waiting_customer" && <p>Support needs your reply to continue.</p>}
      {ticket.csat != null && <p>Your team’s rating · {ticket.csat}/5</p>}
    </section>
    {error ? <p role="alert">Messages could not be loaded.</p> : data?.map(m=><article data-reply={m.is_staff?m.id:undefined} key={m.id} className="rounded-md border border-blue-200 bg-white p-4">
      <strong>{m.is_staff?"Octopus support":"Your team"}</strong> <time className="text-xs text-slate-600">{new Date(m.created_at).toUTCString()}</time>
      <p className="mt-2 whitespace-pre-wrap break-words">{m.body}</p>{links.has(m.id) && <a className="text-sm font-semibold text-primary" href={links.get(m.id)}>Download attachment</a>}</article>)}
    <SeenReplies key={data?.length}/>
    {sp.failed && <p role="alert">Reply could not be sent. Check the ticket status and try again.</p>}
    {sp.sent && <p role="status">Reply sent.</p>}
    {done && ticket.csat==null && <section className="rounded-md border bg-white p-4">
      <SupportForm action={rate.bind(null,id)} submit="Save rating">
        <label className="font-semibold">How satisfied are you with the resolution?
          <select required name="score" defaultValue="" className="mt-2 block w-full rounded border p-2">
            <option value="">Choose a rating</option>
            {["Very dissatisfied","Dissatisfied","Neutral","Satisfied","Very satisfied"].map((label,i)=><option key={label} value={i+1}>{i+1} · {label}</option>)}
          </select>
        </label>
        <p className="mt-1 text-xs">Your team can submit one rating per ticket.</p>
      </SupportForm>
    </section>}
    {!error && <SupportForm key={data?.length} action={reply.bind(null,id)} submit={done?"Reopen and send reply":"Send reply"}>
      <input type="hidden" name="reopen" value={done?"yes":"no"}/>
      <label className="font-semibold">{done?"Still need help? Describe what’s unresolved.":"Reply"}
        <textarea name="body" required maxLength={4000} rows={4} className="my-2 block w-full rounded border border-blue-200 bg-white p-3"/>
      </label>
      {(done || !clock?.escalated) && <><label className="text-sm"><input type="checkbox" name="escalate" value="yes"/> Request supervisor review</label>
      <p className="text-xs text-slate-600">Your reply and escalation request will be recorded together. Ticket priority stays the same.</p></>}
    </SupportForm>}
    <Link href="/support/new" className="block text-sm text-primary">Open a ticket for another issue</Link>
  </div></Shell>;
}