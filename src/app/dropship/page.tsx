import { StoreChoices } from "@/components/store-builder/StoreChoices";
import {adminLink} from "@/lib/shopify-links";
import { ShopifyAdminLink } from "@/components/ShopifyAdminLink";
import { ChannelName } from "@/components/ChannelName";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, LoadFailed } from "@/components/catalogue/parts";
import { Card, PageHead, Stat, Table, TwoCol, formatDate } from "@/components/detail";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { humanise, money } from "@/lib/status";
import { isObj, readDsDashboard, readDsChannels } from "@/lib/untyped";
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
import { portalHref } from "@/lib/mother-links";

export const dynamic = "force-dynamic";

export default async function DropshipStorePage() {
  preloadShell();
  const { supabase, user, orgIds } = await getViewer();
  const head = (
    <PageHead
      title="My Stores"
      actions={
        <>
          <ButtonLink href="/dropship/pushed">Listings and issues</ButtonLink>
          <ButtonLink href="/integrations">Shopify setup</ButtonLink>
          <ButtonLink href="/dropshipping" primary>
            Find products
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

  // ds_dashboard is Json (keys confirmed, BRIEF §3c). Orders and listings are read from
  // their tables, which RLS scopes to the organisation (decision in NIGHT-REPORT).
  const [dash, orders, listings, channels, pushes] = await Promise.all([
    rpc(supabase, "ds_dashboard"),
    supabase.from("store_orders").select(STORE_ORDER_COLUMNS).neq("kind","sample").order("created_at", { ascending: false }).limit(20).returns<StoreOrder[]>(),
    supabase.from("dropship_listings").select(LISTING_COLUMNS).order("saved_at", { ascending: false }).limit(50).returns<Listing[]>(),
    rpc(supabase, "ds_channels_page"),
    rpc(supabase, "ds_pushed_list"),
  ]);
  if (dash.error) console.error("[dropship] ds_dashboard failed:", dash.error.message);
  if (orders.error) console.error("[dropship] store_orders failed:", orders.error.message);
  if (listings.error) console.error("[dropship] dropship_listings failed:", listings.error.message);

  const connections = readDsChannels(channels.data).connections.filter(c => c.platform === "shopify");
  const shops=connections.filter(c=>adminLink(c));
  const storeUrl=shops.length===1?adminLink(shops[0]):null;
  const d = readDsDashboard(dash.data);
  const failed = isObj(pushes.data) && Array.isArray(pushes.data.failed)
    ? new Set(pushes.data.failed.map((job, index) =>
        isObj(job) && typeof job.product_id === "string" ? job.product_id : "unknown-" + index
      )).size
    : null;
  const linked = isObj(pushes.data) && Array.isArray(pushes.data.rows) ? pushes.data.rows.length : null;
  const attention = d.attention.filter(a=>a.kind!=="push_failed" || !!failed).map(a=>a.kind==="push_failed"?{...a,count:failed,message:"Products needing review"}:a);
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
      <StoreChoices preview={(process.env.VERCEL_ENV === "preview" || process.env.VERCEL_ENV === "production")} />
      <section id="listing-guide" className="my-4 rounded-2xl border border-line bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Sell with Shopify</h2>
          {storeUrl?<a href={storeUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-navy px-4 py-3 text-sm font-semibold text-white">Review in Shopify ↗</a>:
          <Link className="text-sm font-semibold underline" href="/integrations">{channels.error?"Check connection":shops.length?"Choose store":"Connect Shopify"} →</Link>}
        </div>
        <p className="mt-1 break-words text-sm text-slate-600">{channels.error?"Store status unavailable.":storeUrl?"Connected to "+shops[0].shop:shops.length?"Select the correct store before publishing.":"Connect your store on the Shopify page to publish."}</p>
        <ol className="mt-4 grid grid-cols-2 gap-2 @min-[760px]/workspace:grid-cols-4">
          {[
            ["Choose products","Check landed cost","/dropshipping"],
            ["Import list","Review variants","/dropship/pushed?tab=import"],
            ["Pricing rules","Check margins","/dropship/pushed?tab=pricing"],
            [failed?"Resolve issues":"Linked products",failed?failed+" need review":"Check listing status","/dropship/pushed?tab="+(failed?"issues":"linked")]
          ].map(([label,detail,href],i)=><li key={href}><Link href={href} prefetch={false}
            className="block h-full rounded-xl border border-line bg-slate-50 p-3 hover:border-indigo-400">
            <span className="mb-2 flex justify-between text-xs font-semibold text-indigo-700">0{i+1}<span aria-hidden="true">→</span></span>
            <strong className="block text-sm">{label}</strong><span className="text-xs text-slate-600">{detail}</span></Link></li>)}
        </ol>
        <p className="mt-3 text-xs text-slate-600">In Shopify, review the destination store, choose Draft or Active and confirm the listing. Importing alone does not publish.</p>
      </section>
      <TwoCol
        aside={
          <>
            <Card title="Shopify">
              {channels.error ? <LoadFailed what="Your Shopify stores" /> : connections.length ? (
                <ul className="divide-y divide-blue-100">
                  {connections.map((store,index) => (
                    <li key={index} className="py-3 text-sm">
                      <strong><ChannelName id={store.platform} label={store.platform ? humanise(store.platform) : "Store"}/></strong>
                      <div className="mt-1 break-all text-xs">{store.storeUrl ?? store.shop}</div>
                      <p className="mt-1 text-xs text-slate-600">{store.status ? humanise(store.status) : "Status unavailable"}
                        {store.lastSyncAt && ` · synced ${formatDate(store.lastSyncAt)}`}
                      </p>
                      <ShopifyAdminLink store={store} />
                      {store.lastError && <p className="text-xs text-red-700">{store.lastError}</p>}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm">No stores connected yet.</p>}
              {!connections.length && !channels.error && <div className="mt-2"><ButtonLink href="/integrations">Connect a store</ButtonLink></div>}
            </Card>
            {attention.length > 0 && (
              <Card title="Needs your attention">
                <ul className="space-y-1.5 text-[13px]">
                  {attention.map((a, i) => {
                    const href = portalHref(a.href);
                    const text = `${a.message ?? humanise(a.kind)}${a.count != null ? ` (${a.count})` : ""}`;
                    return <li key={i}>{href ? <Link href={href} className="text-primary">{text}</Link> : <span className="text-heading">{text}</span>}</li>;
                  })}
                </ul>
              </Card>
            )}
            <Card title="Product sourcing">
              <ButtonLink href="/dropship/new">Request dropshipping</ButtonLink>
            </Card>
            <Card title="Private stock">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Stock you bought yourself and we store for you, kept separate from Octopus-owned stock.
              </p>
              <div className="mt-2">
                <Link href="/warehouse" className="text-[12px] font-semibold text-primary">
                  Warehouse stock
                </Link>
              </div>
            </Card>
          </>
        }
      >
        <Link className="mb-3 inline-flex py-2 text-sm font-semibold underline" href="/orders">All orders and samples →</Link>
        {pushes.error && <LoadFailed what="Product links and push issues" />}
        {dash.error && <LoadFailed what="Payment and stock indicators" />}
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Stat label="Linked products" value={linked ?? "—"} />
          <Stat label="Awaiting payment" value={dash.error ? "—" : d.waitingOrders} sub={d.waitingCents != null ? money(d.waitingCents, "USD") : undefined} />
          <Stat label="Low stock" value={dash.error ? "—" : d.low} />
          <Link href="/dropship/pushed" className="rounded-md hover:ring-2 hover:ring-blue-400"><Stat label="Products needing review →" value={failed ?? "—"} /></Link>
        </div>

        <section id="orders" className="scroll-mt-24">
          <h2 className="mb-2 text-[14px] font-[650] text-heading">Recent orders</h2>
          {orders.error ? (
            <LoadFailed what="Your store orders" />
          ) : (orders.data ?? []).length === 0 ? (
            <EmptyState
              title="No store orders yet."
              body="Orders appear here as soon as your store sends them, or when you place one by hand."
              action={{ label: "Shopify setup", href: "/integrations" }}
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
          <h2 className="mb-2 text-[14px] font-[650] text-heading">Saved listings</h2>
          {listings.error ? <LoadFailed what="Saved listings" /> : (listings.data ?? []).length === 0 ? (
            <EmptyState
              title="No listings saved yet."
              body="Pick products from the dropship catalogue and push them to your store."
              action={{ label: "Open the dropship catalogue", href: "/dropshipping" }}
            />
          ) : (
            <Table
              caption="Saved product listings"
              head={[{ label: "Product" }, { label: "Price" }, { label: "Stock sync" }, { label: "Saved" }]}
            >
              {(listings.data ?? []).map((l) => (
                <tr key={l.id}>
                  <td>
                    {l.product_id ? <Link href={`/dropshipping/${encodeURIComponent(l.product_id)}`} className="font-semibold text-primary">{l.title}</Link> : l.title}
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
