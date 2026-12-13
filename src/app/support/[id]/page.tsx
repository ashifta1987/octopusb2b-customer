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
  const {data:ticket}=await supabase.from("tickets").select("id,org_id,subject,status,code").eq("id",id).in("org_id",orgIds).maybeSingle().returns<{id:string;status:string;subject:string;code:string}|null>();
  if(!ticket) notFound();
  return {ticket,supabase};
}

async function reply(id:string,form:FormData){
  "use server";
  const {ticket,supabase}=await thread(id);
  const body=String(form.get("body")??"").trim();
  if(!body || body.length>4000 || ["resolved","closed"].includes(ticket.status)) redirect("/support/"+id+"?failed=1");
  const {error}=await rpc(supabase,"reply_ticket",{p_ticket:id,p_body:body,p_internal:false});
  if(error) redirect("/support/"+id+"?failed=1");
  revalidatePath("/support");
  redirect("/support/"+id+"?sent=1");
}

export default async function Conversation({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{failed?:string;sent?:string}>}){
  const {id}=await params;
  const sp=await searchParams;
  const {ticket,supabase}=await thread(id);
  const {data,error}=await supabase.from("ticket_messages").select("id,body,is_staff,created_at").eq("ticket_id",ticket.id).eq("internal",false).order("created_at").returns<{id:string;body:string;is_staff:boolean;created_at:string}[]>();
  return <Shell><div className="mx-auto max-w-3xl space-y-4">
    <Link href="/support" className="text-primary">← Support</Link>
    <h1 className="text-xl font-bold text-heading">{ticket.code} · {ticket.subject}</h1>
    {error ? <p role="alert">Messages could not be loaded.</p> : data?.map(m=><article key={m.id} className="rounded-md border border-blue-200 bg-white p-4">
      <strong>{m.is_staff?"Octopus support":"Your team"}</strong> <time className="text-xs text-slate-600">{new Date(m.created_at).toUTCString()}</time>
      <p className="mt-2 whitespace-pre-wrap break-words">{m.body}</p></article>)}
    {sp.failed && <p role="alert">Reply could not be sent. Check the ticket status and try again.</p>}
    {sp.sent && <p role="status">Reply sent.</p>}
    {["closed","resolved"].includes(ticket.status)?<Link href="/support/new" className="text-primary">Open a new ticket</Link>:
    <form action={reply.bind(null,id)}><label className="font-semibold">Reply<textarea name="body" required maxLength={4000} rows={4} className="my-2 block w-full rounded border border-blue-200 bg-white p-3"/></label><button className="rounded bg-blue-800 px-4 py-2 text-white">Send reply</button></form>}
  </div></Shell>;
}