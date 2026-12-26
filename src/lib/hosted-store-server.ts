import { createClient } from "@supabase/supabase-js";
import { readHostedStore, validHandle } from "./hosted-store";

/** Always anonymous: a customer portal cookie must never broaden a public site's projection. */
export async function readPublicStore(handle:string) {
  if (!validHandle(handle)) return null;
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,cache:"no-store"})},
  });
  const {data,error} = await sb.rpc("ds_hosted_store_public",{p_handle:handle});
  return error?null:readHostedStore(data);
}
