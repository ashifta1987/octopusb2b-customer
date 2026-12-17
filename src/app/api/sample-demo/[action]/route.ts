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
    const ticket = (await req.json().catch(() => null))?.ticket;
    if (typeof ticket !== "string" || !/^[a-f0-9-]{36}$/.test(ticket)) return deny();
    const { data, error } = await db.rpc("claim_sample_demo", { ticket });
    return !error && data === true ? Response.json({accepted: true}, {headers}) : deny();
  }
  const action = new URL(req.url).pathname;
  if (!["/api/sample-demo/start", "/api/sample-demo/verify"].includes(action) || req.headers.get("origin") !== "https://app.octopusb2b.com" ||
      user?.id !== "28b1ad94-2d6a-4f9e-b685-421de5789c32" || orgIds.length !== 1 || orgIds[0] !== "cceddf27-e5d9-49a7-b853-f4361fe6cc55") return deny();
  const fail = (code="network") => Response.json({ok:false,code}, {status:502, headers});
  const call = async (op: "embedded" | "verify", body: Record<string,string>) =>
    fetch("https://octopusb2b-payments-git-feature-airwallex-demo-hk-sanford1.vercel.app/api/airwallex/test-launch?sample="+op, {
      method:"POST", headers:{"Content-Type":"application/json","x-vercel-trusted-oidc-idp-token":projectIdentity()}, body:JSON.stringify(body),
      redirect:"manual", cache:"no-store", signal:AbortSignal.timeout(25000)
    });
  try {
    if (action.endsWith("/verify")) {
      const proof = (await req.json())?.proof;
      if (typeof proof !== "string" || proof.length > 320) return deny();
      const res = await call("verify",{proof});
      if (!res.ok) return fail("gateway-"+res.status);
      const j = await res.json();
      if (j.id !== proof.split(".")[0]) return fail();
      return Response.json({confirmed:j.confirmed===true, retry:j.retry===true},{headers});
    }
    const { data, error } = await db.rpc("issue_sample_demo", {});
    if (error || typeof data !== "string") return deny();
    const res = await call("embedded",{ticket:data});
    if (!res.ok) return fail("gateway-"+res.status);
    if (!res.headers.get("content-type")?.includes("application/json")) return fail("gateway-format");
    const {intent_id,client_secret,proof} = await res.json();
    if (!/^int_[a-zA-Z0-9_-]+$/.test(intent_id) || !client_secret || !proof?.startsWith(intent_id+".")) return fail();
    return Response.json({intent_id,client_secret,proof},{headers});
  } catch { return fail(); }
}
