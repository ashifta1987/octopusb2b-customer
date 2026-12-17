import { getViewer } from "@/lib/viewer";

/** Payment state of one of the merchant's sample orders (RLS-scoped). */
export async function GET(request: Request) {
  const { user, supabase } = await getViewer();
  if (!user) return Response.json({ ok: false, code: "SIGN_IN" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("order") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ ok: false, code: "BAD_REQUEST" }, { status: 400 });
  const { data, error } = await supabase.from("store_orders")
    .select("id, order_number, kind, payment_state, merchant_status, total_cents, destination_country, cancelled_at")
    .eq("id", id).maybeSingle<{ id: string; order_number: string; kind: string | null; payment_state: string; merchant_status: string; total_cents: number | null; destination_country: string | null; cancelled_at: string | null }>();
  if (error || !data || data.kind !== "sample") return Response.json({ ok: false, code: "NOT_FOUND" }, { status: 404 });
  return Response.json({
    ok: true, id: data.id, orderNumber: data.order_number, paymentState: data.payment_state, merchantStatus: data.merchant_status,
    totalCents: data.total_cents ?? 0, country: data.destination_country, cancelled: !!data.cancelled_at,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
