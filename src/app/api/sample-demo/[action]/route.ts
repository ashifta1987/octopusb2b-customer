import { getViewer } from "@/lib/viewer";

// Resolve per invocation from the Vercel function context. Never accept a browser token.
function projectIdentity(): string {
  const key = Symbol.for("@vercel/request-context");
  const runtime = globalThis as typeof globalThis & {
    [key]?: { get?: () => { headers?: Record<string,string> } | undefined };
  };
  const identity = runtime[key]?.get?.()?.headers?.["x-vercel-oidc-token"] ?? process.env.VERCEL_OIDC_TOKEN;
  if (!identity) throw new Error("Project identity unavailable");
  return identity;
}

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const deny = () => Response.json({ accepted: false }, { status: 403, headers });

export async function POST(req: Request) {
  if (process.env.VERCEL_ENV !== "production" || req.headers.get("host") !== "app.octopusb2b.com") return deny();
  const { supabase, user, orgIds } = await getViewer();
  const db = supabase as unknown as {
    rpc(name: string, args: Record<string, string>): Promise<{data: unknown; error: unknown}>;
  };
  if (new URL(req.url).pathname === "/api/sample-demo/claim") {
    if (user || req.headers.get("content-type") !== "application/json") return deny();
    const input = await req.json().catch(() => null);
    const ticket = input?.ticket;
    if (typeof ticket !== "string" || !/^[a-f0-9-]{36}$/.test(ticket)) return deny();
    if (input.basket === true) {
      const {data,error}=await db.rpc("claim_sample_sandbox",{p_ticket:ticket});
      return !error && data ? Response.json(data,{headers}) : deny();
    }
    const { data, error } = await db.rpc("claim_sample_demo", { ticket });
    return !error && data === true ? Response.json({accepted: true}, {headers}) : deny();
  }
  const action = new URL(req.url).pathname;
  if (!["/api/sample-demo/start", "/api/sample-demo/resume", "/api/sample-demo/verify"].includes(action) || req.headers.get("origin") !== "https://app.octopusb2b.com" ||
      !user || orgIds.length !== 1) return deny();
  const fail = (code="network") => Response.json({ok:false,code}, {status:502, headers});
  const call = async (op: "basket" | "receipt", body: Record<string,string | boolean>) =>
    fetch("https://octopusb2b-payments-git-feature-airwallex-demo-hk-sanford1.vercel.app/api/airwallex/test-launch?sample="+op, {
      method:"POST", headers:{"Content-Type":"application/json","x-vercel-trusted-oidc-idp-token":projectIdentity()}, body:JSON.stringify(body),
      redirect:"manual", cache:"no-store", signal:AbortSignal.timeout(25000)
    });
  try {
    if (action.endsWith("/verify")) {
      const {proof,total}=await req.json();
      if (typeof proof !== "string" || proof.length > 320) return deny();
      const ref = proof.split(".")[1];
      if (!ref || !/^[a-f0-9-]{36}$/.test(ref)) return deny();
      const access = await db.rpc("sample_sandbox_access", { p_ref: ref });
      if (access.error || access.data !== true) return deny();
      const res = await call("receipt",{proof});
      if (!res.ok) return fail("gateway-"+res.status);
      const j = await res.json();
      if (j.id !== proof.split(".")[0] || j.amount!==total || j.ref!==proof.split(".")[1]) return fail();
      return Response.json({confirmed:j.confirmed===true, retry:j.retry===true,cancelled:j.cancelled===true,ref:j.ref,amount:j.amount},{headers});
    }
    const b=await req.json();
    if (action.endsWith("/start") && b.deliveryConfirmed !== true) return deny();
    if (!Number.isSafeInteger(b.total) || !Number.isSafeInteger(b.qty) || ![b.quoteId,b.variant,b.attempt].every(x=>typeof x==="string" && /^[a-f0-9-]{36}$/.test(x))) return deny();
    const {data,error}=await (supabase as unknown as {rpc:(name:string,args:Record<string,unknown>)=>Promise<{
      data:{ticket:string;ref:string;amount:number}|null;error:unknown}>}).rpc("start_sample_sandbox",{
      p_attempt:b.attempt,p_variant:b.variant,p_qty:b.qty,p_quote:b.quoteId,p_country:b.country,p_postcode:b.postcode,p_service:b.service,p_total:b.total
    });
    if (error || !data || data.amount!==b.total) return deny();
    const lookupOnly=action.endsWith("/resume");
    const res=await call("basket",{ticket:data.ticket,lookupOnly});
    if (!res.ok) return fail("gateway-"+res.status);
    if (!res.headers.get("content-type")?.includes("application/json")) return fail("gateway-format");
    const {intent_id,client_secret,proof,amount,ref,confirmed,cancelled,retry,found}=await res.json();
    if (amount!==data.amount || ref!==data.ref) return fail();
    if (lookupOnly && found===false) return Response.json({found:false,amount,ref},{headers});
    if (typeof intent_id!=="string" || !/^int_[a-zA-Z0-9_-]+$/.test(intent_id)) return fail();
    const status = {found:true,amount,ref,confirmed:confirmed===true,cancelled:cancelled===true,retry:retry===true};
    if (lookupOnly || confirmed===true || cancelled===true || retry===false) return Response.json(status,{headers});
    if (typeof client_secret!=="string" || !client_secret.trim() || typeof proof!=="string" ||
        !proof.startsWith(intent_id+"."+ref+"."+amount+".")) return fail();
    return Response.json({...status,retry:true,intent_id,client_secret,proof},{headers});
  } catch { return fail(); }
}
