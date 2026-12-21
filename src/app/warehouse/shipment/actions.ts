"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/forms";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { isObj } from "@/lib/untyped";
import { destinations, needsPostcode } from "@/lib/shipping-parcel";
import { resolveFreight, type FreightRef } from "@/lib/sea-freight.server";
import { seaNotes, type FreightContext } from "@/lib/sea-freight";
import { parseShipment } from "@/lib/shipment-request";

export async function requestShipment(key:string, org:string, ref:FreightRef|null, snapshot:FreightContext|null, _prev:FormState, form:FormData):Promise<FormState> {
  const {user,orgIds,supabase}=await getViewer();
  if(!user || !orgIds.length) return {ok:false,message:"Sign in with your company account to request a shipment."};
  const {data:company}=await rpc(supabase,"my_org_id");
  if(company!==org || !orgIds.includes(org)) return {ok:false,message:"Your company changed. Reopen the request."};
  const current=ref ? await resolveFreight(supabase,org,ref) : null;
  if(ref && (!current || JSON.stringify(current)!==JSON.stringify(snapshot) || form.get("mode")!=="sea"))
    return {ok:false,message:"The goods or shipping stage changed. Reopen the request to check the latest details."};
  if(current){
    form.set("source","planned");
    form.set("product",current.product.replace(/\s+/g," ").trim().slice(0,160));
    form.set("qty",String(current.quantity));
  }
  const parsed=parseShipment(form,destinations,needsPostcode);
  if(!parsed.details) return {ok:false,message:parsed.error};
  let seaStage:"estimate"|"dispatch"|undefined;
  if(parsed.details.mode==="sea"){
    seaStage=current?.stage ?? (form.get("stage")==="dispatch" ? "dispatch" : "estimate");
    parsed.details.notes=seaNotes(seaStage,parsed.details.notes,current??undefined);
    if(parsed.details.notes.length>600) return {ok:false,message:"Shorten your notes to leave space for the freight request."};
  }
  const {data,error}=await rpc(supabase,"wh_request_shipment",{p_key:key,p_details:seaStage ? {...parsed.details,sea_stage:seaStage} : parsed.details});
  if(error || !isObj(data) || typeof data.id!=="string" || !/^[a-f0-9-]{36}$/i.test(data.id)){
    const reason=error?.message??"";
    const message=reason.includes("KYC_") ? "Complete business verification before sending your shipment request."
      : /CHECK_STOCK|INACTIVE_CLIENT/.test(reason) ? "That stock is no longer available. Refresh your warehouse and check the quantities."
      : reason.includes("INVALID_") ? "Check the goods and delivery details before sending."
      : "We couldn't confirm receipt. Check Shipment requests before trying again.";
    return {ok:false,message};
  }
  revalidatePath("/requests");
  revalidatePath("/warehouse");
  revalidatePath("/support");
  redirect("/support/"+data.id+"?shipment=received");
}
