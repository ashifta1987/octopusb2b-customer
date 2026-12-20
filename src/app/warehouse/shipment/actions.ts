"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/forms";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { isObj } from "@/lib/untyped";
import { destinations, needsPostcode } from "@/lib/shipping-parcel";
import { parseShipment } from "@/lib/shipment-request";

export async function requestShipment(key:string, _prev:FormState, form:FormData):Promise<FormState> {
  const {user,orgIds,supabase}=await getViewer();
  if(!user || !orgIds.length) return {ok:false,message:"Sign in with your company account to request a shipment."};
  const parsed=parseShipment(form,destinations,needsPostcode);
  if(!parsed.details) return {ok:false,message:parsed.error};
  const {data,error}=await rpc(supabase,"wh_request_shipment",{p_key:key,p_details:parsed.details});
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
  redirect("/support/"+data.id+"?shipment=received");
}
