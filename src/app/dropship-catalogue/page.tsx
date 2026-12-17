import { Shell } from "@/components/shell/Shell";
import {
  Chip,
  EmptyState,
  LoadFailed,
  Pager,
  buttonClass,
  firstParam,
  pageParam,
  withParams,
} from "@/components/catalogue/parts";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { DropshipNoCompanyState } from "@/components/states";
import { rpc } from "@/lib/rpc";
import type { DropshipCatalogueRow, DropshipCountry } from "@/lib/types";
import { baseCosts, imageUrl, marketPrices, onHand, sku, stockChip, unitPriceCents, usd } from "@/lib/dropship";
import { Flag } from "@/components/catalogue/DestinationPicker";
import Link from "next/link";
import { cookies } from "next/headers";
import { DestinationPicker } from "@/components/catalogue/DestinationPicker";
import { DestinationOnboarding } from "@/components/catalogue/DestinationOnboarding";
import { COUNTRY_COOKIE, POSTCODE_COOKIE, cleanPostcode, resolveDestination } from "@/lib/destination-memory";
import { destinations, needsPostcode, productParcel, validPostcode } from "@/lib/shipping-parcel";
import { samplePostcode } from "@/lib/sample-postcodes";
import { LiveLanded, LiveRatesProvider, LiveRatesStatus, type LiveItem } from "@/components/catalogue/LiveRates";

const regionNames = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
function countryName(code: string) {
  try { const n = regionNames?.of(code.toUpperCase()); return n && n.toUpperCase() !== code.toUpperCase() ? n : code; } catch { return code; }
}

export const dynamic = "force-dynamic";

/** Matches the design ("24 of 212", "Page 1 of 9"). The RPC pages server-side. */
const PAGE_SIZE = 24;
const PATH = "/dropship-catalogue";

type Search = { [key: string]: string | string[] | undefined };

export default async function DropshipCatalogue({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const sp = await searchParams;
  const q = firstParam(sp.q)?.trim() ?? "";
  const page = pageParam(sp.page);

  const { user, orgIds } = await getViewer();

  return (
    <Shell>
      <Header />

      {!user ? (
        // get_dropship_catalogue is granted to signed-in users only.
        <EmptyState
          title="Sign in to see dropship stock and prices."
          body="Dropship is open to every account — no company needed. A personal email is enough to sign up."
          action={{ label: "Sign in", href: "/sign-in" }}
        />
      ) : orgIds.length === 0 ? (
        <DropshipNoCompanyState />
      ) : (
        <Catalogue q={q} page={page} countryParam={firstParam(sp.country)} />
      )}
    </Shell>
  );
}

function Header() {
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Dropship catalogue</h1>
        <Chip tone="green">Minimum order 1 pc</Chip>
        <Chip tone="grey">Ships from Foshan</Chip>
        <Link className="ml-auto text-sm font-semibold text-primary" href="/shipments#shipping-calculator">Check shipping prices →</Link>
      </div>
    </>
  );
}

