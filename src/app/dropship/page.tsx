import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, LoadFailed } from "@/components/catalogue/parts";
import { Card, KV, PageHead, Stat, Table, TwoCol, formatDate } from "@/components/detail";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { money } from "@/lib/status";
import { readDsDashboard } from "@/lib/untyped";
import {
  LISTING_COLUMNS,
  STORE_ORDER_COLUMNS,
  STORE_ORDER_ITEM_COLUMNS,
  type Listing,
  type StoreOrder,
  type StoreOrderItem,
  storeOrderStatus,
} from "@/lib/storeorders";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function DropshipStorePage() {
  const { supabase, user, orgIds } = await getViewer();
  const head = (
    <PageHead
      title="My dropship store"
      chips={<Chip tone="green">Minimum order 1 pc</Chip>}
      actions={
        <>
          <ButtonLink href="/dropship/new">Request dropshipping</ButtonLink>
          <ButtonLink href="/dropship-catalogue" primary>
            Add products
          </ButtonLink>
        </>
      }
    />
  );
  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        {head}
        {!user ? <SignInState what="your dropship store" /> : <DropshipNoCompanyState />}
      </Shell>
    );
  }

  // ds_dashboard is Json (guessed keys, G1). Orders and listings are read from
  // their tables, which RLS scopes to the organisation (decision in NIGHT-REPORT).
  const [dash, orders, listings] = await Promise.all([
    rpc(supabase, "ds_dashboard"),
    supabase.from("store_orders").select(STORE_ORDER_COLUMNS).order("created_at", { ascending: false }).limit(20).returns<StoreOrder[]>(),
    supabase.from("dropship_listings").select(LISTING_COLUMNS).order("saved_at", { ascending: false }).limit(50).returns<Listing[]>(),
  ]);
  if (dash.error) console.error("[dropship] ds_dashboard failed:", dash.error.message);
  if (orders.error) console.error("[dropship] store_orders failed:", orders.error.message);
  if (listings.error) console.error("[dropship] dropship_listings failed:", listings.error.message);

  const d = readDsDashboard(dash.data);
  const orderIds = (orders.data ?? []).map((o) => o.id);
  const items = orderIds.length
    ? await supabase.from("store_order_items").select(STORE_ORDER_ITEM_COLUMNS).in("store_order_id", orderIds).returns<StoreOrderItem[]>()
    : { data: [] as StoreOrderItem[], error: null };
  const firstItem = new Map<string, StoreOrderItem>();
  const qty = new Map<string, number>();
  for (const it of items.data ?? []) {
    if (!firstItem.has(it.store_order_id)) firstItem.set(it.store_order_id, it);
    qty.set(it.store_order_id, (qty.get(it.store_order_id) ?? 0) + it.qty);
  }

  return (
    <Shell>
      {head}
      <TwoCol
        aside={
          <>
            <Card title="Sales channels">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Connect your store and products, orders and tracking sync both ways.
              </p>
              <div className="mt-2">
                <ButtonLink href="/integrations">My sales channels</ButtonLink>
              </div>
            </Card>
            <Card title="Private stock">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Stock you bought yourself and we store for you, kept separate from Octopus-owned stock.
              </p>
              <div className="mt-2">
                <KV rows={[["Your units stored", d.privateUnits != null ? d.privateUnits.toLocaleString() : "—"]]} />
              </div>
              <div className="mt-2">
                <Link href="/warehouse" className="text-[12px] font-semibold text-primary">
                  My stock (3PL)
                </Link>
              </div>
            </Card>
          </>
        }
      >
        <div className="grid grid-cols-4 gap-3">
          <Stat label="Products live" value={d.productsLive ?? listings.data?.length ?? "—"} />
          <Stat label="Orders today" value={d.ordersToday} />
          <Stat label="Awaiting dispatch" value={d.awaitingDispatch} />
          <Stat label="Low stock" value={d.lowStock} />
        </div>

        <section>
          <h2 className="mb-2 text-[14px] font-[650] text-heading">Orders from your store</h2>
          {orders.error ? (
            <LoadFailed what="Your store orders" />
          ) : (orders.data ?? []).length === 0 ? (
            <EmptyState
              title="No store orders yet."
              body="Orders appear here as soon as your store sends them, or when you place one by hand."
              action={{ label: "Connect a channel", href: "/integrations" }}
            />
          ) : (
            <Table
              caption="Dropship orders from your store"
              head={[
                { label: "Store order" },
                { label: "Product" },
                { label: "Qty", align: "right" },
                { label: "Ship to" },
                { label: "Status" },
                { label: "Your cost", align: "right" },
              ]}
            >
              {(orders.data ?? []).map((o) => {
                const st = storeOrderStatus(o.merchant_status);
                const it = firstItem.get(o.id);
                return (
                  <tr key={o.id}>
                    <td>
                      <Link href={`/dropship/orders/${encodeURIComponent(o.order_number)}`} className="font-semibold text-primary">
                        {o.external_order_name ?? o.order_number}
                      </Link>
                    </td>
                    <td className="max-w-[240px] truncate">{it?.title_snapshot ?? "—"}</td>
                    <td className="text-right tabular-nums">{qty.get(o.id) ?? "—"}</td>
                    <td>{o.destination_country}</td>
                    <td>
                      <Chip tone={st.tone}>{st.label}</Chip>
                    </td>
                    <td className="text-right tabular-nums">{money(o.total_cents, "USD")}</td>
                  </tr>
                );
              })}
            </Table>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-[14px] font-[650] text-heading">Products on your store</h2>
          {(listings.data ?? []).length === 0 ? (
            <EmptyState
              title="Nothing pushed to your store yet."
              body="Pick products from the dropship catalogue and push them to your store."
              action={{ label: "Open the dropship catalogue", href: "/dropship-catalogue" }}
            />
          ) : (
            <Table
              caption="Products pushed to your store"
              head={[{ label: "Product" }, { label: "Price" }, { label: "Stock sync" }, { label: "Saved" }]}
            >
              {(listings.data ?? []).map((l) => (
                <tr key={l.id}>
                  <td>
                    <Link href={`/dropship-catalogue/${l.product_id}`} className="font-semibold text-primary">
                      {l.title}
                    </Link>
                  </td>
                  <td>{l.sync_price ? "Follows your pricing rule" : "Fixed"}</td>
                  <td>{l.sync_stock ? "On" : "Off"}</td>
                  <td>{formatDate(l.saved_at) ?? "—"}</td>
                </tr>
              ))}
            </Table>
          )}
          <p className="mt-2 text-[12px] text-[#6B7280]">
            Your cost is goods only, ex-warehouse. Shipping is added per order by the route the buyer picks.
          </p>
        </section>
      </TwoCol>
    </Shell>
  );
}
