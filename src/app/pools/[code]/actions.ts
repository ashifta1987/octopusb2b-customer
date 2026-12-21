"use server";

import {readDelivery} from "@/lib/delivery";
import {submitDelivery} from "@/lib/delivery.server";
import {getViewer} from "@/lib/viewer";
import {revalidatePath} from "next/cache";
import type {FormState} from "@/components/forms";

export type Cost={unit:number;deposit:number;currency:string};
export async function poolCost(pool:string,qty:number):Promise<Cost|null>{
  if(!Number.isSafeInteger(qty)||qty<1) return null;
  const {supabase,user}=await getViewer();
  if(!user)return null;
  const rpc=supabase.rpc.bind(supabase) as unknown as (fn:string,args:object)=>PromiseLike<{data:Cost|null;error:unknown}>;
  const {data,error}=await rpc("customer_pool_cost",{p_pool:pool,p_qty:qty});
  return !error && data && Number.isSafeInteger(data.unit) && data.unit>0 &&
    Number.isSafeInteger(data.deposit) && data.deposit>=0 && data.currency ? data : null;
}

export async function joinPool(_prev: FormState, form: FormData): Promise<FormState> {
  const pool=String(form.get("pool_id")??"");
  const code=String(form.get("code")??"");
  const raw=String(form.get("qty")??"");
  const qty=Number(raw);
  const variant=String(form.get("variant")??"").trim();
  if(!pool || !/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(qty))return {ok:false,message:"Check the quantity."};
  if(!variant || variant.length>120)return {ok:false,message:"Enter a product variant."};
  const address=readDelivery(form);
  if(!address)return {ok:false,message:"Confirm your delivery address first."};
  if(form.get("agree")!=="yes")return {ok:false,message:"Confirm the deposit before joining."};
  const cost=await poolCost(pool,qty);
  if(!cost || JSON.stringify(cost)!==form.get("cost"))return {ok:false,message:"The price or availability changed. Refresh and review your deposit."};
  const {data,error}=await submitDelivery("pool",{pool,qty,variant,cost,org:form.get("org"),confirmed:"yes"},address);
  if(error || !data?.pledge){
    const reason=(error as {message?:string})?.message??"";
    if(reason.includes("MEMBERSHIP_LIMIT"))return {ok:false,message:"Check your Professional or Enterprise allowance under Plan."};
    return {ok:false,message:reason.includes("WALLET_INSUFFICIENT")?"Your available wallet balance is too low for this deposit.":
      reason.includes("ALREADY_PLEDGED")?"You already joined this pool. Refresh to see your commitment.":
      "Could not confirm your commitment. Refresh to check the pool and wallet before retrying."};
  }
  revalidatePath("/pools/"+encodeURIComponent(code));
  revalidatePath("/pools");
  return {ok:true,message:"You joined the pool. Your deposit is in escrow."};
}
