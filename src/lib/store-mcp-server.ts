import "server-only";
import { createClient as db } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { issuer, type View } from "./store-mcp";

export function live(req:Request){
  return process.env.VERCEL_ENV==="production" && new URL(req.url).origin===issuer &&
    process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"")==="https://qrawnqpxvtjmgncxmffu.supabase.co";
}
export function json(data:unknown,status=200,headers:Record<string,string>={}){
  return Response.json(data,{status,headers:{"Cache-Control":"private, no-store",...headers}});
}
// Never forward an MCP bearer as a Supabase JWT or use the browser's cookies for tool calls.
export function anonymous(){
  return db(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
  });
}
export async function consent(action:"review_catalogue"|"review"|"approve"|"revoke",challenge?:string){
  const sb=await createClient();
  const {data:{user}}=await sb.auth.getUser();
  if(!user)return null;
  const api=sb as unknown as {rpc:(name:string,args:object)=>Promise<{data:(View & {code?:string;revoked?:boolean})|null,error:unknown}>};
  const {data,error}=await api.rpc("store_mcp_consent",{p_action:action==="approve" ? "approve_catalogue" : action,p_challenge:challenge??null});
  return error?null:data;
}
