import {createClient} from "@supabase/supabase-js";

import {validTheme} from "./theme-bank.ts";
export async function publicDesign(handle:string){
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const {data,error}=await db.rpc("ds_theme_public",{p_handle:handle});
 if(error||(data!==null&&!validTheme(data)))throw Error("Design unavailable");
 return data??undefined;
}
export async function feed(args:{p_handle:string}|{p_key:string}) {
  const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const {data,error}=await db.rpc("ds_site_feed",args);
  if(error) throw new Error("Unavailable");
  if(!data || data.checkoutEnabled!==false || !Array.isArray(data.products)) return null;
  return data;
}
export function json(data:unknown,status=200){
  return Response.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}