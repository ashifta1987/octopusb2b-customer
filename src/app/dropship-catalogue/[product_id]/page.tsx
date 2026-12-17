import { destinations, productParcel, isDutyPaid } from "@/lib/shipping-parcel";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, LoadFailed, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, PlainText, Table, usdCents } from "@/components/detail";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { methodLabel, readDropshipProduct } from "@/lib/dropship";
import { LandedPanel, ShippingEstimate, type Freight, type LaneRow } from "./client";
import { DestinationPicker, Flag } from "@/components/catalogue/DestinationPicker";
import { LiveHeadline, LiveHeadlineSub, LiveMarketsTable, ProductLiveRates, type LiveMarket } from "@/components/catalogue/ProductLiveRates";
import { samplePostcode } from "@/lib/sample-postcodes";
import { needsPostcode, validPostcode } from "@/lib/shipping-parcel";
import { COUNTRY_COOKIE, POSTCODE_COOKIE, cleanPostcode, resolveDestination } from "@/lib/destination-memory";
import { cookies } from "next/headers";
import { cache } from "react";
import type { Metadata } from "next";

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

/**
 * Everything the page and its <title> need, loaded once per request. React's
 * cache() dedupes the call between generateMetadata and the page body, so the
 * title costs no extra round trip.
 */
