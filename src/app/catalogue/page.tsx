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
import { money } from "@/lib/status";
import { CATEGORY_COLUMNS, PRODUCT_CARD_COLUMNS, type Category, type ProductCard } from "@/lib/types";
import Link from "next/link";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 24;
const PATH = "/catalogue";

const SORTS = {
  best: { label: "Best match" },
  price: { label: "Lowest price" },
  moq: { label: "Lowest MOQ" },
  lead: { label: "Fastest lead time" },
} as const;
type SortKey = keyof typeof SORTS;

/* Thresholds picked from the catalogue itself: MOQ runs 1–3,000 with a median
   of 100, lead time 0–45 days with a median of 15. "MOQ under 3,000" would
   match everything, so it is not offered. */
const MOQ_STEPS = [50, 100, 500, 1000] as const;
const LEAD_STEPS = [7, 15, 30, 45] as const;

function numParam(raw: string | undefined, allowed: readonly number[]): number | undefined {
  const n = Number(raw);
  return Number.isFinite(n) && allowed.includes(n) ? n : undefined;
}

type Search = { [key: string]: string | string[] | undefined };

/** Strip characters that carry meaning in a PostgREST `or=` filter. */
function cleanSearch(q: string) {
  return q.replace(/[,()*%\\:"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

/** An active filter, with the × removing just that one. */
function FilterChip({ label, href }: { label: string; href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 rounded-full border border-[#CBD2DC] bg-white px-2.5 py-1 text-[12px] text-[#374151] hover:border-primary"
    >
      {label}
      <span aria-hidden="true" className="text-[13px] text-[#9AA3AF]">
        ×
      </span>
      <span className="sr-only">Remove this filter</span>
    </Link>
  );
}

export default async function SourcingCatalogue({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const category = firstParam(sp.category) ?? "";
  const q = cleanSearch(firstParam(sp.q) ?? "");
  const sortParam = firstParam(sp.sort) ?? "best";
  const sort: SortKey = sortParam in SORTS ? (sortParam as SortKey) : "best";
  const page = pageParam(sp.page);
  const moqMax = numParam(firstParam(sp.moq), MOQ_STEPS);
  const leadMax = numParam(firstParam(sp.lead), LEAD_STEPS);

  const supabase = await createClient();

  // Public reads. RLS already restricts products to live, non-archived rows
  // with the supplier listing live. Do not add those filters here.
  let list = supabase.from("products").select(PRODUCT_CARD_COLUMNS, { count: "exact" });
  if (category) list = list.eq("category_id", category);
  if (q) list = list.or(`title.ilike.*${q}*,slug.ilike.*${q}*`);
  if (moqMax) list = list.lte("moq", moqMax);
  if (leadMax) list = list.lte("lead_time_days", leadMax);

  if (sort === "price") list = list.order("min_price_usd_cents", { ascending: true, nullsFirst: false });
  else if (sort === "moq") list = list.order("moq", { ascending: true, nullsFirst: false });
  else if (sort === "lead") list = list.order("lead_time_days", { ascending: true, nullsFirst: false });
  else list = list.order("featured", { ascending: false });
  list = list.order("created_at", { ascending: false });

  const from = (page - 1) * PAGE_SIZE;
  const [res, cats, facet] = await Promise.all([
    list.range(from, from + PAGE_SIZE - 1).returns<ProductCard[]>(),
    supabase.from("categories").select(CATEGORY_COLUMNS).returns<Category[]>(),
    // Just the category of every product, to count the tabs. One small column.
    supabase.from("products").select("category_id").returns<{ category_id: string | null }[]>(),
  ]);

  // Database errors go to the server log, never to the customer: the raw
  // message leaks column and policy names.
  if (res.error) console.error("[catalogue] products query failed:", res.error.message);
  if (cats.error) console.error("[catalogue] categories query failed:", cats.error.message);
  if (facet.error) console.error("[catalogue] category counts failed:", facet.error.message);

  const products = res.data ?? [];
  const total = res.count ?? 0;
  const pages = Math.ceil(total / PAGE_SIZE);

  const counts = new Map<string, number>();
  for (const r of facet.data ?? []) if (r.category_id) counts.set(r.category_id, (counts.get(r.category_id) ?? 0) + 1);
  const allCount = facet.data?.length ?? 0;
  const nameOf = new Map((cats.data ?? []).map((c) => [c.id, c.name]));
  const categories = [...counts.entries()]
    .filter(([id]) => nameOf.has(id))
    .sort((a, b) => b[1] - a[1] || (nameOf.get(a[0]) ?? "").localeCompare(nameOf.get(b[0]) ?? ""))
    .slice(0, 8);

  const keep = {
    category,
    q,
    sort: sort === "best" ? undefined : sort,
    moq: moqMax,
    lead: leadMax,
  };
  const anyFilter = Boolean(q || category || moqMax || leadMax);
  const hrefFor = (p: number) => withParams(PATH, { ...keep, page: p > 1 ? p : undefined });

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Sourcing catalogue</h1>
        <div className="grow" />
        <ButtonLink href="/cart">Quote list</ButtonLink>
        <ButtonLink href="/rfq" primary>
          New RFQ
        </ButtonLink>
      </div>

      <div className="mt-3">
        <CatalogueSwitcher active="sourcing" />
      </div>

      <p className="mt-1.5 text-[13px] text-[#6B7280]">
        Made to order by verified China factories. Each factory sets its own minimum and Incoterm — both shown on
        every product. For stock you can order a single piece at a time, see the dropship catalogue.
      </p>

      <FilterTabs
        tabs={[
          {
            label: "All products",
            href: withParams(PATH, { q, sort: keep.sort, moq: moqMax, lead: leadMax }),
            count: allCount,
            on: !category,
          },
          ...categories.map(([id, n]) => ({
            label: nameOf.get(id) ?? "",
            href: withParams(PATH, { category: id, q, sort: keep.sort, moq: moqMax, lead: leadMax }),
            count: n,
            on: category === id,
          })),
        ]}
      />

      <form action={PATH} className="mt-3.5 flex flex-wrap items-center gap-2">
        {category && <input type="hidden" name="category" value={category} />}
        <label htmlFor="cq" className="sr-only">
          Search the catalogue
        </label>
        <input
          id="cq"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Search the catalogue"
          className="h-9 min-w-0 flex-[1_1_300px] rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        />
        <label htmlFor="cs" className="text-[12px] text-[#6B7280]">
          Sort
        </label>
        <select
          id="cs"
          name="sort"
          defaultValue={sort}
          className="h-9 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        >
          {(Object.keys(SORTS) as SortKey[]).map((k) => (
            <option key={k} value={k}>
              {SORTS[k].label}
            </option>
          ))}
        </select>
        <label htmlFor="cm" className="text-[12px] text-[#6B7280]">
          MOQ
        </label>
        <select
          id="cm"
          name="moq"
          defaultValue={moqMax ?? ""}
          className="h-9 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        >
          <option value="">Any</option>
          {MOQ_STEPS.map((n) => (
            <option key={n} value={n}>
              under {n.toLocaleString()}
            </option>
          ))}
        </select>
        <label htmlFor="cl" className="text-[12px] text-[#6B7280]">
          Lead time
        </label>
        <select
          id="cl"
          name="lead"
          defaultValue={leadMax ?? ""}
          className="h-9 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        >
          <option value="">Any</option>
          {LEAD_STEPS.map((n) => (
            <option key={n} value={n}>
              under {n} days
            </option>
          ))}
        </select>
        <button type="submit" className={buttonClass.secondary}>
          Search
        </button>
      </form>

      {anyFilter && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {category && (
            <FilterChip
              label={`Category: ${nameOf.get(category) ?? "selected"}`}
              href={withParams(PATH, { q, sort: keep.sort, moq: moqMax, lead: leadMax })}
            />
          )}
          {moqMax && (
            <FilterChip
              label={`MOQ under ${moqMax.toLocaleString()}`}
              href={withParams(PATH, { category, q, sort: keep.sort, lead: leadMax })}
            />
          )}
          {leadMax && (
            <FilterChip
              label={`Lead time under ${leadMax} days`}
              href={withParams(PATH, { category, q, sort: keep.sort, moq: moqMax })}
            />
          )}
          {q && (
            <FilterChip
              label={`“${q}”`}
              href={withParams(PATH, { category, sort: keep.sort, moq: moqMax, lead: leadMax })}
            />
          )}
          <Link href={PATH} className="text-[12px] font-semibold text-primary">
            Clear all
          </Link>
        </div>
      )}

      <p className="mt-2 text-[12px] text-[#6B7280]">
        {products.length} of {total.toLocaleString()} products · prices are a starting tier and firm up on the quote
      </p>

      {res.error ? (
        <LoadFailed what="The catalogue" />
      ) : products.length === 0 ? (
        <EmptyState
          title={q ? `No product matches “${q}”.` : anyFilter ? "Nothing matches these filters." : "No products in this category yet."}
          body="Tell us what you are looking for and we will quote it against up to three factories."
          action={{ label: "Send an RFQ", href: "/rfq" }}
        />
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {products.map((p) => (
            <Link
              key={p.id}
              href={`/product/${p.slug ?? p.id}`}
              className="flex flex-col overflow-hidden rounded-card border border-line bg-white hover:border-primary"
            >
              <div className="aspect-square bg-[#F1F3F7]">
                {p.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.image_url} alt={p.title ?? ""} className="h-full w-full object-cover" loading="lazy" />
                ) : null}
              </div>
              <div className="flex flex-1 flex-col gap-1.5 p-3">
                <div className="line-clamp-2 text-[13px] font-semibold leading-snug text-heading">{p.title}</div>
                <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                  {p.ready_to_ship && <Chip tone="green">Ready to ship</Chip>}
                  {p.moq ? (
                    <Chip tone="grey">
                      MOQ {p.moq.toLocaleString()} {p.unit ?? "pcs"}
                    </Chip>
                  ) : null}
                  {p.lead_time_days ? <Chip tone="blue">{p.lead_time_days} days</Chip> : null}
                </div>
                <div className="flex items-baseline justify-between pt-1">
                  <span className="text-[13px] font-bold text-heading">
                    {p.min_price_usd_cents != null
                      ? `from ${money(p.min_price_usd_cents, p.currency)}`
                      : "Price on request"}
                  </span>
                  <span className="text-[11px] text-[#6B7280]">{p.incoterm ?? "—"}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-3.5 pb-3">
        <Pager page={page} pages={pages} hrefFor={hrefFor} />
      </div>
    </Shell>
  );
}
