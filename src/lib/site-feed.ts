import {createClient} from "@supabase/supabase-js";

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