const loadPage = cache(async (id: string, wantedCountry: string | undefined, wantedPostcode: string | undefined) => {
  const { supabase, user, orgIds } = await getViewer();
  if (!user || orgIds.length === 0) {
    return { supabase, user, orgIds, ready: false as const };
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
    param: wantedCountry,
    cookie: jar.get(COUNTRY_COOKIE)?.value,
    allowed: markets.map((c) => c.country),
    fallback: served[0]?.country ?? markets[0]?.country,
  });
  const postcode = cleanPostcode(wantedPostcode ?? jar.get(POSTCODE_COOKIE)?.value);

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

  return { supabase, user, orgIds, ready: true as const, cErr, error, markets, served, country, postcode, parcelData, p };
});

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ product_id: string }>;
  searchParams: Promise<Search>;
}): Promise<Metadata> {
  const { product_id } = await params;
  const sp = await searchParams;
  const d = await loadPage(decodeURIComponent(product_id), firstParam(sp.country), firstParam(sp.postcode));
  const name = d.ready ? d.p?.title : null;
  return { title: name ? `${name} · Dropship · Octopus B2B` : "Dropship product · Octopus B2B" };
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

  const d = await loadPage(id, firstParam(sp.country), firstParam(sp.postcode));

  if (!d.ready) {
    return (
      <Shell>
        <Breadcrumb items={[{ label: "Dropship catalogue", href: "/dropship-catalogue" }, { label: "Product" }]} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">Dropship product</h1>
        {!d.user ? <SignInState what="dropship stock, routes and landed prices" /> : <DropshipNoCompanyState />}
      </Shell>
    );
  }

  const { supabase, cErr, error, markets, country, postcode, parcelData, p } = d;
  // Back to the list on the same market, so the merchant does not lose their place.
  const crumbs = [{ label: "Dropship catalogue", href: country ? `/dropship-catalogue?country=${country}` : "/dropship-catalogue" }];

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
  // Octopus processing is charged per piece on every lane, so the estimate
  // path must include it too: take it from any route row of this product.
  const processingKnown = routeRows.map((r) => r.processingCents).filter((n): n is number => n != null);
  const processingCents = processingKnown.length ? Math.min(...processingKnown) : null;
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
    p.hasBattery != null ? { label: "Battery", yes: !!p.hasBattery } : null,
    p.hasLiquid != null ? { label: "Liquid", yes: !!p.hasLiquid } : null,
    p.hasMagnet != null ? { label: "Magnet", yes: !!p.hasMagnet } : null,
    p.hasPowder != null ? { label: "Powder", yes: !!p.hasPowder } : null,
  ].filter((x): x is { label: string; yes: boolean } => Boolean(x));
  const anyRestricted = restricted.some((r) => r.yes);

  const img = p.images.find((u) => /^https:\/\//.test(u));
  const title = p.title ?? "Dropship product";

  // Door-to-door range across the lanes to this market, for the hero tile.
  const doorLo = Math.min(...lanes.map((l) => (l.daysMin ?? Infinity) + (l.handlingDaysMin ?? 0)));
  const doorHi = Math.max(...lanes.map((l) => (l.daysMax ?? -Infinity) + (l.handlingDaysMax ?? 0)));
  const doorDays = Number.isFinite(doorLo) && Number.isFinite(doorHi) ? `${doorLo}–${doorHi} days` : null;
  // Only claim door-to-door when every lane carries warehouse handling days.
  const doorKnown = lanes.length > 0 && lanes.every((l) => l.handlingDaysMin != null && l.handlingDaysMax != null);

  const pickerOptions = markets.map((c) => ({
    country: c.country,
    label: countryName(c.country) ?? c.country,
    hasRoutes: routeRows.some((r) => r.country === c.country),
  }));

  const sampleHref = `/dropship-catalogue/${encodeURIComponent(id)}/sample?country=${country}`;

  // Live prices: the current market when it has no published lane, plus the
  // key markets merchants compare (skipping any that already have a lane).
  // Postcode markets get a representative city postcode, said on the row.
  const withPostcode = (c: string): { parcel: LiveMarket["parcel"]; note: string | null } => {
    if (!trial) return { parcel: null, note: null };
    const base = { ...trial, country: c };
    if (!needsPostcode(c)) return { parcel: base, note: null };
    if (c === country && validPostcode(c, postcode) && postcode) return { parcel: { ...base, postcode }, note: `postcode ${postcode}` };
    const sample = samplePostcode(c);
    return sample ? { parcel: { ...base, postcode: sample.postcode }, note: `${sample.place} ${sample.postcode}` } : { parcel: null, note: "postcode needed" };
  };
  const KEY_MARKETS = ["GB", "US", "AE", "DE", "FR", "AU", "CA", "SA", "IN", "NL", "IT", "ES"];
  const currentLive: LiveMarket[] = lanes.length === 0 ? [{ country, label: countryLabel, ...withPostcode(country) }] : [];
  const otherLive: LiveMarket[] = KEY_MARKETS
    .filter((c) => c !== country && !routeRows.some((r) => r.country === c) && markets.some((m) => m.country === c))
    .map((c) => ({ country: c, label: countryName(c) ?? c, ...withPostcode(c) }));
  const liveMarkets = [...currentLive, ...otherLive];
  const publishedLanded = bestLanded != null ? usdCents(bestLanded) : null;
  // Postcode markets: start the live check with a representative postcode so
  // a price appears at once; the merchant can replace it in the form.
  const estimatePostcode = postcode || (needsPostcode(country) ? samplePostcode(country)?.postcode ?? "" : "");
  const currentNote = currentLive[0]?.note ?? null;

  return (
    <Shell>
      <ProductLiveRates current={country} markets={liveMarkets} goodsCents={unitCents} processingCents={processingCents}>
      <Breadcrumb items={[...crumbs, { label: title }]} />

      {/* ───────── Hero: title band first (what is it), then photo, the four
          numbers a merchant checks, and the actions ───────── */}
      <section className="overflow-hidden rounded-card border border-line bg-white">
        <div className="customer-title flex flex-col !items-start gap-2 !rounded-b-none">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#A8C8EB]">
            Dropship · ships from Foshan · minimum {p.minOrder ?? 1} pc
          </div>
          <h1 className="text-heading">{title}</h1>
          <div className="flex flex-wrap gap-1.5">
            {p.modelNo && <Chip tone="grey">Model {p.modelNo}</Chip>}
            {allDdp && <Chip tone="green">Delivered duty paid</Chip>}
            {!anyRestricted && restricted.length > 0 && <Chip tone="green">No restricted goods</Chip>}
            {anyRestricted && <Chip tone="amber">Restricted goods</Chip>}
            {p.onlyForYou && <Chip tone="blue">Only your company</Chip>}
          </div>
        </div>

        <div className="grid gap-4 p-4 @min-[560px]/workspace:grid-cols-[180px_minmax(0,1fr)] @min-[560px]/workspace:p-5">
          <div className="flex items-start gap-4 @min-[560px]/workspace:block">
            <div className="relative h-[120px] w-[120px] shrink-0 overflow-hidden rounded-card border border-line bg-[linear-gradient(180deg,#F8FAFD_0%,#EEF2F8_100%)] p-2 @min-[560px]/workspace:h-auto @min-[560px]/workspace:w-full @min-[560px]/workspace:aspect-square @min-[560px]/workspace:p-3">
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img} alt={title} className="h-full w-full object-contain mix-blend-multiply" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[11px] text-[#6B7280]">No photo</div>
              )}
            </div>
            <p className="text-[12px] leading-5 text-[#6B7280] @min-[560px]/workspace:mt-2">
              Octopus stock in Foshan, packed and shipped white-label under your brand.
            </p>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <dl className="grid grid-cols-2 gap-2 @min-[520px]/workspace:grid-cols-4">
              <HeroStat label="Goods price" value={unitCents != null ? usdCents(unitCents) : "—"} sub="per piece, ex-works" />
              <div className="min-w-0 rounded-control border border-[#BFD3EE] bg-[#EEF4FC] px-3 py-2">
                <dt className="text-[11px] leading-4 text-[#6B7280]">Landed · {country}</dt>
                <dd><LiveHeadline published={publishedLanded} /></dd>
                <dd className="text-[11px] leading-4 text-[#6B7280]"><LiveHeadlineSub published={bestLanded != null ? "from, per piece" : null} fallback="see estimate" /></dd>
              </div>
              <HeroStat label="Available" value={onHand != null ? onHand.toLocaleString() : "—"} sub="pcs in Foshan" />
              <HeroStat
                label={doorKnown ? "At the door" : "Transit"}
                value={doorDays ?? "—"}
                sub={doorDays ? (doorKnown ? "incl. dispatch" : "after dispatch") : "no lane yet"}
              />
            </dl>

            <div className="mt-auto flex flex-wrap items-center gap-2">
              <ButtonLink href={sampleHref} primary>Order a sample</ButtonLink>
              <ButtonLink href="/integrations">Push to my store</ButtonLink>
              <a href="#profit" className="ml-auto text-[13px] font-semibold text-primary hover:underline">Profit calculator ↓</a>
            </div>
          </div>
        </div>
      </section>

      {/* ───────── Destination bar ───────── */}
      <section className="mt-4 rounded-card border border-line border-l-[5px] border-l-navy bg-white px-4 py-3">
        <div className="grid gap-3 @min-[720px]/workspace:grid-cols-[minmax(0,1fr)_auto] @min-[720px]/workspace:items-end">
          <DestinationPicker current={country} postcode={postcode} options={pickerOptions} />
          <div className="flex items-end justify-between gap-4 @min-[720px]/workspace:justify-end @min-[720px]/workspace:text-right">
            <div>
              <div className="text-[11px] text-[#6B7280]">Landed to {countryLabel}, from</div>
              <div><LiveHeadline published={publishedLanded} size="lg" note={currentNote} /></div>
            </div>
            {lanes.length > 0 ? (
              <span className="rounded-full bg-[#ECFDF5] px-2 py-1 text-[11px] font-semibold text-[#047857]">
                {lanes.length} {lanes.length === 1 ? "route" : "routes"}
              </span>
            ) : (
              <span className="rounded-full bg-[#FFF7ED] px-2 py-1 text-[11px] font-semibold text-[#B45309]">No published route</span>
            )}
          </div>
        </div>
      </section>

      {/* ───────── Workspace: routes & profit on the left, product facts on the right ───────── */}
      <div className="mt-4 grid grid-cols-1 gap-4 @min-[900px]/workspace:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <section id="profit" className="scroll-mt-24 rounded-card border border-line bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
              <div>
                <h2 className="text-[15px] font-bold text-heading">
                  {lanes.length > 0 ? "Shipping routes & profit" : "Shipping estimate & profit"} · {countryLabel}
                </h2>
                <p className="text-[12px] text-[#6B7280]">
                  {lanes.length > 0 ? "Pick a route, then enter your selling price." : "No published lane yet. Enter your shipping assumptions."} Profit per piece excludes selling fees and advertising.
                </p>
              </div>
            </div>
            <div className="p-4">
              {lanes.length > 0 ? (
                <>
                  <LandedPanel key={country} lanes={lanes} countryLabel={countryLabel} />
                  {trial && (
                    <details className="group mt-4 rounded-card border border-dashed border-[#CBD2DC] bg-[#FAFBFD] p-3" key={country + id}>
                      <summary className="flex min-h-6 cursor-pointer list-none items-center justify-between py-0.5 text-[13px] font-semibold text-heading">
                        Compare live parcel estimates
                        <span className="text-[11px] font-normal text-[#6B7280] group-open:hidden">Optional</span>
                      </summary>
                      <p className="my-2 text-[12px] text-[#6B7280]">This comparison does not change your published route or its terms.</p>
                      <ShippingEstimate trial={trial} quotes={[]} destination={countryLabel} goods={unitCents} grams={packed?.referenceG ?? null} postcode={estimatePostcode} processing={processingCents} manualStart />
                    </details>
                  )}
                </>
              ) : (
                <ShippingEstimate trial={trial} key={id + country + postcode} quotes={quotes} destination={countryLabel} goods={unitCents} grams={packed?.referenceG ?? p.weightG ?? null} postcode={estimatePostcode} processing={processingCents} />
              )}

              <div className="mt-4 space-y-1.5 text-[12px] text-[#6B7280]">
                {packed && <p>Reference weight uses the larger of actual and volumetric weight (cm³ ÷ 5,000 in kg), rounded up to 100 g. Live prices use the carrier’s own rules and whole-centimetre box dimensions.</p>}
                {bestLanded != null && (
                  <p>
                    {allDdp ? "These routes include import duties under DDP terms." : "Check each route’s terms. Import duties and taxes may be due on delivery for routes without DDP."}{" "}
                    Confirm the latest shipping price before listing.
                  </p>
                )}
              </div>
            </div>
          </section>

          <LiveMarketsTable markets={otherLive} />

          {lanes.length > 0 && otherRoutes.length > 0 && (
            <section className="rounded-card border border-line bg-white">
              <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
                <h2 className="text-[15px] font-bold text-heading">Other markets you can reach</h2>
                <span className="text-[12px] text-[#6B7280]">{otherRoutes.length} lanes</span>
              </div>
              <div className="p-2">
                <Table
                  caption="Landed cost in your other markets"
                  head={[
                    { label: "Country" },
                    { label: "Lane" },
                    { label: "Goods", align: "right" },
                    { label: "Processing", align: "right" },
                    { label: "Shipping", align: "right" },
                    { label: "Landed", align: "right" },
                    { label: "Transit" },
                  ]}
                >
                  {otherRoutes.map((r, i) => (
                    <tr key={`${r.country}-${r.method}-${i}`}>
                      <td className="whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <Flag code={r.country} />
                          <span className="font-semibold text-heading">{countryName(r.country) ?? r.country}</span>
                          <span className="text-[#6B7280]">{r.country}</span>
                        </span>
                      </td>
                      <td>{methodLabel(r.method)}</td>
                      <td className="text-right tabular-nums">{r.productCents != null ? usdCents(r.productCents) : "—"}</td>
                      <td className="text-right tabular-nums">{r.processingCents != null ? usdCents(r.processingCents) : "—"}</td>
                      <td className="text-right tabular-nums">{r.shippingCents != null ? usdCents(r.shippingCents) : "—"}</td>
                      <td className="text-right font-semibold text-heading tabular-nums">{r.landedCents != null ? usdCents(r.landedCents) : "—"}</td>
                      <td className="whitespace-nowrap">{r.daysMin != null && r.daysMax != null ? `${r.daysMin} to ${r.daysMax} days` : "—"}</td>
                    </tr>
                  ))}
                </Table>
              </div>
            </section>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Card title="Product details">
            <Facts
              cols={2}
              rows={[
                { label: "Dropship model no.", value: p.modelNo },
                { label: "SKU", value: p.sku ?? p.variants[0]?.sku },
                { label: "Customs code (HS)", value: p.hsCode },
                { label: "Country of origin", value: p.origin ? <span className="inline-flex items-center gap-1.5"><Flag code={p.origin} />{countryName(p.origin) ?? p.origin}</span> : null },
                { label: "Minimum order", value: p.minOrder != null ? `${p.minOrder} pc` : null },
                { label: "Visibility", value: p.onlyForYou ? "Only your company" : "All dropship merchants" },
              ]}
            />
            <div className="mt-4 border-t border-line pt-3">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">Parcel</div>
              <Facts
                cols={2}
                rows={[
                  { label: "Weight", value: p.weightG != null ? `${p.weightG.toLocaleString()} g` : null },
                  { label: "Packed dimensions", value: packed ? packed.cm.join(" × ") + " cm" : null },
                  { label: "Volumetric weight", value: packed ? packed.volumeG + " g" : null },
                  { label: "Chargeable weight", value: packed ? packed.referenceG + " g" : null },
                ]}
              />
            </div>
          </Card>

          {restricted.length > 0 && (
            <Card title="Restricted goods">
              <div className="grid grid-cols-2 gap-2">
                {restricted.map((r) => (
                  <div
                    key={r.label}
                    className={`flex items-center justify-between rounded-control border px-3 py-2 text-[13px] ${
                      r.yes ? "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]" : "border-line bg-[#FAFBFD] text-heading"
                    }`}
                  >
                    <span className="font-medium">{r.label}</span>
                    <span className={`text-[11px] font-bold uppercase ${r.yes ? "text-[#B45309]" : "text-[#047857]"}`}>{r.yes ? "Yes" : "No"}</span>
                  </div>
                ))}
              </div>
              {(p.hasBattery || p.hasLiquid) && (
                <p className="mt-3 text-[12px] text-[#6B7280]">
                  Batteries and liquids rule out air on some lanes. The routes shown already leave out the ones that will not carry it.
                </p>
              )}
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
      <div className="sticky bottom-0 z-20 -mx-3.5 -mb-3.5 mt-4 flex items-center justify-between gap-3 border-t border-line bg-white/95 px-4 py-2.5 shadow-[0_-6px_20px_rgba(16,37,70,0.08)] backdrop-blur @min-[640px]/workspace:hidden">
        <div className="min-w-0">
          <div className="truncate text-[11px] text-[#6B7280]">Landed to {countryLabel}, from</div>
          <div><LiveHeadline published={publishedLanded} /></div>
        </div>
        <ButtonLink href={sampleHref} primary>Order a sample</ButtonLink>
      </div>
      </ProductLiveRates>
    </Shell>
  );
}

function HeroStat({ label, value, sub, accent = false }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className={`min-w-0 rounded-control border px-3 py-2 ${accent ? "border-[#BFD3EE] bg-[#EEF4FC]" : "border-line bg-[#FAFBFD]"}`}>
      <dt className="text-[11px] leading-4 text-[#6B7280]">{label}</dt>
      <dd className="text-[17px] font-bold leading-6 tabular-nums text-heading">{value}</dd>
      {sub && <dd className="text-[11px] leading-4 text-[#6B7280]">{sub}</dd>}
    </div>
  );
}
