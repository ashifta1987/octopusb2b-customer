import { destinations, productParcel, isDutyPaid } from "@/lib/shipping-parcel";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, LoadFailed, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, PlainText, Table, usdCents } from "@/components/detail";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { methodLabel, readDropshipProduct } from "@/lib/dropship";
import { LandedPanel, ShippingEstimate, type Freight, type LaneRow } from "./client";
import { DestinationPicker } from "@/components/catalogue/DestinationPicker";
import { COUNTRY_COOKIE, POSTCODE_COOKIE, cleanPostcode, resolveDestination } from "@/lib/destination-memory";
import { cookies } from "next/headers";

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
  const listed = countries ?? [];
  const markets = destinations
    .map(country => ({country, has_active_routes: listed.some(c => c.country === country && c.has_active_routes)}))
    .sort((a,b) => (countryName(a.country) ?? a.country).localeCompare(countryName(b.country) ?? b.country, "en"));
  const served = listed.filter((c) => c.has_active_routes && destinations.includes(c.country));
  // URL choice first, then the market remembered from the merchant's last
  // visit, then the UK default. An explicit choice is honoured even when that
  // market has no route yet, so the picker can say so instead of silently
  // snapping back to another country.
  const jar = await cookies();
  const country = resolveDestination({
    param: firstParam(sp.country),
    cookie: jar.get(COUNTRY_COOKIE)?.value,
    allowed: markets.map((c) => c.country),
    fallback: served[0]?.country ?? markets[0]?.country,
  });
  const postcode = cleanPostcode(firstParam(sp.postcode) ?? jar.get(POSTCODE_COOKIE)?.value);

  const { data, error } = country && served.some(c => c.country === country)
    ? await rpc(supabase, "get_dropship_product", { p_country: country, p_product_id: id })
    : { data: null, error: null };
  if (error) console.error("[dropship-product] get_dropship_product failed:", error.message);

  let parcelData = data;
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
      parcelData = retry.data;
      p = readDropshipProduct(retry.data);
    }
  }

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
      dutyPaid: isDutyPaid(r.incoterm),
      cheapest: r.landedCents != null && r.landedCents === minLanded,
      fastest: r.daysMax != null && r.daysMax === minDays,
    }))
    .sort((a, b) => (a.landedCents ?? Infinity) - (b.landedCents ?? Infinity));

  const countryLabel = countryName(country) ?? country;
  let quotes: Freight[] = [];
  if (!hereRoutes.length && !p.hasMagnet && !p.hasPowder && !(p.hasBattery && p.hasLiquid)) {
    const client = supabase as unknown as {
      rpc(name: "catalogue_shipping_estimates", args: {p_product:string; p_country:string}): Promise<{data:Freight[] | null;error:unknown}>;
    };
    const res = await client.rpc("catalogue_shipping_estimates", {p_product:id, p_country:country});
    if (res.error) console.error("Catalogue shipping estimate unavailable");
    if (Array.isArray(res.data)) quotes = res.data.map((q,i)=>({
      ...q, carrier:q.carrier==="yunexpress"?"primary":"secondary",
      service:q.service==="THZXR"?"OCT-ECO":q.service==="BKDDTK"?"OCT-PRI":"OCT-"+(i+1)
    }));
  }
  const raw = parcelData as unknown as {dimensions_cm?:Record<string,number>;product?:{dimensions_cm?:Record<string,number>}} | null;
  const box=raw?.product?.dimensions_cm ?? raw?.dimensions_cm;
  const packed = productParcel(p, box, country);
  const trial = packed?.trial ?? null;
  const allDdp = lanes.length > 0 && lanes.every(lane => lane.dutyPaid);
  const bestLanded = Number.isFinite(minLanded) ? minLanded : null;

  const restricted = [
    p.hasBattery != null ? `Battery, ${p.hasBattery ? "yes" : "no"}` : null,
    p.hasLiquid != null ? `Liquid, ${p.hasLiquid ? "yes" : "no"}` : null,
    p.hasMagnet != null ? `Magnet, ${p.hasMagnet ? "yes" : "no"}` : null,
    p.hasPowder != null ? `Powder, ${p.hasPowder ? "yes" : "no"}` : null,
  ].filter((x): x is string => Boolean(x));

  const img = p.images.find((u) => /^https:\/\//.test(u));
  const title = p.title ?? "Dropship product";

  return (
    <Shell>
      <Breadcrumb items={[...crumbs, { label: title }]} />

      <div className="flex flex-wrap items-start gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">{title}</h1>
        <Chip tone="grey">Octopus stock</Chip>
        <div className="grow" />
        <ButtonLink href="/dropship-catalogue">Back</ButtonLink>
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
                  label: "Packed dimensions", value: packed ? packed.cm.join(" × ") + " cm" : null,
                },
                { label: "Volumetric weight", value: packed ? packed.volumeG + " g" : null },
                { label: "Reference chargeable weight", value: packed ? packed.referenceG + " g" : null },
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
          <div className="grid grid-cols-2 gap-3">
            <Card>
              <div className="text-[11px] text-[#6B7280]">Available to sell, Foshan</div>
              <div className="text-[19px] font-bold tabular-nums text-heading"
              >
                {onHand != null ? onHand.toLocaleString() : "—"}
              </div>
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
          <div className="rounded-card border border-line bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
              <h2 className="font-bold text-heading">Worldwide shipping calculator</h2>
              {allDdp && <Chip tone="green">Delivered duty paid (DDP)</Chip>}
            </div>
            <div className="grid gap-4 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
              <DestinationPicker
                current={country}
                postcode={postcode}
                options={markets.map((c) => ({
                  country: c.country,
                  label: countryName(c.country) ?? c.country,
                  hasRoutes: routeRows.some((r) => r.country === c.country),
                }))}
              />
              <div className="md:min-w-[150px] md:text-right">
                <div className="text-[11px] text-[#6B7280]">Landed to {countryLabel}, from</div>
                <div className="text-[22px] leading-7 font-bold text-heading tabular-nums">
                  {bestLanded != null ? usdCents(bestLanded) : "—"}
                </div>
                {bestLanded == null && (
                  <div className="text-[11px] text-[#6B7280]">No published lane yet · estimate below</div>
                )}
              </div>
            </div>
          </div>

          <section id="profit" className="scroll-mt-24">
            <div className="mb-2">
              <h2 className="text-[15px] font-bold text-heading">Profit calculator · {countryLabel}</h2>
              <p className="text-[12px] text-[#6B7280]">
                {lanes.length > 0 ? "Choose a shipping route and enter your selling price." : "Enter your shipping assumptions below."} Estimated profit per piece excludes selling fees and advertising.
              </p>
            </div>

            {lanes.length > 0 ? (
              <>
                <LandedPanel key={country} lanes={lanes} countryLabel={countryLabel} />
                {trial && <details className="mt-3" key={country + id}>
                  <summary className="cursor-pointer text-sm font-semibold">Compare live parcel estimates</summary>
                  <p className="my-2 text-xs">This comparison does not change your published route or its terms.</p>
                  <ShippingEstimate trial={trial} quotes={[]} destination={countryLabel} goods={unitCents} grams={packed?.referenceG ?? null} postcode={postcode} manualStart />
                </details>}
              </>
            ) : (
              <ShippingEstimate trial={trial} key={id+country+postcode} quotes={quotes} destination={countryLabel} goods={unitCents} grams={packed?.referenceG ?? p.weightG ?? null} postcode={postcode} />
            )}

            {packed && <p className="mt-2 text-xs text-[#52647A]">Reference weight uses the larger of actual and volumetric weight (cm³ ÷ 5,000 in kg), rounded up to 100 g. Live prices use the carrier’s own rules and whole-centimetre box dimensions.</p>}
            {bestLanded != null && <p className="mt-3 text-[12px] text-[#6B7280]">
              {allDdp ? "These routes include import duties under DDP terms." :
                "Check each route’s terms. Import duties and taxes may be due on delivery for routes without DDP."}
              {" "}Confirm the latest shipping price before listing.
            </p>}
          </section>

          {lanes.length > 0 && otherRoutes.length > 0 && (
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
