"use server";
import {getViewer} from "@/lib/viewer";
import {rpc} from "@/lib/rpc";
import {isObj} from "@/lib/untyped";
import {revalidatePath} from "next/cache";

export async function addImport(_state:string,form:FormData){
  const id=String(form.get("product")||"");
  const {user,orgIds,supabase}=await getViewer();
  if(!user||orgIds.length!==1||!/^[a-f0-9-]{36}$/i.test(id))return "access";
  const {data,error}=await rpc(supabase,"ds_import_add",{p_product_ids:[id]});
  if(error||!isObj(data)||data.ok!==true)return "access";
  revalidatePath("/dropship/pushed");
  return data.added===1?"added":"check";
}
