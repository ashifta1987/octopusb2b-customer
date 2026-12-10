import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, LoadFailed, buttonClass, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, Muted, PlainText, Table, usdCents } from "@/components/detail";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { readDropshipProduct, readProductStats } from "@/lib/dropship";
import { MarginPreview, PushButton } from "./client";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

// The backend returns ISO-2 codes only. Intl is built in, so no lookup table to maintain.
const regionNames =
  typeof Intl !== "undefined" && "DisplayNames" in Intl
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

function countryName(code: string): string | null {
  if (!/^[A-Za-z]{2}$/.test(code)) return null;
  try {
    const name = regionNames?.of(code.toUpperCase());
    return name && name.toUpperCase() !== code.toUpperCase() ? name : null;
  } catch {
    return null;
  }
}

export default async function DropshipProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ product_id: string }>;
  searchParams: Promise<Search>;
}) {
  const { product_id } = await params;
  const id = decodeURIComponent(product_id);
  const sp = await searchParams;

  const { supabase, user, orgIds } = await getViewer();

  const crumbs = [{ label: "Dropship catalogue", href: "/dropship-catalogue" }];

  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        <Breadcrumb items={[...crumbs, { label: "Product" }]} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">Dropship product</h1>
        {!user ? <SignInState what="dropship stock, routes and landed prices" /> : <DropshipNoCompanyState />}
      </Shell>
    );
  }

  const { data: countries, error: cErr } = await rpc(supabase, "get_dropship_countries");
  if (cErr) console.error("[dropship-product] get_dropship_countries failed:", cErr.message);
  const served = (countries ?? []).filter((c) => c.has_active_routes);
  const wanted = firstParam(sp.country);
  const country = served.find((c) => c.country === wanted)?.country ?? served[0]?.country;

  const { data, error } = country
    ? await rpc(supabase, "get_dropship_product", { p_country: country, p_product_id: id })
    : { data: null, error: null };
  if (error) console.error("[dropship-product] get_dropship_product failed:", error.message);

  const p = readDropshipProduct(data);

  // Listing state, 30-day sales and recent orders. Never block the page on it.
  const { data: statsRaw, error: sErr } = await rpc(supabase, "get_dropship_product_stats", {
    p_product_id: id,
  });
  if (sErr) console.error("[dropship-product] get_dropship_product_stats failed:", sErr.message);
  const stats = readProductStats(statsRaw);

  if (error || cErr || !country || !p) {
    return (
      <Shell>
        <Breadcrumb items={[...crumbs, { label: "Product" }]} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">Dropship product</h1>
        <LoadFailed what="This product" />
      </Shell>
    );
  }

  const onHand = p.variants.reduce<number | null>((sum, v) => (v.stock == null ? sum : (sum ?? 0) + v.stock), null);

  // Every destination the merchant can reach, not just the one in the picker.
  const routeRows = p.allRoutes.length > 0 ? p.allRoutes : p.routes;

  // Goods price is the per-piece product cost inside the quote; it is the same on every lane.
  const price = [
    ...routeRows.map((r) => r.productCents),
    ...p.variants.map((v) => v.priceCents),
  ].filter((n): n is number => n != null);
  const unitCents = price.length ? Math.min(...price) : null;

  const landed = routeRows
    .filter((r): r is typeof r & { landedCents: number } => r.landedCents != null)
    .map((r) => ({ country: r.country, landedCents: r.landedCents }));
  const restricted = [
    p.hasBattery != null ? `Battery, ${p.hasBattery ? "yes" : "no"}` : null,
    p.hasLiquid != null ? `Liquid, ${p.hasLiquid ? "yes" : "no"}` : null,
    p.hasMagnet != null ? `Magnet, ${p.hasMagnet ? "yes" : "no"}` : null,
    p.hasPowder != null ? `Powder, ${p.hasPowder ? "yes" : "no"}` : null,
  ].filter((x): x is string => Boolean(x));

  // Days of cover, only once there is a real 30-day run rate to divide by.
  const perDay = stats && stats.sold30dQty > 0 ? stats.sold30dQty / 30 : 0;
  const daysCover = perDay > 0 && onHand != null ? Math.floor(onHand / perDay) : null;
  const retail =
    stats?.retailPriceMinor != null
      ? `${stats.storeCurrency ?? "US$"} ${(stats.retailPriceMinor / 100).toFixed(2)}`
      : null;
  const img = p.images.find((u) => /^https:\/\//.test(u));
  const title = p.title ?? "Dropship product";

  return (
    <Shell>
      <Breadcrumb items={[...crumbs, { label: title }]} />

      <div className="flex flex-wrap items-start gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">{title}</h1>
        {stats?.listed && <Chip tone="green">Live on your store</Chip>}
        <Chip tone="grey">Octopus stock</Chip>
        <div className="grow" />
        <ButtonLink href="/dropship-catalogue">Back</ButtonLink>
        <PushButton productId={id} />
      </div>

      {/* Narrower left rail: the routes table now carries seven columns. */}
      <div className="mt-4 grid grid-cols-[minmax(0,4fr)_minmax(0,8fr)] gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="overflow-hidden rounded-card border border-line bg-white">
            <div className="flex aspect-square items-center justify-center bg-[#F1F3F7] text-[12px] text-[#6B7280]">
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img} alt={title} className="h-full w-full object-contain" />
              ) : (
                "Product photo"
              )}
            </div>
            <p className="p-3 text-[12px] text-[#6B7280]">
              Images are ours to use and already checked for supplier branding. Replace them with your own on your
              store if you prefer.
            </p>
          </div>

          <Card title="Identifiers">
            <Facts
              cols={1}
              rows={[
                { label: "Minimum order", value: p.minOrder != null ? `${p.minOrder} pc` : null },
                { label: "Dropship model no.", value: p.modelNo },
                { label: "SKU", value: p.sku ?? p.variants[0]?.sku },
                { label: "Customs code (HS)", value: p.hsCode },
                { label: "Country of origin", value: p.origin },
                { label: "Weight", value: p.weightG != null ? `${p.weightG.toLocaleString()} g` : null },
                {
                  label: "Who can see it",
                  value: p.onlyForYou ? "Only your company" : "Merchants with dropshipping",
                },
              ]}
            />
          </Card>

          {restricted.length > 0 && (
            <Card title="Restricted goods">
              <div className="flex flex-wrap gap-1.5">
                {restricted.map((r) => (
                  <Chip key={r} tone={r.endsWith("yes") ? "amber" : "grey"}>
                    {r}
                  </Chip>
                ))}
              </div>
              {(p.hasBattery || p.hasLiquid) && (
                <p className="mt-2 text-[12px] text-[#6B7280]">
                  Batteries and liquids rule out air on some lanes. The routes shown already leave out the ones that
                  will not carry it.
                </p>
              )}
            </Card>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid grid-cols-4 gap-3">
            <Card>
              <div className="text-[11px] text-[#6B7280]">Available to sell, Foshan</div>
              <div
                className={`text-[19px] font-bold tabular-nums ${
                  daysCover != null && daysCover <= 14 ? "text-[#B42318]" : "text-heading"
                }`}
              >
                {onHand != null ? onHand.toLocaleString() : "—"}
              </div>
              {daysCover != null && (
                <div className="mt-0.5 text-[11px] text-[#6B7280]">about {daysCover} days cover</div>
              )}
            </Card>
            <Card>
              <div className="text-[11px] text-[#6B7280]">Sold, 30 days</div>
              <div className="text-[19px] font-bold text-heading tabular-nums">
                {stats ? stats.sold30dQty.toLocaleString() : "—"}
              </div>
            </Card>
            <Card>
              <div className="text-[11px] text-[#6B7280]">Your retail</div>
              <div className="text-[19px] font-bold text-heading tabular-nums">{retail ?? "—"}</div>
              {retail == null && (
                <div className="mt-0.5 text-[11px] text-[#6B7280]">not set yet</div>
              )}
            </Card>
            <Card>
              <div className="text-[11px] text-[#6B7280]">Goods price, ex-warehouse</div>
              <div className="text-[19px] font-bold text-heading tabular-nums">
                {unitCents != null ? usdCents(unitCents) : "—"}
              </div>
            </Card>
          </div>

          <section>
            <div className="mb-2 flex items-end justify-between gap-3">
              <div>
                <h2 className="text-[14px] font-[650] text-heading">Routes and price split</h2>
                <p className="text-[12px] text-[#6B7280]">
                  What one piece costs you, landed at your buyer&apos;s door. The minimum order is 1 pc, so these are
                  the real numbers on a single sale. Product, processing and shipping are shown separately so you can
                  price per market.
                </p>
              </div>
              <form className="flex items-center gap-2">
                <label htmlFor="pc" className="text-[12px] text-[#6B7280]">
                  Ships to
                </label>
                <select
                  id="pc"
                  name="country"
                  defaultValue={country}
                  className="h-9 rounded-control border border-[#CBD2DC] bg-white px-2 text-[13px]"
                >
                  {served.map((c) => (
                    <option key={c.country} value={c.country}>
                      {c.country}
                    </option>
                  ))}
                </select>
                <button type="submit" className={buttonClass.secondary}>
                  Show
                </button>
              </form>
            </div>
            <div id="routes">
              {routeRows.length > 0 ? (
                <Table
                  caption="Landed cost per destination"
                  head={[
                    { label: "Country" },
                    { label: "Method" },
                    { label: "Product", align: "right" },
                    { label: "Processing", align: "right" },
                    { label: "Shipping", align: "right" },
                    { label: "Landed", align: "right" },
                    { label: "Transit" },
                  ]}
                >
                  {routeRows.map((r, i) => (
                    <tr key={`${r.country}-${r.method}-${i}`}>
                      <td className="whitespace-nowrap">
                        <span className="font-semibold text-heading">{r.country}</span>
                        {countryName(r.country) && (
                          <span className="ml-1.5 text-[#6B7280]">{countryName(r.country)}</span>
                        )}
                      </td>
                      <td className="capitalize">{r.method ?? "—"}</td>
                      <td className="text-right tabular-nums">
                        {r.productCents != null ? usdCents(r.productCents) : "—"}
                      </td>
                      <td className="text-right tabular-nums">
                        {r.processingCents != null ? usdCents(r.processingCents) : "—"}
                      </td>
                      <td className="text-right tabular-nums">
                        {r.shippingCents != null ? usdCents(r.shippingCents) : "—"}
                      </td>
                      <td className="text-right font-semibold text-heading tabular-nums">
                        {r.landedCents != null ? usdCents(r.landedCents) : "—"}
                      </td>
                      <td className="whitespace-nowrap">
                        {r.daysMin != null && r.daysMax != null ? `${r.daysMin} to ${r.daysMax} days` : "—"}
                      </td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <Muted>No open route for this destination yet.</Muted>
              )}
            </div>
            <p className="mt-2 text-[12px] text-[#6B7280]">
              Duty and import tax are paid by our shipping partner and are inside the shipping price. Rates follow the
              carrier rate card in force; when it changes you see the new landed cost before it reaches your pricing.
            </p>
          </section>

          {landed.length > 0 && (
            <Card title="Your margin, by market">
              <p className="mb-3 text-[12px] text-[#6B7280]">
                A preview only. When you save a pricing rule in My dropship store, the rule and the prices pushed to
                your store are stored with your listing so the sync can keep them current.
              </p>
              <MarginPreview routes={landed} />
            </Card>
          )}

          <Card title="Recent orders for this product">
            {stats && stats.recentOrders.length > 0 ? (
              <Table
                head={[
                  { label: "Store order" },
                  { label: "Ship to" },
                  { label: "Qty", align: "right" },
                  { label: "Status" },
                  { label: "Your cost", align: "right" },
                ]}
              >
                {stats.recentOrders.map((o, i) => {
                  // The order total is the merchant's real cost only when this
                  // product is the whole order; otherwise show goods alone.
                  const single = o.lineCount === 1;
                  const cost = single ? o.orderTotalCents : o.lineGoodsCents;
                  return (
                    <tr key={o.orderNumber ?? i}>
                      <td className="font-semibold text-heading">{o.orderNumber ?? "—"}</td>
                      <td>{o.country ?? "—"}</td>
                      <td className="text-right tabular-nums">{o.qty ?? "—"}</td>
                      <td className="capitalize">{o.status ?? "—"}</td>
                      <td className="text-right tabular-nums">
                        {cost != null ? usdCents(cost) : "—"}
                        {!single && cost != null && (
                          <span className="ml-1 text-[11px] text-[#6B7280]">goods</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </Table>
            ) : (
              <Muted>No orders for this product yet. They appear here once your store starts selling it.</Muted>
            )}
          </Card>

          {daysCover != null && daysCover <= 14 && (
            <Card title={`Stock runs out in about ${daysCover} days`}>
              <p className="text-[12px] text-[#6B7280]">
                At {stats?.sold30dQty.toLocaleString()} units a month you have {onHand?.toLocaleString()} left. When it
                hits zero the listing keeps selling unless you switch it off, and those orders will sit unfulfilled.
              </p>
            </Card>
          )}

          {p.variants.length > 1 && (
            <Card title="Variants">
              <Table head={[{ label: "SKU" }, { label: "Options" }, { label: "On hand", align: "right" }]}>
                {p.variants.map((v, i) => (
                  <tr key={v.id ?? i}>
                    <td className="font-mono text-[12px]">{v.sku ?? "—"}</td>
                    <td>{v.options ?? "—"}</td>
                    <td className="text-right tabular-nums">{v.stock != null ? v.stock.toLocaleString() : "—"}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}

          {p.description && (
            <Card title="Description">
              <PlainText text={p.description} />
            </Card>
          )}
        </div>
      </div>
    </Shell>
  );
}
