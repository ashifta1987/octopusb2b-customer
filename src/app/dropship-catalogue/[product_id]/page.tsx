import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, LoadFailed, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, Muted, PlainText, Table, usdCents } from "@/components/detail";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { methodLabel, readDropshipProduct, readProductStats } from "@/lib/dropship";
import { CountryPicker, LandedPanel, PushButton, type LaneRow } from "./client";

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
  const markets = countries ?? [];
  const served = markets.filter((c) => c.has_active_routes);
  const wanted = firstParam(sp.country);
  // Honour an explicit choice even when that market has no route yet, so the
  // picker can say so instead of silently snapping back to another country.
  const country =
    markets.find((c) => c.country === wanted)?.country ?? served[0]?.country ?? markets[0]?.country;

  const { data, error } = country
    ? await rpc(supabase, "get_dropship_product", { p_country: country, p_product_id: id })
    : { data: null, error: null };
  if (error) console.error("[dropship-product] get_dropship_product failed:", error.message);

  let p = readDropshipProduct(data);

  // get_dropship_product returns null — not an error — when the product has no
  // active route to the chosen country. That is a market without a lane yet,
  // not a broken page, so fall back to a served market purely to load the
  // product. `country` stays the merchant's choice: the lane list below comes
  // out empty and says so.
  const fallback = served.find((c) => c.country !== country)?.country ?? served[0]?.country;
  if (!p && !error && country && fallback && fallback !== country) {
    const retry = await rpc(supabase, "get_dropship_product", {
      p_country: fallback,
      p_product_id: id,
    });
    if (retry.error) {
      console.error("[dropship-product] fallback fetch failed:", retry.error.message);
    } else {
      p = readDropshipProduct(retry.data);
    }
  }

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

  // Lanes for the destination in the picker. The chooser lives on these; the
  // table below shows the other markets.
  const hereRoutes = routeRows.filter((r) => r.country === country);
  const otherRoutes = routeRows.filter((r) => r.country !== country);

  const minLanded = Math.min(
    ...hereRoutes.map((r) => r.landedCents).filter((n): n is number => n != null),
  );
  const minDays = Math.min(...hereRoutes.map((r) => r.daysMax).filter((n): n is number => n != null));

  const lanes: LaneRow[] = hereRoutes
    .map((r, i) => ({
      key: `${r.method ?? "lane"}-${i}`,
      label: methodLabel(r.method),
      landedCents: r.landedCents,
      productCents: r.productCents,
      processingCents: r.processingCents,
      shippingCents: r.shippingCents,
      daysMin: r.daysMin,
      daysMax: r.daysMax,
      handlingDaysMin: r.handlingDaysMin,
      handlingDaysMax: r.handlingDaysMax,
      // Octopus ships duty paid: the carrier clears and the duty sits inside
      // the shipping figure, so the merchant owes nothing at the border.
      dutyPaid: true,
      cheapest: r.landedCents != null && r.landedCents === minLanded,
      fastest: r.daysMax != null && r.daysMax === minDays,
    }))
    .sort((a, b) => (a.landedCents ?? Infinity) - (b.landedCents ?? Infinity));

  const countryLabel = countryName(country) ?? country;
  const bestLanded = Number.isFinite(minLanded) ? minLanded : null;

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
        <ButtonLink href={"/dropship-catalogue/"+encodeURIComponent(id)+"/sample?country="+encodeURIComponent(country??"")}>Request sample</ButtonLink>
        <PushButton productId={id} />
      </div>

      {/* Narrower left rail: the routes table now carries seven columns. */}
      <div className="mt-4 grid grid-cols-1 xl:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] gap-4">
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
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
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

          {/* The headline number is destination-dependent, so the picker sits
              with the price rather than further down beside the table. */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-white px-4 py-3">
            <CountryPicker
              current={country}
              options={markets.map((c) => ({
                country: c.country,
                label: countryName(c.country) ? `${c.country} — ${countryName(c.country)}` : c.country,
                hasRoutes: c.has_active_routes,
              }))}
            />
            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-[11px] text-[#6B7280]">
                  Landed to {countryLabel}, from
                </div>
                <div className="text-[19px] font-bold text-heading tabular-nums">
                  {bestLanded != null ? usdCents(bestLanded) : "—"}
                </div>
              </div>
              {bestLanded != null && (
                <Chip tone="green">Duty paid, nothing to pay at the door</Chip>
              )}
            </div>
          </div>

          <section>
            <div className="mb-2">
              <h2 className="text-[14px] font-[650] text-heading">Choose a lane to {countryLabel}</h2>
              <p className="text-[12px] text-[#6B7280]">
                What one piece costs you, landed at your buyer&apos;s door. The minimum order is 1 pc, so these are
                the real numbers on a single sale. The cheapest lane is picked for you; change it and the margin
                below follows.
              </p>
            </div>

            {lanes.length > 0 ? (
              <LandedPanel lanes={lanes} countryLabel={countryLabel} />
            ) : (
              <Muted>
                No open lane to {countryLabel} yet. Pick another destination above, or ask us to open this one.
              </Muted>
            )}

            <p className="mt-3 text-[12px] text-[#6B7280]">
              Duty and import tax are cleared by our shipping partner and are already inside the shipping figure, so
              your buyer pays nothing at the door. Rates follow the carrier rate card in force; when it changes you
              see the new landed cost before it reaches your pricing.
            </p>
          </section>

          {otherRoutes.length > 0 && (
            <section>
              <h2 className="mb-2 text-[14px] font-[650] text-heading">Other markets you can reach</h2>
              <Table
                caption="Landed cost in your other markets"
                head={[
                  { label: "Country" },
                  { label: "Lane" },
                  { label: "Product", align: "right" },
                  { label: "Processing", align: "right" },
                  { label: "Shipping", align: "right" },
                  { label: "Landed", align: "right" },
                  { label: "Transit" },
                ]}
              >
                {otherRoutes.map((r, i) => (
                  <tr key={`${r.country}-${r.method}-${i}`}>
                    <td className="whitespace-nowrap">
                      <span className="font-semibold text-heading">{r.country}</span>
                      {countryName(r.country) && (
                        <span className="ml-1.5 text-[#6B7280]">{countryName(r.country)}</span>
                      )}
                    </td>
                    <td>{methodLabel(r.method)}</td>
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
            </section>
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
