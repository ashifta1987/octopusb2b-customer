import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type {FormState} from "@/components/forms";
import {getViewer} from "@/lib/viewer";
import {isObj} from "@/lib/untyped";
import type {Json} from "@/lib/database.types";
import {SupportForm} from "../SupportForm";

async function seaQuote(ticket:string,accept?:string){
  const {supabase,user}=await getViewer();
  if(!user) return null;
  // The authenticated RPC checks ticket ownership and locks the current offer on acceptance.
  const call=supabase.rpc.bind(supabase) as unknown as (fn:"my_sea_freight",args:{p_ticket:string;p_accept?:string})=>PromiseLike<{data:Json;error:unknown}>;
  const {data,error}=await call("my_sea_freight",{p_ticket:ticket,...(accept?{p_accept:accept}:{})});
  return !error && isObj(data) ? data : null;
}

async function approve(ticket:string,id:string,_state:FormState,form:FormData):Promise<FormState>{
  "use server";
  if(form.get("agree")!=="yes")return {ok:false,message:"Review the price, terms and delivery time before approving."};
  const result=await seaQuote(ticket,id);
  if(result?.state!=="approved" || !isObj(result.quote) || result.quote.id!==id)
    return {ok:false,message:"Approval could not be confirmed. Reload this request to check the latest quote and expiry."};
  revalidatePath("/requests");
  revalidatePath("/support");
  revalidatePath("/support/"+ticket);
  redirect("/support/"+ticket);
}

export async function SeaQuote({ticket}:{ticket:string}){
  const data=await seaQuote(ticket);
  if(!data) return <p role="alert">Couldn’t check the sea quote. Refresh before approving.</p>;
  const q=data.quote;
  if(!isObj(q) || typeof q.id!=="string" || typeof q.amount!=="string" || typeof q.currency!=="string" ||
     typeof q.days!=="string" || typeof q.terms!=="string" || typeof q.valid!=="string")
    return <p className="text-sm">The warehouse will post the reviewed freight quote here. No booking or payment has been made.</p>;
  const approved=data.state==="approved", early=data.stage==="estimate";
  const ready=data.state==="offered" && data.stage==="dispatch";
  return <section className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-heading">
    <h2 className="font-bold">{approved?"Sea freight approved":early?"Sea freight estimate":"Final sea freight quote"}</h2>
    <p className="my-2 text-lg font-bold">{q.currency} {q.amount}</p>
    <p>Estimated delivery · {q.days} days from dispatch</p>
    <p className="my-2 break-words">{q.terms}</p>
    <p>Valid through {q.valid} (UTC)</p>
    {approved ? <p role="status" className="mt-3 font-semibold">Approval recorded. Our team will arrange shipment manually.</p> :
      ready && data.canApprove===true ? <SupportForm key={q.id} action={approve.bind(null,ticket,q.id)} submit="Approve sea freight quote">
        <label className="mt-3 flex items-start gap-2"><input required className="mt-1" type="checkbox" name="agree" value="yes"/>
        I approve this price, delivery estimate and terms. Approval sends my decision to the warehouse. No automatic payment or booking follows.</label>
      </SupportForm> : <p className="mt-3 font-semibold">{ready?"Only the person who requested this quote can approve it." :
        data.state==="estimate"?"For planning only. Request a final quote when the goods are ready." :
        "This quote is no longer available for approval. Ask for an updated quote below."}</p>}
  </section>;
}
