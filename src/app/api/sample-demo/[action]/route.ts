import { getViewer } from "@/lib/viewer";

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
  if (new URL(req.url).pathname !== "/api/sample-demo/start" || req.headers.get("origin") !== "https://app.octopusb2b.com" ||
      user?.id !== "28b1ad94-2d6a-4f9e-b685-421de5789c32" || orgIds.length !== 1 || orgIds[0] !== "cceddf27-e5d9-49a7-b853-f4361fe6cc55") return deny();
  const { data, error } = await db.rpc("issue_sample_demo", {});
  if (error || typeof data !== "string" || !/^[a-f0-9-]{36}$/.test(data)) {
    return new Response("Test unavailable. Check your account and sample order status.", {status:409,headers});
  }
  return new Response(null,{status:303,headers:{...headers,Location:"https://octopusb2b-payments-git-feature-airwallex-demo-hk-sanford1.vercel.app/api/airwallex/test-launch?sample=open#"+data}});
}
