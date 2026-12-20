import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { orderPreview } from "@/lib/product-previews";
import { Shell } from "@/components/shell/Shell";
import { Breadcrumb, Card, PageHead } from "@/components/detail";
import { ActionForm, Field, area } from "@/components/forms";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { ORDER_COLUMNS, type OrderRow } from "@/lib/types";
import { money, orderStatus } from "@/lib/status";
import { requestOrderCancellation } from "./actions";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function CancelOrderPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const order_code = code;
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [
    { label: "Orders", href: "/orders" },
    { label: order_code, href: `/orders/${encodeURIComponent(order_code)}` },
    { label: "Cancel" },
  ];

  if (!user || orgIds.length === 0)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Cancel an order" />
        {!user ? <SignInState what="this order" /> : <NoCompanyState what="Orders" />}
      </Shell>
    );

  const { data } = await supabase
    .from("orders")
    .select(ORDER_COLUMNS)
    .eq("code", order_code)
    .limit(1)
    .returns<OrderRow[]>();
  const order = data?.[0];
  if (!order) notFound();

  const itemPreview = await orderPreview(supabase, order.id);
  const paid = order.paid_cents > 0;

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title={`Cancel ${order.code}`} />
      <div className="mt-4 max-w-[760px] flex flex-col gap-4">
        <Card>
          <div className="mb-3"><ProductSummary compact title={order.title} image={itemPreview?.image} description={itemPreview?.description} /></div>
          <p className="text-[13px] text-[#374151]">
            This order is at <strong>{orderStatus(order.status).label}</strong>, for{" "}
            {order.quantity.toLocaleString()} units at {money(order.total_cents, order.currency)}.
          </p>
          <p className="mt-2 text-[13px] text-[#6B7280]">
            Cancelling a sourcing order is not automatic. The factory may already have bought materials or started
            production, so Octopus checks with them and comes back to you with what is possible and what it costs.
            Nothing is cancelled by sending this.
          </p>
          {paid && (
            <p className="mt-2 rounded-card border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[12px] text-[#854D0E]">
              You have paid {money(order.paid_cents, order.currency)} on this order. Any money coming back is agreed as
              part of the cancellation and returned to your wallet.
            </p>
          )}
        </Card>

        <Card title="Why are you cancelling?">
          <ActionForm
            action={requestOrderCancellation.bind(null, order.code)}
            submit="Send cancellation request"
            done={<p className="text-[13px] text-heading">Your request is with the team.</p>}
          >
            <Field label="Reason" help="The more detail, the faster the factory can answer.">
              <textarea name="reason" rows={5} className={area} required minLength={10} />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </Shell>
  );
}
