import { PRODUCT_PAGE as PAGE_SIZE, HQ_BATCH, productPage, sourcingSeed } from "@/lib/catalogue-page";
import { cardTitle, orderQuantity } from '@/lib/catalogue-copy';
import Form from "next/form";
import {ResultMark} from "@/components/catalogue/ResultMark";
import {Photo} from "@/components/catalogue/Photo";
import {CatalogueTiming} from "@/components/catalogue/CatalogueTiming";
import {ProductLists,ProductActions} from "@/components/catalogue/Selection";
import { Shell, preloadShell } from "@/components/shell/Shell";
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
import type { ProductCard } from "@/lib/types";
import { getCatalogueFacets } from "@/lib/public-data";
import Link from "next/link";

export const dynamic = "force-dynamic";


const PATH = "/sourcing";

const SORTS = {
  shuffle: { label: "Shuffle" },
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
  preloadShell();
  const sp = await searchParams;
  const rawCategory=firstParam(sp.category) ?? "";
  const category=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(rawCategory)?rawCategory:"";
  const q = cleanSearch(firstParam(sp.q) ?? "");
  const ready=firstParam(sp.ready)==="1"?"1":undefined;
  const sortParam = firstParam(sp.sort) ?? (q ? "best" : "shuffle");
  const sort: SortKey = q && sortParam === "shuffle" ? "best" : Object.hasOwn(SORTS,sortParam) ? (sortParam as SortKey) : "best";
  const page = pageParam(sp.page);
  const moqMax = numParam(firstParam(sp.moq), MOQ_STEPS);
  const leadMax = numParam(firstParam(sp.lead), LEAD_STEPS);

  const supabase = await createClient();
  const seed = sort === "shuffle" ? sourcingSeed(firstParam(sp.mix)) : undefined;

  // Use the caller’s RLS-filtered offsets for every batch.
  const client=supabase as unknown as {
    rpc(name:"customer_sourcing_page_v1",args:Record<string,unknown>):PromiseLike<{
      data:{total:number;rows:ProductCard[]}|null;error:{message:string}|null
    }>;
  };
  const [res, facets] = await Promise.all([
    productPage<ProductCard>(page, batch=>client.rpc("customer_sourcing_page_v1",{
      p_words:q.split(" ").filter(Boolean).slice(0,10), p_category:category||null,
      p_ready:!!ready, p_moq:moqMax??null, p_lead:leadMax??null,
      p_sort:sort==="shuffle" ? "best" : sort, p_offset:(batch-1)*HQ_BATCH
    }), item=>item.id, seed),
    getCatalogueFacets(),
  ]);

  // Database errors go to the server log, never to the customer: the raw
  // message leaks column and policy names.
  if (res.error) console.error("[catalogue] products query failed:", res.error.message);

  const products = res.data?.rows ?? [];
  const total = res.data?.total ?? 0;
  const pages = Math.ceil(total / PAGE_SIZE);

  const counts = new Map(Object.entries(facets.counts));
  const allCount = facets.total;
  const nameOf = new Map(Object.entries(facets.names));
  const categories = [...counts.entries()]
    .filter(([id]) => nameOf.has(id))
    .sort((a, b) => b[1] - a[1] || (nameOf.get(a[0]) ?? "").localeCompare(nameOf.get(b[0]) ?? ""))
    .slice(0, 8);

  const keep = {
    ready,
    category,
    q,
    sort,
    mix:seed,
    moq: moqMax,
    lead: leadMax,
  };
  const anyFilter = Boolean(ready || q || category || moqMax || leadMax);
  const hrefFor = (p: number) => withParams(PATH, { ...keep, page: p > 1 ? p : undefined });

  return (
    <Shell>
      {sp.timings==="1" && <CatalogueTiming/>}
      <div data-catalogue-title="sourcing" className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Product sourcing</h1>
        <div className="grow" />
        <ButtonLink href="/cart">Quote list</ButtonLink>
        <ButtonLink href="/rfq" primary>
          Request a quote
        </ButtonLink>
      </div>

      <div className="mt-3">
        <CatalogueSwitcher active="sourcing" />
      </div>

      <p className="mt-1.5 text-[13px] text-[#6B7280]">
        Compare factory minimums, production times and trade terms. Add products to your quote cart for a bulk enquiry.
      </p>

      <ProductLists />
      <FilterTabs
        tabs={[
          {
            label: "All products",
            href: withParams(PATH, { ready, q, sort: keep.sort, moq: moqMax, lead: leadMax }),
            count: allCount,
            on: !category,
          },
          ...categories.map(([id, n]) => ({
            label: nameOf.get(id) ?? "",
            href: withParams(PATH, { ready, category: id, q, sort: keep.sort, moq: moqMax, lead: leadMax }),
            count: n,
            on: category === id,
          })),
        ]}
      />

      <ResultMark count={total} failed={!!res.error} query={JSON.stringify([q,category,sort,ready,moqMax,leadMax,page])}/>
      <Form data-search="" action={PATH} className="mt-3.5 flex flex-wrap items-center gap-2">

        <label htmlFor="cq" className="sr-only">
          Search the catalogue
        </label>
        <input
          id="cq"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Search products"
          className="h-9 min-w-0 flex-[1_1_300px] rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        />
        <select name="category" aria-label="All categories" defaultValue={category} className="min-h-10 max-w-full rounded-lg border border-line bg-white px-2 text-sm">
          <option value="">All categories</option>
          {[...nameOf.entries()].filter(([id])=>counts.has(id)).sort((a,b)=>a[1].localeCompare(b[1])).map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select>
        <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" name="ready" value="1" defaultChecked={!!ready}/> Ready to ship</label>
        <label htmlFor="cs" className="text-[12px] text-[#6B7280]">
          Sort
        </label>
        <select
          id="cs"
          name="sort"
          defaultValue={sort}
          className="h-9 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        >
          {(Object.keys(SORTS) as SortKey[]).filter(k=>!q || k!=="shuffle").map((k) => (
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
              up to {n.toLocaleString()}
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
              up to {n} days
            </option>
          ))}
        </select>
        <button type="submit" className={buttonClass.secondary}>
          Search
        </button>
      </Form>

      {anyFilter && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {ready&&<FilterChip label="Ready to ship" href={withParams(PATH,{...keep,ready:undefined})}/>}
          {category && (
            <FilterChip
              label={`Category: ${nameOf.get(category) ?? "selected"}`}
              href={withParams(PATH, { ready, q, sort: keep.sort, moq: moqMax, lead: leadMax })}
            />
          )}
          {moqMax && (
            <FilterChip
              label={`Minimum order up to ${moqMax.toLocaleString()}`}
              href={withParams(PATH, { ready, category, q, sort: keep.sort, lead: leadMax })}
            />
          )}
          {leadMax && (
            <FilterChip
              label={`Lead time up to ${leadMax} days`}
              href={withParams(PATH, { ready, category, q, sort: keep.sort, moq: moqMax })}
            />
          )}
          {q && (
            <FilterChip
              label={`“${q}”`}
              href={withParams(PATH, { ready, category, sort: keep.sort, moq: moqMax, lead: leadMax })}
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
          action={{ label: "Request a quote", href: "/rfq" }}
        />
      ) : (
        <div className="cc-grid cc-sourcing-grid mt-4">
          {products.map((p,i) => (
            <article key={p.id} className="cc-card">
              <Link prefetch={false} href={`/sourcing/${p.slug ?? p.id}`} className="cc-main">
                <div className="cc-photo">
                  {p.image_url ? <Photo sizes="(max-width: 600px) 46vw, (max-width: 1024px) 25vw, 16vw" src={p.image_url} alt="" loading="lazy" fetchPriority={i===0?"high":"auto"} decoding="async" /> : "Photo unavailable"}
                </div>
                <h2 title={p.title}>{cardTitle(p.title)}</h2>
                <dl className="cc-terms">
                  <div><dt>Price from</dt><dd>{p.min_price_usd_cents != null && p.min_price_usd_cents>0 ? money(p.min_price_usd_cents, "USD") : "On request"}</dd></div>
                  <div><dt>Minimum order</dt><dd>{p.moq ? orderQuantity(p.moq,p.unit) : "On request"}</dd></div>
                </dl>
                {(p.ready_to_ship || p.incoterm || !!p.lead_time_days) && <div className="cc-flags">
                  {p.ready_to_ship && <Chip tone="green">Ready to ship</Chip>}
                  {p.incoterm && <span>{p.incoterm}</span>}
                  {!!p.lead_time_days && <span>{p.lead_time_days} days</span>}
                </div>}
                <strong className="cc-open">View product <span aria-hidden>↗</span></strong>
              </Link>
              <ProductActions id={"w:"+p.id}/>
            </article>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-3.5 pb-3">
        <Pager page={page} pages={pages} hrefFor={hrefFor} />
      </div>
    </Shell>
  );
}