async function Catalogue({
  q,
  page,
  countryParam,
}: {
  q: string;
  page: number;
  countryParam: string | undefined;
}) {
  const supabase = await createClient();

  // Prices and routes depend on the destination, so the RPC needs one.
  // Offer only the countries the backend says it serves.
  const { data: countries, error: countriesError } = await rpc(supabase, "get_dropship_countries");

  if (countriesError) {
    console.error("[dropship-catalogue] get_dropship_countries failed:", countriesError.message);
    return <LoadFailed what="The dropship catalogue" />;
  }

  const served: DropshipCountry[] = (countries ?? []).filter((c) => c.has_active_routes);
  if (served.length === 0) {
    return (
      <EmptyState
        title="No delivery routes are open right now."
        body="Dropship stock is shown per destination country. Check back soon, or ask us which countries are next."
        action={{ label: "Contact support", href: "/support" }}
      />
    );
  }

  // Any destination can be chosen. URL choice, then the market remembered
  // from the merchant's last visit, then the UK default, then the first
  // served market.
  const servedCodes = served.map((c) => c.country);
  const jar = await cookies();
  const remembered = jar.get(COUNTRY_COOKIE)?.value;
  const postcode = cleanPostcode(jar.get(POSTCODE_COOKIE)?.value);
  const country = resolveDestination({
    param: countryParam,
    cookie: remembered,
    allowed: destinations,
    fallback: servedCodes[0],
  }) ?? served[0].country;
  // First visit with nothing remembered and no market in the link: ask once.
  const askDestination = !remembered && !countryParam;
  const pickerOptions = [...destinations]
    .sort((a, b) => countryName(a).localeCompare(countryName(b), "en"))
    .map((c) => ({ country: c, label: countryName(c), hasRoutes: servedCodes.includes(c) }));
  const isServed = servedCodes.includes(country);

  // Markets without a published lane still get a price: load the products
  // through a served market (the catalogue RPC needs one) and price freight
  // to the chosen market from the rate card in a single batch call.
  const loadCountry = isServed ? country : servedCodes[0];
  const { data, error } = await rpc(supabase, "get_dropship_catalogue", {
    p_country: loadCountry,
    p_page: page,
    ...(q ? { p_search: q } : {}),
  });

  if (error) {
    console.error("[dropship-catalogue] get_dropship_catalogue failed:", error.message);
  }

  // Cheapest rate-card shipping per product for an estimate-only market.
  const estimates = new Map<string, number>();
  if (!isServed && data && data.length) {
    const client = supabase as unknown as {
      rpc(name: "catalogue_landed_estimates", args: { p_country: string; p_products: string[] }):
        Promise<{ data: { product_id: string; shipping_cents: number | null }[] | null; error: { message: string } | null }>;
    };
    const res = await client.rpc("catalogue_landed_estimates", { p_country: country, p_products: data.map((r) => r.product_id) });
    if (res.error) console.error("[dropship-catalogue] catalogue_landed_estimates failed:", res.error.message);
    for (const e of res.data ?? []) if (e.shipping_cents != null) estimates.set(e.product_id, e.shipping_cents);
  }

  const results: DropshipCatalogueRow[] = data ?? [];
  // The RPC paginates before filtering, so keep its page count for navigation.
  const total = results[0]?.total_count ?? 0;
  const rows = results.filter((row) => {
    const qty = onHand(row);
    return row.stock_status !== "out" && row.stock_status !== "out_of_stock" &&
      (qty == null || qty >= Math.max(1, row.min_order_qty));
  });
  const pages = Math.ceil(total / PAGE_SIZE);
  const hrefFor = (p: number) => withParams(PATH, { country, q, page: p > 1 ? p : undefined });

  const marketLabel = countryName(country);
  const shown = rows.length;

  // Live carrier quotes for a market with no published lane: one parcel per
  // card, priced in a single request from the browser once the page is up.
  const liveItems: LiveItem[] = isServed ? [] : rows.map((row) => {
    const flags = (row.restricted_flags && typeof row.restricted_flags === "object" && !Array.isArray(row.restricted_flags)
      ? row.restricted_flags : {}) as Record<string, unknown>;
    const packed = productParcel({
      weightG: row.weight_g ?? null, billedWeightG: null,
      hasBattery: row.has_battery ?? (flags.battery === true), hasLiquid: flags.liquid === true,
      hasMagnet: flags.magnet === true, hasPowder: flags.powder === true,
    }, row.dimensions_cm, country);
    const trial = packed?.trial ?? null;
    const needPc = needsPostcode(country);
    const pc = needPc ? (postcode && validPostcode(country, postcode) ? postcode : samplePostcode(country)?.postcode ?? "") : postcode;
    const parcel = trial && (!needPc || pc) ? { ...trial, ...(pc ? { postcode: pc } : {}) } : null;
    return { id: row.product_id, parcel };
  });

  return (
    <LiveRatesProvider items={liveItems}>
      {askDestination && <DestinationOnboarding options={pickerOptions} />}
      <form action={PATH} className="mt-3.5 flex flex-wrap items-end gap-2">
        <label htmlFor="dq" className="sr-only">
          Search ready-to-ship stock
        </label>
        <input
          id="dq"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Search product or SKU"
          className="h-9 min-w-0 flex-[1_1_260px] rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        />
        <input type="hidden" name="country" value={country} />
        <div className="w-full sm:w-[260px]">
          <DestinationPicker
            compact
            showPostcode={false}
            label="Ships to"
            current={country}
            options={pickerOptions}
          />
        </div>
        <button type="submit" className={buttonClass.secondary}>
          Search
        </button>
        {q && (
          <Link href={withParams(PATH, { country })} className="text-[12px] font-semibold text-primary">
            Clear search
          </Link>
        )}
      </form>

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-[13px] text-heading">
          <strong className="font-bold">{shown.toLocaleString()}</strong>{" "}
          {shown === 1 ? "product" : "products"} ready to ship to{" "}
          <span className="inline-flex items-center gap-1.5 align-middle"><Flag code={country} /> <strong className="font-semibold">{marketLabel}</strong></span>
          {q && <> matching “{q}”</>}
          {pages > 1 && <span className="text-[#6B7280]"> · page {page} of {pages}</span>}
        </p>
        <p className="text-[12px] text-[#6B7280]">
          {isServed
            ? "Landed = goods + Octopus processing + shipping, per piece."
            : <LiveRatesStatus countryLabel={marketLabel} note={needsPostcode(country) && !(postcode && validPostcode(country, postcode)) ? `Indicative for ${samplePostcode(country)?.place ?? "a sample postcode"} ${samplePostcode(country)?.postcode ?? ""}; set your postcode on a product page.` : null} />}
        </p>
      </div>

      {error ? (
        <LoadFailed what="The dropship catalogue" />
      ) : rows.length === 0 ? (
        <EmptyState
          title={pages > 1 ? "No available products on this page. Try another page." : q ? `Nothing in stock matches “${q}”.` : `Nothing is in stock for ${marketLabel} yet.`}
          body="Try another search or destination."
        />
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3 @min-[640px]/workspace:grid-cols-3 @min-[900px]/workspace:grid-cols-4 @min-[1250px]/workspace:grid-cols-5 @min-[640px]/workspace:gap-4">
          {rows.map((p) => (
            <DropshipCard key={p.product_id} p={p} country={country} estimate={isServed ? undefined : (estimates.get(p.product_id) ?? null)} liveParcel={isServed ? undefined : !!liveItems.find((i) => i.id === p.product_id)?.parcel} />
          ))}
        </div>
      )}

      {pages > 1 && (
        <div className="mt-4 flex flex-wrap items-center gap-3.5 pb-3">
          <Pager page={page} pages={pages} hrefFor={hrefFor} />
        </div>
      )}
    </LiveRatesProvider>
  );
}

