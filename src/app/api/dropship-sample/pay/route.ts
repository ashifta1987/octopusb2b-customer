import { sampleSandboxOnly } from "@/lib/sample-mode";
import { getViewer } from "@/lib/viewer";
import { appOrigin } from "@/lib/hosts";
import { startSampleOnlineCheckout } from "@/lib/sample-pay.server";

/**
 * (Re)opens the online checkout for an unpaid sample order — used when the
 * merchant left the payment page without paying, or the first handoff failed.
 * HQ returns the same pending checkout for the same order and amount.
 */
export async function POST(request: Request) {
  const { user, orgIds, supabase } = await getViewer();
  if (!user) return Response.json({ ok: false, code: "SIGN_IN" }, { status: 401 });
  if (sampleSandboxOnly) return Response.json(
    { ok: false, code: "SANDBOX_ONLY", message: "Real sample orders and payments are disabled during testing." },
    { status: 409, headers: { "Cache-Control": "private, no-store" } }
  );
  if (orgIds.length !== 1) return Response.json({ ok: false, code: "COMPANY" }, { status: 403 });
  const b = (await request.json().catch(() => ({}))) as { order?: unknown };
  const id = typeof b.order === "string" && /^[0-9a-f-]{36}$/i.test(b.order) ? b.order : null;
  if (!id) return Response.json({ ok: false, code: "BAD_REQUEST" }, { status: 400 });

  const db = supabase as unknown as { auth: { getSession: () => Promise<{ data: { session: { access_token: string } | null } }> } };
  const { data: { session } } = await db.auth.getSession();
  if (!session?.access_token) return Response.json({ ok: false, code: "SIGN_IN" }, { status: 401 });

  const origin = process.env.VERCEL_ENV === "production" ? appOrigin("customer") : new URL(request.url).origin;
  const done = new URL("/dropship-catalogue/sample/done", origin);
  done.searchParams.set("order", id);
  const checkout = await startSampleOnlineCheckout(session.access_token, id, done.toString());
  return Response.json(checkout, { status: checkout.ok ? 200 : 409, headers: { "Cache-Control": "private, no-store" } });
}
