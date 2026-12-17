import { Shell } from "@/components/shell/Shell";
import {
  Chip,
  EmptyState,
  FilterTabs,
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
import { imageUrl, onHand, sku, stockChip, unitPriceCents, usd } from "@/lib/dropship";
import Link from "next/link";
import { cookies } from "next/headers";
import { DestinationPicker } from "@/components/catalogue/DestinationPicker";
import { COUNTRY_COOKIE, resolveDestination } from "@/lib/destination-memory";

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

  // URL choice, then the market remembered from the merchant's last visit,
  // then the UK default, then the first served market.
  const country = resolveDestination({
    param: countryParam,
    cookie: (await cookies()).get(COUNTRY_COOKIE)?.value,
    allowed: served.map((c) => c.country),
  }) ?? served[0].country;

  const { data, error } = await rpc(supabase, "get_dropship_catalogue", {
    p_country: country,
    p_page: page,
    ...(q ? { p_search: q } : {}),
  });

  if (error) {
    console.error("[dropship-catalogue] get_dropship_catalogue failed:", error.message);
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

  return (
    <>
      <FilterTabs
        tabs={[{ label: pages > 1 ? "Ready to ship on this page" : "Ready to ship", href: withParams(PATH, { country }), count: rows.length, on: true }]}
      />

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
          className="h-9 min-w-0 flex-[1_1_300px] rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        />
        <input type="hidden" name="country" value={country} />
        <div className="w-full sm:w-[260px]">
          <DestinationPicker
            compact
            showPostcode={false}
            label="Ships to"
            current={country}
            options={[...served]
              .sort((a, b) => countryName(a.country).localeCompare(countryName(b.country), "en"))
              .map((c) => ({ country: c.country, label: countryName(c.country), hasRoutes: true }))}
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

      <p className="mt-2 text-[12px] text-[#6B7280]">
        Product prices exclude shipping.
        Choose a product to calculate profit including shipping.
      </p>

      {error ? (
        <LoadFailed what="The dropship catalogue" />
      ) : rows.length === 0 ? (
        <EmptyState
          title={pages > 1 ? "No available products on this page. Try another page." : q ? `Nothing in stock matches “${q}”.` : "Nothing is in stock for this destination yet."}
          body="Try another search or destination."
        />
      ) : (
        <div className="mt-4 grid catalogue-grid gap-4">
          {rows.map((p) => (
          <DropshipCard key={p.product_id} p={p} country={country} />
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3.5 pb-3">
        <Pager page={page} pages={pages} hrefFor={hrefFor} />
      </div>
    </>
  );
}

function DropshipCard({ p, country }: { p: DropshipCatalogueRow; country: string }) {
  const href = withParams(`${PATH}/${encodeURIComponent(p.product_id)}`, { country });
  const chip = stockChip(p);
  const price = unitPriceCents(p);
  const stock = onHand(p);
  const img = imageUrl(p);

  return (
    <article className="flex flex-col overflow-hidden rounded-card border border-line bg-white">
      <div className="flex aspect-square items-center justify-center bg-[#F1F3F7] text-[12px] text-[#6B7280]">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={p.title} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          (p.category ?? "Product photo")
        )}
      </div>
      <div className="flex grow flex-col px-3.5 py-3">
        <Chip tone={chip.tone}>{chip.label}</Chip>
        <h3 className="mt-2 line-clamp-2 text-[13px] leading-[18px] font-[650]">
          <Link href={href} className="text-heading hover:text-primary">
            {p.title}
          </Link>
        </h3>
        <div className="mt-[3px] font-mono text-[11px] text-[#6B7280]">{sku(p)}</div>
        <div className="grow" />
        <div className="mt-2.5 text-[15px] font-bold text-heading tabular-nums">
          {price != null ? (
            <>
              {usd(price)}{" "}
              <span className="text-[11px] font-normal text-[#6B7280]">/ pc, ex-warehouse</span>
            </>
          ) : (
            <span className="text-[13px] font-[650]">Price on the product page</span>
          )}
        </div>
        <div className="mt-0.5 text-[11px] text-[#6B7280]">
          Minimum order {p.min_order_qty.toLocaleString()} pc
          {stock != null && <> · {stock.toLocaleString()} on hand</>}
        </div>
        <div className="mt-2.5 flex gap-[7px]">
          <Link
              href={`${href}#profit`}
            className="grow rounded-control bg-primary px-2.5 py-1.5 text-center text-[12px] font-semibold text-white hover:bg-primary-hover"
          >
              Profit calculator
          </Link>
        </div>
      </div>
    </article>
  );
}
