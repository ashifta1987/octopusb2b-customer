import { Shell } from "@/components/shell/Shell";
import {
  ButtonLink,
  CatalogueSwitcher,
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
import { imageUrl, inStock, onHand, sku, stockChip, unitPriceCents, usd } from "@/lib/dropship";
import { countryName } from "@/lib/countries";
import Link from "next/link";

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
        <div className="grow" />
        <ButtonLink href="/dropship">My dropship store</ButtonLink>
        <ButtonLink href="/dropship/new" primary>
          Request a product
        </ButtonLink>
      </div>
      <div className="mt-3">
        <CatalogueSwitcher active="dropship" />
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

  const country = served.find((c) => c.country === countryParam)?.country ?? served[0].country;

  const { data, error } = await rpc(supabase, "get_dropship_catalogue", {
    p_country: country,
    p_page: page,
    ...(q ? { p_search: q } : {}),
  });

  if (error) {
    console.error("[dropship-catalogue] get_dropship_catalogue failed:", error.message);
  }

  const rows: DropshipCatalogueRow[] = data ?? [];
  const total = rows[0]?.total_count ?? 0;
  const pages = Math.ceil(total / PAGE_SIZE);
  const hrefFor = (p: number) => withParams(PATH, { country, q, page: p > 1 ? p : undefined });

  return (
    <>
      <FilterTabs
        tabs={[{ label: "All dropship stock", href: withParams(PATH, { country }), count: total, on: true }]}
      />

      <form action={PATH} className="mt-3.5 flex flex-wrap items-center gap-2">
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
        <label htmlFor="dc" className="text-[12px] text-[#6B7280]">
          Ships to
        </label>
        <select
          id="dc"
          name="country"
          defaultValue={country}
          className="h-9 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        >
          {served.map((c) => (
            <option key={c.country} value={c.country}>
              {countryName(c.country)}
            </option>
          ))}
        </select>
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
        {rows.length} of {total.toLocaleString()} · prices are goods only, ex-warehouse · shipping is
        added per order by the route your buyer picks · availability is shown per product, and the list
        includes items that are out of stock today
      </p>

      {error ? (
        <LoadFailed what="The dropship catalogue" />
      ) : rows.length === 0 ? (
        <EmptyState
          title={q ? `Nothing in stock matches “${q}”.` : "Nothing is in stock for this destination yet."}
          body="Ask us to carry it, or buy a run yourself and we store it."
          action={{ label: "Request a product", href: "/dropship/new" }}
        />
      ) : (
        <div className="mt-4 grid grid-cols-4 gap-3.5">
          {rows.map((p) => (
            <DropshipCard key={p.product_id} p={p} />
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3.5 pb-3">
        <div className="flex min-w-0 flex-[1_1_420px] flex-wrap items-center gap-3 rounded-card border border-line bg-white p-4">
          <div className="min-w-0 grow">
            <div className="text-[13px] font-[650] text-heading">Want something stocked that is not here?</div>
            <div className="text-[13px] text-[#6B7280]">
              Buy a run yourself and we store it, or ask us to carry it. Your own stock ships on the same
              rails and is never mixed with ours.
            </div>
          </div>
          <ButtonLink href="/dropship/new" primary>
            Request a product
          </ButtonLink>
        </div>
        <Pager page={page} pages={pages} hrefFor={hrefFor} />
      </div>
    </>
  );
}

function DropshipCard({ p }: { p: DropshipCatalogueRow }) {
  const href = `${PATH}/${encodeURIComponent(p.product_id)}`;
  const chip = stockChip(p);
  const price = unitPriceCents(p);
  const stock = onHand(p);
  const img = imageUrl(p);
  const available = inStock(p);
  // Pushing a listing to a store is offered only when there is stock behind it
  // AND a goods price to price it from. Anything else sends the buyer to ask.
  const canPush = available === true && price != null;
  const ask = `/support/new?dropship_product=${encodeURIComponent(p.product_id)}`;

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
          {/* A genuine US$ 0.00 is shown as such; only an absent price reads as unpriced. */}
          {price != null ? (
            <>
              {usd(price)}{" "}
              <span className="text-[11px] font-normal text-[#6B7280]">/ pc, ex-warehouse</span>
            </>
          ) : (
            <span className="text-[13px] font-[650] text-[#6B7280]">Price not published</span>
          )}
        </div>
        <div className="mt-0.5 text-[11px] text-[#6B7280]">
          Minimum order {p.min_order_qty.toLocaleString()} pc ·{" "}
          {stock != null
            ? `${stock.toLocaleString()} on hand`
            : available === false
              ? "none on hand"
              : "on-hand quantity not published"}
        </div>
        <div className="mt-2.5 flex gap-[7px]">
          {canPush ? (
            <Link
              href={href}
              className="grow rounded-control bg-primary px-2.5 py-1.5 text-center text-[12px] font-semibold text-white hover:bg-primary-hover"
            >
              Push to store
            </Link>
          ) : (
            <Link
              href={price == null ? ask : available === false ? ask : href}
              className="grow rounded-control border border-[#CBD2DC] bg-white px-2.5 py-1.5 text-center text-[12px] font-semibold text-[#374151] hover:bg-[#F8F9FB]"
            >
              {price == null ? "Request pricing" : available === false ? "Ask us to restock" : "Check availability"}
            </Link>
          )}
          <Link href={`${href}#routes`} className="px-2 py-1.5 text-[12px] font-semibold text-primary">
            Routes
          </Link>
        </div>
      </div>
    </article>
  );
}
