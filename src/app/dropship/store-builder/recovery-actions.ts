"use server";
import {getViewer} from "@/lib/viewer";
import {readDraft} from "@/lib/store-builder";

export async function draftVersions(){
  const {supabase,user,orgIds}=await getViewer();
  if(!user||orgIds.length!==1)return null;
  const db=supabase as unknown as {rpc(name:string):Promise<{data:unknown;error:unknown}>};
  const {data,error}=await db.rpc("ds_builder_snapshots");
  if(error||!Array.isArray(data))return null;
  return data.map(row=>({revision:Number(row.revision),at:String(row.at),draft:readDraft(row.draft)}));
}
