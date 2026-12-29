"use server";
import {getViewer} from "@/lib/viewer";

export async function restartStore(revision:number, publishedAt:string|null, confirmation:string, name:string, amount:number){
  const {supabase,user,orgIds}=await getViewer();
  if(!user||orgIds.length!==1||confirmation!=="RESET"||!name.trim()||name.length>60)return false;
  const db=supabase as unknown as {rpc(name:string,args:Record<string,unknown>):Promise<{data:{revision:number}|null;error:unknown}>};
  const {data,error}=await db.rpc("ds_builder_restart",{p_revision:revision,p_published_at:publishedAt,p_confirmation:confirmation,p_name:name,p_count:amount});
  return !error && Number(data?.revision)===revision+1;
}
