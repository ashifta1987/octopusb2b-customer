import { sampleSandboxOnly } from "@/lib/sample-mode";
import { getViewer } from "@/lib/viewer";
import { appOrigin } from "@/lib/hosts";
import { samplePaymentReady, startSampleOnlineCheckout } from "@/lib/sample-pay.server";

/**
 * Places a sample order against a recorded live quote.
 *
 * Two ways to pay, chosen by the merchant at checkout:
 *  - wallet  — the database function debits the wallet and the order is paid
 *              at once (as before).
 *  - online  — the order is created unpaid, then HQ opens a hosted card /
 *              local-transfer checkout for it and we return the redirect.
 *              The provider's webhook marks the order paid.
 *
 * All pricing is recomputed by the database function from the quote id and
 * service code; the figures the browser showed are never trusted.
 */
type Body = {
  expectedTotal?: unknown; quoteId?: unknown; service?: unknown; variant?: unknown; qty?: unknown; idempotencyKey?: unknown; payMode?: unknown;
  name?: unknown; phone?: unknown; address?: { line1?: unknown; line2?: unknown; city?: unknown; region?: unknown; postalCode?: unknown; country?: unknown } | null;
};
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
const noStore = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const { user, orgIds, supabase } = await getViewer();
  if (!user) return Response.json({ ok: false, code: "SIGN_IN" }, { status: 401 });
  if (sampleSandboxOnly) return Response.json(
    { ok: false, code: "SANDBOX_ONLY", message: "Real sample orders and payments are disabled during testing." },
    { status: 409, headers: { "Cache-Control": "private, no-store" } }
  );
  if (orgIds.length !== 1) return Response.json({ ok: false, code: "COMPANY", message: "Samples are ordered from a single company account." }, { status: 403 });

  let b: Body;
  try { b = (await request.json()) as Body; } catch { return Response.json({ ok: false, code: "BAD_REQUEST" }, { status: 400 }); }
  if (!b || (b.payMode!=="wallet" && b.payMode!=="online") || typeof b.expectedTotal!=="number" || !Number.isSafeInteger(b.expectedTotal) || b.expectedTotal<=0)
    return Response.json({ok:false,code:"REVIEW",message:"Refresh checkout and review the total."},{status:409});
  const quoteId = uuid(b.quoteId), variant = uuid(b.variant), idem = uuid(b.idempotencyKey);
  const service = str(b.service, 16).toUpperCase();
  const qty = typeof b.qty === "number" && [1, 2, 3].includes(b.qty) ? b.qty : null;
  const payMode = b.payMode === "online" ? "online" : "wallet";
  const a = b.address && typeof b.address === "object" ? b.address : {};
  const address = {
    expected_total_cents:b.expectedTotal, name: str(b.name, 80), line1: str(a.line1, 120), line2: str(a.line2, 120), city: str(a.city, 80), region: str(a.region, 80),
    postal_code: str(a.postalCode, 20), country: str(a.country, 2).toUpperCase(), phone: str(b.phone, 32),
  };
  if (!quoteId || !variant || !idem || !qty || !/^OCT-[A-Z0-9]{2,6}$/.test(service)) return Response.json({ ok: false, code: "BAD_REQUEST" }, { status: 400 });
  if (!address.name) return Response.json({ ok: false, code: "BUYER_NAME_REQUIRED", message: "Enter the recipient full name." }, { status: 422 });
  if (!address.line1 || !address.city || !/^[A-Z]{2}$/.test(address.country)) return Response.json({ ok: false, code: "ADDRESS_REQUIRED", message: "Enter a street, city and country." }, { status: 422 });

  const db = supabase as unknown as {
    rpc: (name: "create_dropship_sample_order_live", args: Record<string, unknown>) => Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }>;
    auth: { getSession: () => Promise<{ data: { session: { access_token: string } | null } }> };
  };
  // Recheck before creating an unpaid order, including submissions from an older open tab.
  if (payMode === "online" && !(await samplePaymentReady())) {
    return Response.json({ ok: false, code: "ONLINE_UNAVAILABLE", message: "Online payment is unavailable. No new order was placed. Choose your wallet or try again later." }, { status: 503, headers: noStore });
  }
  const token = payMode === "online" ? (await db.auth.getSession()).data.session?.access_token : null;
  if (payMode === "online" && !token) {
    return Response.json({ ok: false, code: "SIGN_IN", message: "Sign in again before placing this order." }, { status: 401, headers: noStore });
  }
  const { data, error } = await db.rpc("create_dropship_sample_order_live", {
    p_variant_id: variant, p_qty: qty, p_quote_id: quoteId, p_service_code: service,
    p_buyer_name: address.name, p_buyer_phone: address.phone || null, p_shipping_address: address, p_idempotency_key: idem,
    p_pay_mode: payMode,
  });
  if (error) {
    const m = error.message || "";
    const code = /KYC|verif/i.test(m) ? "VERIFICATION" : /DROPSHIP_NOT_ENABLED|dropship/i.test(m) ? "DROPSHIP" : "FAILED";
    return Response.json({ ok: false, code, message: code === "VERIFICATION" ? "Verify your company before ordering samples." : code === "DROPSHIP" ? "Dropshipping is not enabled for your company yet." : "The order could not be placed. Nothing was charged." }, { status: 409 });
  }
  if (!data || data.ok !== true) {
    return Response.json({ ok: false, code: String(data?.code ?? "FAILED"), message: String(data?.message ?? "The order could not be placed."), ...data }, { status: 409, headers: noStore });
  }

  // Wallet: paid. Online: the order exists unpaid — or, on a repeat of the
  // same idempotency key, may already be paid — so open (or skip) checkout.
  if (payMode === "wallet" || data.payment_state === "paid") return Response.json(data, { headers: noStore });

  const orderId = String(data.store_order_id);
  // Where the provider sends the merchant back. Production pins the public
  // host; previews use the request's own origin.
  const origin = process.env.VERCEL_ENV === "production" ? appOrigin("customer") : new URL(request.url).origin;
  const site = new URL("/dropship-catalogue/sample/done", origin);
  site.searchParams.set("order", orderId);
  if (!token) return Response.json({ ...data, checkout: { ok: false, code: "session", message: "Sign in again to pay for this order." } }, { headers: noStore });

  const checkout = await startSampleOnlineCheckout(token, orderId, site.toString());
  return Response.json({ ...data, checkout }, { headers: noStore });
}

