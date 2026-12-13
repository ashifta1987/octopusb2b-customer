"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";
import { TICKET_CATEGORIES, TICKET_PRIORITIES } from "@/lib/tickets";

/**
 * Open a ticket — BRIEF §3C create_ticket. WRITE, wired, not exercised.
 * Priority must be one of sla_policies' values (BRIEF §3d) — an unknown value
 * silently gets a 24h SLA, so anything else is rejected here. Category is free
 * text in the database; the app keeps the fixed list in src/lib/tickets.ts.
 */
export async function openTicket(_prev: FormState, form: FormData): Promise<FormState> {
  const subject = String(form.get("subject") ?? "").trim();
  const body = String(form.get("body") ?? "").trim();
  const category = String(form.get("category") ?? "");
  const priority = String(form.get("priority") ?? "normal");
  if(subject.length>200 || body.length>8000)return {ok:false,message:"Use up to 200 characters for the subject and 8,000 for the message."};
  if (!subject) return { ok: false, message: "Give the ticket a short subject." };
  if (!body) return { ok: false, message: "Tell us what happened." };
  if (!TICKET_CATEGORIES.some((c) => c.value === category)) return { ok: false, message: "Choose what the ticket is about." };
  if (!TICKET_PRIORITIES.some((p) => p.value === priority)) return { ok: false, message: "Choose how urgent it is." };

  const supabase = await createClient();
  const file=form.get("attachment");
  const attachments:{path:string;name:string;size:number;type:string}[]=[];
  if(file instanceof File && file.size){
    if(file.size>2*1024*1024)return {ok:false,message:"Choose a file no larger than 2 MB."};
    const bytes=Buffer.from(await file.slice(0,8).arrayBuffer());
    const ext=bytes.subarray(0,5).toString()==="%PDF-"?"pdf":bytes.toString("hex")==="89504e470d0a1a0a"?"png":bytes.subarray(0,3).toString("hex")==="ffd8ff"?"jpg":null;
    if(!ext)return {ok:false,message:"Choose a PDF, PNG or JPEG."};
    const {data:org}=await rpc(supabase,"my_org_id");
    if(!org)return {ok:false,message:"Select your company before attaching a file."};
    const path=org+"/"+crypto.randomUUID()+"."+ext;
    const type=ext==="pdf"?"application/pdf":ext==="png"?"image/png":"image/jpeg";
    const upload=await supabase.storage.from("tickets").upload(path,file,{contentType:type,upsert:false});
    if(upload.error)return {ok:false,message:"Upload failed. Check the file and try again."};
    attachments.push({path,name:file.name.slice(0,160),size:file.size,type});
  }
  const { data:ticket,error } = await rpc(supabase, "create_ticket", {
    p_attachments:attachments,
    p_subject: subject,
    p_body: body,
    p_category: category,
    p_priority: priority,
  });
  if (error) {
    console.error("[support] create_ticket failed:", error.message);
    return { ok: false, message: "We could not open the ticket. Check your tickets before retrying." };
  }
  revalidatePath("/support");
  redirect(ticket?"/support/"+ticket:"/support");
}