function DropshipCard({ p, country, estimate, liveParcel = false }: {
  p: DropshipCatalogueRow;
  country: string;
  /** Estimate-only market: cheapest rate-card shipping in cents, null when
   *  the product cannot be estimated, undefined when the market has lanes. */
  estimate?: number | null;
  /** Estimate-only market: whether a live carrier quote was requested for this card. */
  liveParcel?: boolean;
}) {
  const href = withParams(`${PATH}/${encodeURIComponent(p.product_id)}`, { country });
  const chip = stockChip(p);
  const estimating = estimate !== undefined;
  const market = estimating ? null : marketPrices(p, country);
  const base = baseCosts(p);
  const goods = market?.goodsCents ?? base.goodsCents ?? unitPriceCents(p);
  const landed = estimating
    ? estimate != null && goods != null ? goods + (base.processingCents ?? 0) + estimate : null
    : market?.landedCents ?? null;
  const stock = onHand(p);
  const img = imageUrl(p);
  const transit = market && market.daysMin != null && market.daysMax != null ? `${market.daysMin}–${market.daysMax} days` : null;
  const meta = [transit, stock != null ? `${stock.toLocaleString()} on hand` : null, p.min_order_qty > 1 ? `min ${p.min_order_qty.toLocaleString()} pc` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-card border border-line bg-white transition-shadow hover:shadow-[0_6px_20px_#142c5514]">
      <Link href={href} aria-label={p.title} className="relative block aspect-square bg-[linear-gradient(180deg,#F8FAFD_0%,#EEF2F8_100%)] p-3 @min-[640px]/workspace:p-4">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt="" className="h-full w-full object-contain mix-blend-multiply transition-transform duration-200 group-hover:scale-[1.03]" loading="lazy" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-[12px] text-[#6B7280]">{p.category ?? "Product photo"}</span>
        )}
        <span className="absolute left-2 top-2"><Chip tone={chip.tone}>{chip.label}</Chip></span>
      </Link>

      <div className="flex grow flex-col p-3">
        <h3 className="line-clamp-2 text-[13px] leading-[18px] font-[650]">
          <Link href={href} className="text-heading hover:text-primary">
            {p.title}
          </Link>
        </h3>
        <div className="mt-1 font-mono text-[11px] text-[#6B7280]">{sku(p)}</div>
        <div className="grow" />

        <div className="mt-3 flex items-end justify-between gap-2 border-t border-line pt-2.5">
          <div className="min-w-0">
            {estimating ? (
              <LiveLanded id={p.product_id} country={country} goodsCents={goods} processingCents={base.processingCents} estimateCents={estimate ?? null} hasParcel={liveParcel} />
            ) : (
              <>
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                  <Flag code={country} className="!h-[10px] !w-[14px]" /> Landed
                </div>
                <div className="text-[17px] font-bold leading-6 tabular-nums text-heading">{landed != null ? usd(landed) : "—"}</div>
              </>
            )}
          </div>
          <div className="shrink-0 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">Goods</div>
            <div className="text-[13px] font-semibold leading-6 tabular-nums text-heading">{goods != null ? usd(goods) : "—"}</div>
          </div>
        </div>
        {meta && <div className="mt-0.5 truncate text-[11px] text-[#6B7280]">{meta}</div>}

        <div className="mt-2.5 flex gap-1.5">
          <Link
            href={`${href}#profit`}
            className="inline-flex h-8 grow items-center justify-center rounded-control bg-primary px-2.5 text-[12px] font-semibold text-white hover:bg-primary-hover"
          >
            Price it
          </Link>
          <Link
            href={`${PATH}/${encodeURIComponent(p.product_id)}/sample?country=${country}`}
            className="inline-flex h-8 items-center justify-center rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[12px] font-semibold text-heading hover:border-navy"
          >
            Sample
          </Link>
        </div>
      </div>
    </article>
  );
}
