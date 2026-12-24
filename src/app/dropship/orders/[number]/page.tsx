import { CountryText } from "@/components/country";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { historyPhotos } from "@/lib/product-previews";
import {PurchaseGate} from "@/components/PurchaseControls";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, LoadFailed } from "@/components/catalogue/parts";
import { Breadcrumb, Card, KV, Muted, PageHead, Table, TwoCol, formatDate } from "@/components/detail";
import { ActionForm, area } from "@/components/forms";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { humanise, money } from "@/lib/status";
import { isObj, pickStr, readDsOrderEvents } from "@/lib/untyped";
import {
  STORE_ORDER_COLUMNS,
  STORE_ORDER_ITEM_COLUMNS,
  type StoreOrder,
  type StoreOrderItem,
  storeOrderStatus,
} from "@/lib/storeorders";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { refColumn } from "@/lib/record-ref";
import { cancelDropshipOrder } from "./actions";

export const dynamic = "force-dynamic";

function when(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * store_orders.shipping_address is Json. BRIEF §3d: store_orders has no rows
 * yet; ds_order_intake_core names only `name`, `phone` and `country` — the rest
 * comes from the channel payload and is unknowable until a real order exists.
 * Rendered defensively: a missing key is simply not shown.
 */
function address(json: StoreOrder["shipping_address"]) {
  if (!isObj(json)) return { name: null, phone: null, country: null, lines: [] as string[] };
  return {
    name: pickStr(json, ["name"]),
    phone: pickStr(json, ["phone"]),
    country: pickStr(json, ["country"]),
    // Not confirmed — best effort only:
    lines: [
      pickStr(json, ["line1", "address1", "address_line1", "street"]),
      pickStr(json, ["line2", "address2", "address_line2"]),
      [pickStr(json, ["city"]), pickStr(json, ["region", "state", "province"]), pickStr(json, ["postal_code", "zip", "postcode"])]
        .filter(Boolean)
        .join(", "),
    ].filter((x): x is string => Boolean(x)),
  };
}

export default async function DropshipOrderPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const orderNumber = decodeURIComponent(number);
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "My dropship store", href: "/dropship" }, { label: orderNumber }];

  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title={`Order ${orderNumber}`} />
        {!user ? <SignInState what="this order" /> : <DropshipNoCompanyState />}
      </Shell>
    );
  }

  const { data: o, error } = await supabase
    .from("store_orders")
    .select(STORE_ORDER_COLUMNS)
    .eq(refColumn(orderNumber, "order_number"), orderNumber)
    .maybeSingle()
    .returns<StoreOrder | null>();
  if (error) {
    console.error("[dropship-order] store_orders failed:", error.message);
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title={`Order ${orderNumber}`} />
        <LoadFailed what="This order" />
      </Shell>
    );
  }
  if (!o) notFound();
  if (o.order_number && o.order_number !== orderNumber) redirect("/dropship/orders/" + encodeURIComponent(o.order_number));

  const [items, events] = await Promise.all([
    supabase.from("store_order_items").select(STORE_ORDER_ITEM_COLUMNS).eq("store_order_id", o.id).returns<StoreOrderItem[]>(),
    rpc(supabase, "ds_order_detail_events", { p_so: o.id }),
  ]);
  if (items.error) console.error("[dropship-order] store_order_items failed:", items.error.message);
  if (events.error) console.error("[dropship-order] ds_order_detail_events failed:", events.error.message);

  const st = storeOrderStatus(o.merchant_status);
  const timeline = readDsOrderEvents(events.data);
  const lines = items.data ?? [];
  const photos = await historyPhotos(supabase, lines.map(l => l.product_id), true);
  const buyerPaid = lines.every((l) => l.buyer_unit_price_cents != null)
    ? lines.reduce((s, l) => s + (l.buyer_unit_price_cents ?? 0) * l.qty, 0)
    : null;
  // BRIEF §3d: Cancel is offered on every live order; ds_order_cancel decides
  // and its refusal is shown. Only an already-cancelled order hides it.
  const cancellable = !o.cancelled_at;
  const addr = address(o.shipping_address);

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead
        title={`Order ${o.external_order_name ?? o.order_number}`}
        chips={
          <>
            <Chip tone={st.tone}>{st.label}</Chip>
            {o.shipping_method && <Chip tone="grey">{`${humanise(o.shipping_method)}, ${o.destination_country}`}</Chip>}
          </>
        }
        actions={<ButtonLink href="/dropship">Back</ButtonLink>}
      />
      <PurchaseGate kind="dropship" id={o.id}/>
      <TwoCol
        aside={
          <>
            <Card title="This order">
              <KV
                rows={[
                  ["Store order", o.external_order_name ?? "—"],
                  ["Octopus ref", o.order_number],
                  ["Received", when(o.created_at)],
                  ["Channel", humanise(o.channel)],
                  ["Incoterm", o.incoterm],
                  ["Charged to wallet", money(o.total_cents, "USD")],
                ]}
              />
            </Card>
            {buyerPaid != null && (
              <Card title="Your margin">
                <KV
                  rows={[
                    ["Buyer paid you", money(buyerPaid, o.buyer_currency)],
                    ["Cost to you", money(o.total_cents, "USD")],
                  ]}
                />
                <p className="mt-2 text-[12px] leading-5 text-[#6B7280]">
                  Your buyer paid this on your store. We hold the figure because customs needs the declared value on the
                  label. It is not used to set your prices.
                </p>
              </Card>
            )}
          </>
        }
      >
        <Card title="Where it is">
          {timeline.length === 0 ? (
            <Muted>No events yet. They appear as the warehouse picks, packs and hands over the parcel.</Muted>
          ) : (
            <ol className="relative ml-1 border-l border-[#C9D6EE]">
              {timeline.map((e, i) => (
                <li key={i} className="relative pb-3 pl-5 last:pb-0">
                  <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                  <div className="text-[13px] text-heading">{e.title ?? (e.kind ? humanise(e.kind) : "Update")}</div>
                  {(e.body || e.amountCents != null) && (
                    <div className="text-[11px] text-[#6B7280]">
                      {e.body}
                      {e.amountCents != null && `${e.body ? " · " : ""}${money(e.amountCents, "USD")}`}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card title="Items">
          <div className="order-lines">
          <Table
            caption="Items on this order"
            head={[{ label: "Product" }, { label: "Qty", align: "right" }, { label: "Unit", align: "right" }, { label: "Line", align: "right" }]}
          >
            {lines.map((l) => (
              <tr key={l.id}>
                <td>
                  <div className="min-w-44"><ProductSummary compact title={l.title_snapshot} image={photos.get(l.product_id ?? "")} href={l.product_id ? `/dropshipping/${encodeURIComponent(l.product_id)}` : undefined} /></div>
                  <div className="text-[11px] text-[#6B7280]">
                    {l.model_no}
                    {l.variant_label && ` · ${l.variant_label}`}
                  </div>
                </td>
                <td className="text-right tabular-nums"><span className="block text-xs text-slate-600 md:hidden">Qty</span>{l.qty}</td>
                <td className="text-right tabular-nums"><span className="block text-xs text-slate-600 md:hidden">Unit</span>{money(l.unit_product_cents, "USD")}</td>
                <td className="text-right tabular-nums"><span className="block text-xs text-slate-600 md:hidden">Line</span>{money(l.line_product_cents, "USD")}</td>
              </tr>
            ))}
          </Table>
          </div>
          <div className="mt-3">
            <KV
              rows={[
                ["Processing", money(o.processing_cents, "USD")],
                ["Shipping", money(o.shipping_cents, "USD")],
                ["Duty and import tax", "paid by the shipping partner, in the shipping price"],
                ["Charged to your wallet", money(o.total_cents, "USD")],
              ]}
            />
          </div>
        </Card>

        <Card title="Ship to">
          <div className="grid grid-cols-2 gap-4 text-[13px]">
            <div>
              <div className="text-[11px] text-[#6B7280]">Buyer</div>
              <div className="font-semibold text-heading">{o.buyer_name || addr.name || "—"}</div>
              {addr.lines.map((l) => (
                <div key={l} className="text-[#374151]">
                  {l}
                </div>
              ))}
              <div className="text-[#374151]"><CountryText value={o.destination_country || addr.country || "—"}/></div>
              {addr.phone && <div className="text-[#374151]">{addr.phone}</div>}
            </div>
            <div>
              <div className="text-[11px] text-[#6B7280]">From your store</div>
              <div className="text-[#374151]">
                {o.external_order_name ?? o.order_number} · placed {formatDate(o.created_at)}
              </div>
              <div className="text-[12px] text-[#6B7280]">Paid on your store, not through Octopus.</div>
            </div>
          </div>
          <p className="mt-3 text-[12px] text-[#6B7280]">
            Nothing in the parcel names Octopus or the factory. The label, documents and tracking page read Octopus
            Logistics.
          </p>
        </Card>

        <Card title="Something wrong with this one?">
          <p className="mb-3 text-[12px] text-[#6B7280]">
            Parcel lost or arrived damaged?{" "}
            <Link
              href={`/dropship/orders/${encodeURIComponent(o.order_number)}/claim`}
              className="font-semibold text-primary"
            >
              Raise a claim
            </Link>{" "}
            — the money stays with Octopus until it is decided.
          </p>
          {cancellable ? (
            <>
              <p className="mb-3 text-[12px] text-[#6B7280]">
                Before dispatch it can usually still be stopped. If the warehouse has already started, you will be told, and it
                becomes a claim.
              </p>
              <ActionForm action={cancelDropshipOrder} submit="Cancel this order">
                <input type="hidden" name="id" value={o.id} />
                <input type="hidden" name="number" value={o.order_number} />
                <textarea name="reason" rows={2} placeholder="Reason (optional)" className={area} />
                <label className="mt-2 flex items-center gap-2 text-[12px] text-[#374151]">
                  <input type="checkbox" name="confirm" value="yes" /> Cancel order {o.order_number}
                </label>
              </ActionForm>
            </>
          ) : (
            <p className="text-[12px] text-[#6B7280]">
              This order is cancelled.{" "}
              <Link href={`/support/new?store_order=${encodeURIComponent(o.order_number)}`} className="font-semibold text-primary">
                Ask Support
              </Link>
            </p>
          )}
        </Card>
      </TwoCol>
    </Shell>
  );
}
