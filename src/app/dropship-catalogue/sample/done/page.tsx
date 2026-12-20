import { CommerceSteps } from "@/components/CommerceSteps";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { requestPreview } from "@/lib/product-previews";
import { Shell } from "@/components/shell/Shell";
import { Breadcrumb } from "@/components/detail";
import { getViewer } from "@/lib/viewer";
import { samplePaymentReady } from "@/lib/sample-pay.server";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { SampleDone } from "./client";

export const metadata: Metadata = { title: "Sample order · Octopus B2B" };

/**
 * Where the payment provider sends the merchant back after an online sample
 * payment. The webhook, not this page, marks the order paid — so the page
 * shows the order's state and keeps checking for a minute while it settles.
 */
export default async function SampleDonePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const id = typeof sp.order === "string" && /^[0-9a-f-]{36}$/i.test(sp.order) ? sp.order : "";
  const { user, supabase } = await getViewer();
  if (!user) redirect("/sign-in?next=" + encodeURIComponent(`/dropship-catalogue/sample/done?order=${id}`));

  const { data } = id
    ? await supabase.from("store_orders")
        .select("id, order_number, kind, payment_state, merchant_status, total_cents, destination_country, cancelled_at, created_at")
        .eq("id", id)
        .maybeSingle<{ id: string; order_number: string; kind: string | null; payment_state: string; merchant_status: string; total_cents: number | null; destination_country: string | null; cancelled_at: string | null; created_at: string }>()
    : { data: null };
  const order = data && data.kind === "sample" ? data : null;
  const item = order ? (await supabase.from("store_order_items").select("product_id,title_snapshot,variant_label,qty")
    .eq("store_order_id", order.id).limit(1).maybeSingle<{ product_id: string; title_snapshot: string; variant_label: string | null; qty: number }>()).data : null;
  const preview = await requestPreview(supabase, item?.product_id);
  const onlinePayments = order?.payment_state === "unpaid" && !order.cancelled_at && await samplePaymentReady();

  return (
    <Shell>
      <Breadcrumb items={[{ label: "Dropship catalogue", href: "/dropshipping" }, { label: "Sample order" }]} />
      <div className="customer-title flex flex-col !items-start gap-1">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-primary">Sample order</div>
        <h1 className="text-heading">{order ? order.order_number : "Order not found"}</h1>
      </div>
      <CommerceSteps journey="dropshipping" current={2} />
      {item && <div className="mt-4"><ProductSummary title={item.title_snapshot} image={preview?.image}>
        <span>Qty {item.qty}</span><span>{item.variant_label}</span>
      </ProductSummary></div>}
      <div className="mt-4">
        {order ? (
          <SampleDone
            onlinePayments={onlinePayments}
            id={order.id}
            orderNumber={order.order_number}
            paymentState={order.payment_state}
            totalCents={order.total_cents ?? 0}
            cancelled={!!order.cancelled_at}
            country={order.destination_country}
          />
        ) : (
          <section className="rounded-card border border-line bg-white p-5 text-[13px] text-heading">
            We could not find that sample order on your account. Your orders are listed under <a href="/orders" className="font-semibold text-primary">Orders</a>.
          </section>
        )}
      </div>
    </Shell>
  );
}
