import { getViewer } from "@/lib/viewer";

/**
 * Places a sample order against a recorded live quote and pays it from the
 * wallet. All pricing is recomputed by the database function from the quote
 * id and service code; the figures the browser showed are never trusted.
 */
type Body = {
  quoteId?: unknown; service?: unknown; variant?: unknown; qty?: unknown; idempotencyKey?: unknown;
  name?: unknown; phone?: unknown; address?: { line1?: unknown; line2?: unknown; city?: unknown; region?: unknown; postalCode?: unknown; country?: unknown } | null;
};
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

export async function POST(request: Request) {
  const { user, orgIds, supabase } = await getViewer();
  if (!user) return Response.json({ ok: false, code: "SIGN_IN" }, { status: 401 });
  if (orgIds.length !== 1) return Response.json({ ok: false, code: "COMPANY", message: "Samples are ordered from a single company account." }, { status: 403 });

  let b: Body;
  try { b = (await request.json()) as Body; } catch { return Response.json({ ok: false, code: "BAD_REQUEST" }, { status: 400 }); }
  const quoteId = uuid(b.quoteId), variant = uuid(b.variant), idem = uuid(b.idempotencyKey);
  const service = str(b.service, 16).toUpperCase();
  const qty = typeof b.qty === "number" && [1, 2, 3].includes(b.qty) ? b.qty : null;
  const a = b.address && typeof b.address === "object" ? b.address : {};
  const address = {
    name: str(b.name, 80), line1: str(a.line1, 120), line2: str(a.line2, 120), city: str(a.city, 80), region: str(a.region, 80),
    postal_code: str(a.postalCode, 20), country: str(a.country, 2).toUpperCase(), phone: str(b.phone, 32),
  };
  if (!quoteId || !variant || !idem || !qty || !/^OCT-[A-Z0-9]{2,6}$/.test(service)) return Response.json({ ok: false, code: "BAD_REQUEST" }, { status: 400 });
  if (!address.name) return Response.json({ ok: false, code: "BUYER_NAME_REQUIRED", message: "Enter the recipient full name." }, { status: 422 });
  if (!address.line1 || !address.city || !/^[A-Z]{2}$/.test(address.country)) return Response.json({ ok: false, code: "ADDRESS_REQUIRED", message: "Enter a street, city and country." }, { status: 422 });

  const db = supabase as unknown as {
    rpc: (name: "create_dropship_sample_order_live", args: Record<string, unknown>) => Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }>;
  };
  const { data, error } = await db.rpc("create_dropship_sample_order_live", {
    p_variant_id: variant, p_qty: qty, p_quote_id: quoteId, p_service_code: service,
    p_buyer_name: address.name, p_buyer_phone: address.phone || null, p_shipping_address: address, p_idempotency_key: idem,
  });
  if (error) {
    const m = error.message || "";
    const code = /KYC|verif/i.test(m) ? "VERIFICATION" : /DROPSHIP_NOT_ENABLED|dropship/i.test(m) ? "DROPSHIP" : "FAILED";
    return Response.json({ ok: false, code, message: code === "VERIFICATION" ? "Verify your company before ordering samples." : code === "DROPSHIP" ? "Dropshipping is not enabled for your company yet." : "The order could not be placed. Nothing was charged." }, { status: 409 });
  }
  if (!data || data.ok !== true) {
    return Response.json({ ok: false, code: String(data?.code ?? "FAILED"), message: String(data?.message ?? "The order could not be placed."), ...data }, { status: 409, headers: { "Cache-Control": "private, no-store" } });
  }
  return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
