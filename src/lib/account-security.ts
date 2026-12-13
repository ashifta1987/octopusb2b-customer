import type {createClient} from "@/lib/supabase/client";
type Snapshot={
 sessions:{current:boolean;device:string;started:string;refreshed:string|null}[];
 history:{started:string;device:string;second_factor:boolean}[];
};
export async function snapshot(client:ReturnType<typeof createClient>,record=false){
  const rpc=client.rpc.bind(client) as unknown as (name:"customer_security_snapshot",args:{record_login:boolean})=>PromiseLike<{data:Snapshot|null;error:unknown}>;
  const {data,error}=await rpc("customer_security_snapshot",{record_login:record});
  return error?null:data;
}
export function destination(raw:string|null){
  return raw && /^\/(?!\/)/.test(raw) && !/[\\\x00-\x1f]/.test(raw) && !raw.startsWith("/verify-account")?raw:"/octo";
}