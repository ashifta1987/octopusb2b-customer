import {SeaFreight} from "@/components/SeaFreight";
import {orderFreightStage} from "@/lib/sea-freight";
import { SourcingSteps } from "@/components/SourcingSteps";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { orderPreview } from "@/lib/product-previews";
import {documentRows} from "@/lib/issued-documents";
import { Shell } from "@/components/shell/Shell";
import { Chip, ButtonLink, LoadFailed } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, KV, PageHead, Table, TwoCol, formatDate } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { humanise, invoiceState, money, orderStatus, shipmentStatus } from "@/lib/status";
import {
  ORDER_COLUMNS,
  SHIPMENT_COLUMNS,
  type OrderRow,
  type ShipmentRow,
} from "@/lib/types";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { refColumn } from "@/lib/record-ref";

export const dynamic = "force-dynamic";

export default async function OrderPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { supabase, user, orgIds } = await getViewer();

  if (!user)
    return (
      <Shell>
        <PageHead title="Order" />
        <SignInState what="this order" />
      </Shell>
    );
  if (orgIds.length === 0)
    return (
      <Shell>
        <PageHead title="Order" />
        <NoCompanyState what="Orders" />
      </Shell>
    );

  // Org-scoped by RLS: a code from another organisation simply returns nothing.
  const { data, error } = await supabase
    .from("orders")
    .select(ORDER_COLUMNS+", quote_id, rfq_id, pool_id")
    .eq(refColumn(code, "code"), code)
    .limit(1)
    .returns<(OrderRow & {quote_id:string|null;rfq_id:string|null;pool_id:string|null})[]>();

  if (error) {
    console.error("[order] query failed:", error.message);
    return (
      <Shell>
        <PageHead title="Order" />
        <LoadFailed what="This order" />
      </Shell>
    );
  }

  const order = data?.[0];
  if (!order) notFound();
  if (order.code !== code) redirect("/orders/" + encodeURIComponent(order.code));

  const [docs, shipments,history] = await Promise.all([
    documentRows(supabase,order.id),
    supabase
      .from("shipments")
      .select(SHIPMENT_COLUMNS)
      .eq("order_id", order.id)
      .order("created_at", { ascending: false })
      .returns<ShipmentRow[]>(),
    supabase.from("order_events").select("id,title,created_at").eq("order_id",order.id).order("created_at",{ascending:false}).returns<{id:string;title:string;created_at:string}[]>(),
  ]);
  if (docs.error) console.error("[order] documents failed:", docs.error.message);
  if (shipments.error) console.error("[order] shipments failed:", shipments.error.message);

  const freight=orderFreightStage(order,shipments.error?null:shipments.data);
  const st = orderStatus(order.status);
  const itemPreview = await orderPreview(supabase, order.id);
  const owed = Math.max(0, order.total_cents - order.paid_cents);

  return (
    <Shell>
      <Breadcrumb items={[{ label: "Orders", href: "/orders" }, { label: order.code }]} />
      <PageHead
        sourcing title={order.code}
        chips={<Chip tone={st.tone}>{st.label}</Chip>}
        actions={
          <>
            <ButtonLink href={`/orders/${encodeURIComponent(order.code)}/cancel`}>Cancel order</ButtonLink>
            {owed > 0 && (
              <ButtonLink href={`/support/new?payment=${encodeURIComponent(order.code)}`} primary>
                Request payment instructions
              </ButtonLink>
            )}
          </>
        }
      />

      <SourcingSteps current="Order" />
      <TwoCol
        aside={
          <>
            <Card title="Payment summary">
              <KV
                rows={[
                  ["Order total", money(order.total_cents, order.currency)],
                  ["Paid so far", money(order.paid_cents, order.currency)],
                  ["Outstanding total", owed === 0 ? "Nothing" : money(owed, order.currency)],
                  ["Deposit", money(order.deposit_cents, order.currency)],
                  ["Balance due", formatDate(order.balance_due_at) ?? "—"],
                ]}
              />
              {owed > 0 && (
                <p className="mt-3 text-[12px] text-[#6B7280]">
                  The order moves to the next stage once the money clears.
                </p>
              )}
            </Card>
            <SeaFreight kind="order" code={order.code} stage={freight}/>
            <Card title="Shipments">
              {(shipments.data ?? []).length === 0 ? (
                <p className="text-[13px] text-[#6B7280]">No shipment yet. One appears when the goods leave.</p>
              ) : (
                <ul className="space-y-2 text-[13px]">
                  {(shipments.data ?? []).map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2">
                      <Link href={`/shipments/${encodeURIComponent(s.code)}`} className="font-semibold text-primary">
                        {s.code}
                      </Link>
                      <Chip tone={shipmentStatus(s.status).tone}>{shipmentStatus(s.status).label}</Chip>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        }
      >
        <Card>
          <div className="mb-3"><ProductSummary compact title={order.title} image={itemPreview?.image} description={itemPreview?.description} /></div>
          <Facts
            cols={4}
            rows={[
              { label: "Quantity", value: order.quantity.toLocaleString() },
              { label: "Unit price", value: money(order.unit_price_cents, order.currency) },
              { label: "Incoterm", value: order.incoterm },
              { label: "Stage", value: st.label },
              { label: "Placed", value: formatDate(order.created_at) },
              { label: "Delivered", value: formatDate(order.delivered_at) },
            ]}
          />
          <p className="mt-3 text-[12px] text-[#6B7280]">
            Incoterm and lead time are the ones the quoting factory gave on this order. They are not a platform-wide
            default and can differ on your next order.
          </p>
        </Card>

        <Card title="Order activity" aside={<Link href="/pay" className="text-primary">Payments</Link>}>
          {history.error ? <p role="alert">Order history could not be loaded.</p> :
           <ol className="space-y-3 border-l-2 border-line pl-4 text-sm">
             {history.data?.map(event=><li key={event.id}><strong>{event.title}</strong> · {formatDate(event.created_at)}</li>)}
             <li>Order created · {formatDate(order.created_at)}</li>
           </ol>}
        </Card>
        <Card title="Documents" aside={<Link href="/documents" className="text-primary">All documents</Link>}>
          {docs.error ? <LoadFailed what="Documents"/> : (docs.data ?? []).length === 0 ? (
            <p className="text-[13px] text-[#6B7280]">
              No document on this order yet. Proformas and invoices appear here as they are issued.
            </p>
          ) : (
            <Table
              caption="Documents on this order"
              head={[
                { label: "Document" },
                { label: "Type" },
                { label: "State" },
                { label: "Due" },
                { label: "Amount", align: "right" },
              ]}
            >
              {(docs.data ?? []).map((d) => {
                const state = invoiceState(d);
                return (
                  <tr key={d.id}>
                    <td className="font-semibold text-heading"><Link className="text-primary underline" href={"/documents/"+d.id}>{d.number ?? "Open"}</Link></td>
                    <td>{humanise(d.doc_type)}</td>
                    <td>
                      <Chip tone={state.tone}>{state.label}</Chip>
                    </td>
                    <td>{formatDate(d.due_at) ?? "—"}</td>
                    <td className="text-right tabular-nums">{money(d.amount_cents, d.currency)}</td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Card>
      </TwoCol>
    </Shell>
  );
}
