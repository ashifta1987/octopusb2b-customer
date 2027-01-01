import { SamplePitch } from "@/components/catalogue/SamplePitch";
import { Availability, ParcelFacts, publicDetails } from "@/components/catalogue/HqFacts";
import { cardTitle } from "@/lib/catalogue-copy";
import ImportProduct from "@/components/catalogue/ImportProduct";
import {ProductLists,ProductActions} from "@/components/catalogue/Selection";
import { destinations, productParcel } from "@/lib/shipping-parcel";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { LoadFailed, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, PlainText, Table, usdCents } from "@/components/detail";
import { DropshipPreview } from "@/components/catalogue/DropshipPreview";
import { getViewer } from "@/lib/viewer";
import { customerProducts } from "@/lib/customer-products";
import { readDropshipProduct } from "@/lib/dropship";
import { DestinationPicker, Flag } from "@/components/catalogue/DestinationPicker";
import { LiveHeadline, LiveHeadlineSub, LiveMarketsTable, LiveRoutesPanel, LiveServicesBadge, ProductLiveRates, type LiveMarket } from "@/components/catalogue/ProductLiveRates";
import { samplePostcode } from "@/lib/sample-postcodes";
import { needsPostcode, validPostcode } from "@/lib/shipping-parcel";
import { COUNTRY_COOKIE, POSTCODE_COOKIE, cleanPostcode, scopedPostcode, resolveDestination } from "@/lib/destination-memory";
import { cookies } from "next/headers";
import { Gallery, Sku } from "./ProductTools";
import ui from "./product.module.css";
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
  if (!user) return { ready: false as const };
  const markets = destinations.map(country => ({country}))
    .sort((a,b) => (countryName(a.country) ?? a.country).localeCompare(countryName(b.country) ?? b.country, "en"));
  const jar = await cookies();
  const country = resolveDestination({
    param: wantedCountry,
    cookie: jar.get(COUNTRY_COOKIE)?.value,
    allowed: markets.map((c) => c.country),
    fallback: "GB",
  });
  const memoryScope=user && orgIds.length===1 ? user.id+":"+orgIds[0] : "";
  const postcode = cleanPostcode(wantedPostcode ?? scopedPostcode(jar.get(POSTCODE_COOKIE)?.value,memoryScope,country ?? ""));

  const { data, error } = await customerProducts(supabase, { p_id: id });
  if (error) console.error("[dropship-product] customer_product_browser failed:", error.message);
  const parcelData = data?.[0] ?? null;
  const p = readDropshipProduct(parcelData);
  return { ready: true as const, memoryScope, error, markets, country, postcode, parcelData, p };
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
  preloadShell();
  const { product_id } = await params;
  const id = decodeURIComponent(product_id);
  const sp = await searchParams;

  const d = await loadPage(id, firstParam(sp.country), firstParam(sp.postcode));

  if (!d.ready) {
    return (
      <Shell>
        <DropshipPreview id={id} country={firstParam(sp.country)} />
      </Shell>
    );
  }

  const { error, markets, country, postcode, parcelData, p } = d;
  // Back to the list on the same market, so the merchant does not lose their place.
  const crumbs = [{ label: "Dropship catalogue", href: country ? `/dropshipping?country=${country}` : "/dropshipping?view=products" }];

  if (error || !country || !p) {
    return (
      <Shell>
        <Breadcrumb items={[...crumbs, { label: "Product" }]} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">Dropship product</h1>
        <LoadFailed what="This product" />
      </Shell>
    );
  }

  const published = p.onlyForYou ? null : await publicDetails(id);
  const onHand = p.variants.reduce<number | null>((sum, v) => (v.stock == null ? sum : (sum ?? 0) + v.stock), null);

  const held = published?.stock?.qc_passed === false;
  const soldOut = p.stockStatus === "out" || p.stockStatus === "out_of_stock";
  const sampleAllowed = !soldOut && !held && published?.stock?.samples_available !== false;
  const confirmedSample = sampleAllowed && published?.stock?.samples_available === true;
  const unitCents = parcelData?.goods_cents ?? null;
  const processingCents = parcelData?.processing_cents ?? null;
  const countryLabel = countryName(country) ?? country;

  // Parcel for live pricing (null for restricted goods or a missing box).
  const raw = parcelData as unknown as {dimensions_cm?:Record<string,number>;product?:{dimensions_cm?:Record<string,number>}} | null;
  const box = raw?.dimensions_cm ?? raw?.product?.dimensions_cm ?? null;
  const packed = productParcel(p, box, country);
  const trial = packed?.trial ?? null;

  const restricted = [
    p.hasBattery != null ? { label: "Battery", yes: !!p.hasBattery } : null,
    p.hasLiquid != null ? { label: "Liquid", yes: !!p.hasLiquid } : null,
    p.hasMagnet != null ? { label: "Magnet", yes: !!p.hasMagnet } : null,
    p.hasPowder != null ? { label: "Powder", yes: !!p.hasPowder } : null,
  ].filter((x): x is { label: string; yes: boolean } => Boolean(x));
  const anyRestricted = restricted.some((r) => r.yes);

  const photos = p.images.filter((u) => /^https:\/\//.test(u));
  const title = p.title ?? "Dropship product";

  // Every destination is priced live; no market is "published" any more.
  const pickerOptions = markets.map((c) => ({ country: c.country, label: countryName(c.country) ?? c.country, hasRoutes: false }));

  const sampleHref = `/dropshipping/${encodeURIComponent(id)}/sample?` + new URLSearchParams({
    country, ...(postcode && validPostcode(country, postcode) ? { postcode } : {}),
  });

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
  const currentLive: LiveMarket[] = [{ country, label: countryLabel, ...withPostcode(country) }];
  const otherLive: LiveMarket[] = KEY_MARKETS
    .filter((c) => c !== country && markets.some((m) => m.country === c))
    .map((c) => ({ country: c, label: countryName(c) ?? c, ...withPostcode(c) }));
  const liveMarkets = [...currentLive, ...otherLive];
  const currentNote = currentLive[0]?.note ?? null;

  return (
    <Shell>
      <ProductLiveRates current={country} markets={liveMarkets} goodsCents={unitCents} processingCents={processingCents}>
      <div className={ui.page}>
        <Breadcrumb items={[...crumbs, { label: p.modelNo || title }]} />
        <div className="flex flex-wrap items-center justify-between"><ProductActions id={"d:"+id} view/><ProductLists/></div>
        <section aria-label="Product overview" className={ui.hero}>
          <Gallery key={id} images={photos} title={title} />
          <div className={ui.overview}>
            <div className={ui.info}>
              <span className={held || soldOut ? ui.out : onHand ? ui.stock : ui.neutral}>
                {held ? "QC hold" : soldOut ? "Out of stock" : onHand != null ? onHand.toLocaleString("en-US") + " available" : "Stock unconfirmed"}
              </span>
              
              {p.minOrder != null && <span>Min. {p.minOrder} pc</span>}
              {p.onlyForYou && <span>Exclusive to your company</span>}
            </div>
            <h1 data-catalogue-title="dropshipping" style={{ color: "var(--catalogue-title)" }} className={ui.title}>{cardTitle(title)}</h1>

            <div className={ui.info}>
              {p.modelNo && <span>Model {p.modelNo}</span>}
              {(p.sku || p.variants.length === 1) && <Sku value={p.sku || p.variants[0]?.sku} />}
              {p.variants.length > 1 && <a href="#specifications">{p.variants.length} variants</a>}
            </div>
            <ParcelFacts info={published?.info}/>
            {!soldOut && <Availability item={published?.stock}/>}
            <DestinationPicker key={country+postcode} scope={d.memoryScope} current={country} postcode={postcode} options={pickerOptions} />
            <div className={ui.quote}>
              <div><small>Goods per piece</small><strong>{unitCents != null ? usdCents(unitCents) : "—"}</strong><small>Ex-works</small></div>
              <div><small>Landed in {countryLabel} from</small>
                <LiveHeadline published={null} size="lg" note={currentNote} />
                <small><LiveHeadlineSub published={null} fallback="See shipping options below" /></small>
              </div>
            </div>
            {p.variants.length === 1 && p.variants[0]?.options && (
              <p className="my-2 rounded-lg bg-slate-50 p-3 text-sm">
                <strong>Available option · {p.variants[0].options}</strong>
                <span className="block text-xs text-slate-600">Photos may show a different colour. Check the option before ordering.</span>
              </p>
            )}
            {confirmedSample && <SamplePitch detail href="#buy-sample"/>}
            {sampleAllowed && <p className="my-2 text-sm text-slate-600">Samples include an extra fee. Review the full price before checkout.</p>}
            <div className={ui.actions}>
              {sampleAllowed && <a id="buy-sample" className={confirmedSample ? "cc-sample-buy" : ui.primary} href={sampleHref}>{confirmedSample ? "Buy a Sample" : "Check samples"}</a>}
              <a href="/dropshipping">Dropshipping options <span aria-hidden>→</span></a>
            </div>
            {!soldOut && !held && <div id="store-import" className="scroll-mt-32"><ImportProduct id={id}/></div>}

          </div>
        </section>
        <nav className={ui.links} aria-label="On this product page">
          <a href="#profit">Shipping &amp; margin</a>
          <a href="#specifications">Product details</a>
          {otherLive.some(m=>m.parcel) && <a href="#markets">Compare markets</a>}
        </nav>
        <div className={ui.grid}>
          <section id="profit" className={ui.panel}>
            <div className={ui.heading}>
              <h2>Shipping to {countryLabel}</h2>
              <LiveServicesBadge />
            </div>
            <div className={ui.body}>
              <LiveRoutesPanel countryLabel={countryLabel} note={currentNote} />
              <details className="mt-4 space-y-2 text-[12px] text-[#536783]">
                <summary className="cursor-pointer font-semibold text-heading">How costs and delivery times are calculated</summary>
                <p>Landed cost includes goods, processing and selected shipping. Check the duty label for this service. Rates are confirmed at checkout.</p>
                <p>Estimated profit deducts landed cost and the costs you enter. Margin is profit divided by selling price. The example target is editable and does not update your store.</p>
                <p>Transit starts after warehouse dispatch.{packed && " Reference weight uses the greater of actual and volumetric weight (cm³ ÷ 5,000 in kg), rounded up to 100 g. Live rates follow carrier rules."}</p>
              </details>
            </div>
          </section>

          <div id="specifications" className={ui.specs}>
          <Card title="Product details">
            <Facts
              cols={2}
              rows={[
                { label: "Model", value: p.modelNo },
                { label: "SKU", value: p.sku ?? p.variants[0]?.sku },
                { label: "Customs code (HS)", value: p.hsCode },
                { label: "Country of origin", value: p.origin ? <span className="inline-flex items-center gap-1.5"><Flag code={p.origin} />{countryName(p.origin) ?? p.origin}</span> : null },
                { label: "Minimum order", value: p.minOrder != null ? `${p.minOrder} pc` : null },
                { label: "Visibility", value: p.onlyForYou ? "Only your company" : "All signed-in customers" },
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
                  { label: "Reference weight", value: packed ? packed.referenceG + " g" : null },
                ]}
              />
            </div>
          </Card>

          {restricted.length > 0 && (
            <Card title={anyRestricted ? "Shipping restrictions" : "Parcel contents"}>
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
                  Batteries and liquids rule out some carrier services. The live prices shown already leave out the services that will not carry it.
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
      {otherLive.some(m=>m.parcel) && <div id="markets" className={ui.markets}><LiveMarketsTable markets={otherLive} /></div>}
      <div className="sticky bottom-0 z-20 -mb-3.5 mt-4 flex items-center justify-between gap-3 border-t border-line bg-white/95 px-4 py-2.5 shadow-[0_-6px_20px_rgba(16,37,70,0.08)] backdrop-blur @min-[640px]/workspace:hidden">
        <div className="min-w-0">
          <div className="truncate text-[11px] text-[#6B7280]">Landed to {countryLabel}, from</div>
          <div><LiveHeadline published={null} /></div>
        </div>
        <a className={confirmedSample ? ui.mobile+" cc-sample-buy" : ui.mobile} href={!sampleAllowed ? "#profit" : sampleHref}>{!sampleAllowed ? "Check margin" : confirmedSample ? "Buy a Sample" : "Check samples"}</a>
      </div>
      </div>
      </ProductLiveRates>
    </Shell>
  );
}
