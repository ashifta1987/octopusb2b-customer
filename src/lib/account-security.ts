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

/** Preserve the intended page on retry, without copying provider details into the URL. */
export function signInRetry(origin: string, next: string, message: string | null) {
  const url = new URL("/sign-in", origin);
  const reason = !message || /expired|no_code/i.test(message) ? "expired"
    : /code verifier|code challenge|pkce/i.test(message) ? "pkce" : "failed";
  url.searchParams.set("error", reason);
  url.searchParams.set("next", destination(next));
  return url;
}
