import { StoreChoices } from "@/components/store-builder/StoreChoices";
import { PRODUCT_PAGE as PAGE_SIZE, HQ_BATCH, productPage } from "@/lib/catalogue-page";
import { Availability, productStock, type Stock } from "@/components/catalogue/HqFacts";
import { cardTitle } from '@/lib/catalogue-copy';
import { DropshipPreview } from "@/components/catalogue/DropshipPreview";
import Form from "next/form";
import {ResultMark} from "@/components/catalogue/ResultMark";
import {Photo} from "@/components/catalogue/Photo";
import {CatalogueTiming} from "@/components/catalogue/CatalogueTiming";
import {QuoteStart} from "@/components/catalogue/QuoteStart";
import {ProductLists,ProductActions} from "@/components/catalogue/Selection";
import {Refine,Filters} from "@/components/catalogue/Refine";
import {Suspense} from "react";
import { Shell, loadShell } from "@/components/shell/Shell";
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

import { type BrowserProduct } from "@/lib/customer-products";

import { imageUrl, onHand, sku, stockChip, unitPriceCents, usd } from "@/lib/dropship";
import { Flag } from "@/components/catalogue/DestinationPicker";
import Link from "next/link";
import { cookies } from "next/headers";
import { DestinationPicker } from "@/components/catalogue/DestinationPicker";
import { DestinationOnboarding } from "@/components/catalogue/DestinationOnboarding";
import { COUNTRY_COOKIE, POSTCODE_COOKIE, scopedPostcode, resolveDestination } from "@/lib/destination-memory";
import { destinations, needsPostcode, productParcel, validPostcode } from "@/lib/shipping-parcel";
import { samplePostcode } from "@/lib/sample-postcodes";
import { LiveLanded, LiveRatesProvider, LiveRatesStatus, type LiveItem } from "@/components/catalogue/LiveRates";

const regionNames = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
function countryName(code: string) {
  try { const n = regionNames?.of(code.toUpperCase()); return n && n.toUpperCase() !== code.toUpperCase() ? n : code; } catch { return code; }
}

export const dynamic = "force-dynamic";


const PATH = "/dropshipping";

type Search = { [key: string]: string | string[] | undefined };

export default async function DropshipCatalogue({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const sp = await searchParams;
  // Keep filtered catalogue links and pagination working inside both selling workflows.
  if (sp.channel !== "shopify" && sp.view !== "products" && !["country","q","category","stock","sort","page"].some(key => sp[key] !== undefined)) {
    return <Shell>
      <h1 className="mt-5 text-2xl font-bold text-heading">Dropshipping</h1>
      <p className="mt-2 text-sm text-slate-600">How would you like to sell?</p>
      <StoreChoices />
    </Shell>;
  }
  const q = firstParam(sp.q)?.trim().slice(0,80) ?? "";
  const category=firstParam(sp.category)?.trim().slice(0,200)??"";
  const stock=["available","low"].includes(firstParam(sp.stock)??"")?firstParam(sp.stock)!:"";
  const sort=["goods","name","landed"].includes(firstParam(sp.sort)??"")?firstParam(sp.sort)!:"";
  const page = pageParam(sp.page);

  const { user } = await getViewer();

  const filters={q,requested:page,category,stock,sort,countryParam:firstParam(sp.country)};
  // Overlap catalogue reads and header work.
  const products=user?loadProducts(filters):null;
  return (
    <Shell>
      <Header guest={!user} />
      <nav aria-label="Dropshipping tools" className="my-3 flex flex-wrap gap-x-5 text-sm font-semibold text-blue-800 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
        <Link href="/dropshipping">← Dropshipping</Link>
        <Link href="/dropship/pushed?tab=import">My Products</Link>
        <Link href="/integrations">Dropship via Shopify</Link>
        <Link href="/dropship/connected-sites/build">MCP AI Store Builder</Link>
      </nav>
      <TestingNotice />
      {sp.timings==="1" && <CatalogueTiming shipping/>}

      {!user ? (
        <DropshipPreview q={q} page={page} />

      ) : (
        <Suspense fallback={<p role="status" className="mt-4 rounded-xl bg-white p-5">Loading products and stock…</p>}>
          <Catalogue {...filters} products={products!} />
        </Suspense>
      )}
    </Shell>
  );
}

function TestingNotice() {
  return (
    <div
      role="note"
      aria-label="Catalogue testing mode"
      className="mb-4 flex items-start gap-3 rounded-card border border-[#C6DAF6] bg-[#EDF5FF] p-3 sm:items-center sm:px-4"
    >
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-navy text-white">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
          <path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5v4" />
        </svg>
      </span>
      <div className="min-w-0 text-sm leading-5">
        <strong className="block font-semibold text-navy">Testing mode</strong>
        <p className="mt-0.5 text-[#354867]">Explore the catalogue. More products are coming soon.</p>
      </div>
    </div>
  );
}

function Header({guest}: {guest: boolean}) {
  return (
    <>
      <div data-catalogue-title="dropshipping" className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Dropshipping catalogue</h1>
        {!guest && <>

        <Link className="inline-flex min-h-11 items-center rounded-lg border border-white bg-white px-3 text-sm font-semibold text-navy hover:underline sm:ml-auto" href="/shipments#shipping-calculator">Check shipping prices →</Link></>}
      </div>
    </>
  );
}

type FiltersInput={q:string;requested:number;category:string;stock:string;sort:string;countryParam?:string};
async function loadProducts({q,requested,category,stock,sort}:FiltersInput){
  const supabase=await createClient();
  type Result={rows:BrowserProduct[];categories:string[];total:number;page:number};
  const client = (supabase as unknown as {
    rpc(name:string,args:object):Promise<{data:Result|null;error:{message:string}|null}>
  });
  const read = (batch:number) => client.rpc("customer_catalogue_v1",{
    p_search:q, p_category:category, p_stock:stock, p_sort:sort, p_page:batch,
  });
  // The landed-price sort returns all matches for client-side ranking.
  return sort==="landed" ? read(1) : productPage<BrowserProduct>(requested,read,p=>p.product_id);

}

async function Catalogue({
  q, products,
  category,stock,sort,
  countryParam,
}: {
  q: string;
  products:ReturnType<typeof loadProducts>;category:string;stock:string;sort:string;
  countryParam: string | undefined;
}) {
  const supabase = await createClient();

  const jar = await cookies();
  const remembered = jar.get(COUNTRY_COOKIE)?.value;
  const {status,user,orgIds}=await loadShell();
  const memoryScope=user && orgIds.length===1 ? user.id+":"+orgIds[0] : "";
  const country = resolveDestination({
    param: countryParam,
    cookie: remembered,
    allowed: destinations,
    fallback: "GB",
  }) ?? "GB";
  const postcode=scopedPostcode(jar.get(POSTCODE_COOKIE)?.value,memoryScope,country);
  // First visit with nothing remembered and no market in the link: ask once.
  const askDestination = !remembered && !countryParam;
  const pickerOptions = [...destinations]
    .sort((a, b) => countryName(a).localeCompare(countryName(b), "en"))
    .map((c) => ({ country: c, label: countryName(c), hasRoutes: false }));
  const {data:catalogue,error}=await products;
  const data=catalogue?.rows??[];
  const live=sort==="landed";
  const page=live?1:catalogue?.page??1;
  if(error)console.error("[catalogue] filter lookup failed");

  // Cheapest rate-card shipping per product: the fallback when live is down.
  const estimates = (async()=>{
    const fallback = new Map<string, number>();
  for (let i=0; i<Math.min(data.length,PAGE_SIZE); i+=HQ_BATCH) {
    const client = supabase as unknown as {
      rpc(name: "customer_browser_freight", args: { p_country: string; p_products: string[] }):
        Promise<{ data: { product_id: string; shipping_cents: number | null }[] | null; error: { message: string } | null }>;
    };
    const res = await client.rpc("customer_browser_freight", { p_country: country, p_products: data.slice(i,i+HQ_BATCH).map((r) => r.product_id) });
    if (res.error) console.error("[dropship-catalogue] customer_browser_freight failed:", res.error.message);
    for (const e of res.data ?? []) if (e.shipping_cents != null) fallback.set(e.product_id, e.shipping_cents);
  }

  return fallback;
  })().catch(()=>new Map<string,number>());
  const rows = data ?? [];
  const total = catalogue?.total ?? 0;
  const pages = live?1:Math.ceil(total / PAGE_SIZE);
  const hrefFor = (p: number) => withParams(PATH, { country, q, category,stock,sort,page: p > 1 ? p : undefined });

  const marketLabel = countryName(country);
  const stockMap = rows.length ? await productStock(rows.filter(p=>!p.only_for_you).map(p=>p.product_id)) : new Map<string,Stock>();


  // Live carrier quotes: one parcel per card, priced in a single request
  // with up to 24 parcels per batch.
  const liveItems: LiveItem[] = rows.map((row) => {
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

  const scope=status==="verified" && user && orgIds.length===1 ? user.id+"."+orgIds[0] : "";
  // Keep external carrier latency outside the document response.
  return (
    <>
    <QuoteStart items={liveItems}/>
    <LiveRatesProvider scope={scope} key={JSON.stringify([country,postcode,q,page,category,stock,sort])} items={liveItems} estimates={estimates}>
      {askDestination && <DestinationOnboarding options={pickerOptions} />}
      <ProductLists/>
      <ResultMark count={total} failed={!!error} query={JSON.stringify([q,category,sort,stock,page])}/>
      <Form data-search="" data-sample-search="" action={PATH} role="search" className="mt-3.5 flex flex-wrap items-end gap-2">
        <label htmlFor="dq" className="sr-only">
          Search products
        </label>
        <input
          id="dq"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Search products or models" maxLength={80}
          className="h-9 min-w-0 flex-[1_1_260px] rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        />
        <input type="hidden" name="country" value={country} />
        <div className="w-full sm:w-[360px]">
          <DestinationPicker
            compact
            scope={memoryScope} postcode={postcode}
            label="Ships to"
            current={country}
            options={pickerOptions}
          />
        </div>
        <button type="submit" className={buttonClass.secondary}>
          Search
        </button>
        <Filters category={category} stock={stock} sort={sort} categories={catalogue?.categories??[]}/>
        {(category||q||stock||sort) && (
          <Link href={withParams(PATH, { country })} className="text-[12px] font-semibold text-primary">
            Reset filters
          </Link>
        )}
      </Form>

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-[13px] text-heading">
          <strong className="font-bold">{total.toLocaleString()}</strong>{" "}
          {total === 1 ? "product" : "products"} · Shipping destination{" "}
          <span className="inline-flex items-center gap-1.5 align-middle"><Flag code={country} /> <strong className="font-semibold">{marketLabel}</strong></span>
          {q && <> matching “{q}”</>}
          {pages > 1 && <span className="text-[#6B7280]"> · page {page} of {pages}</span>}
        </p>
        <p className="text-[12px] text-[#6B7280]">
          <LiveRatesStatus countryLabel={marketLabel} note={needsPostcode(country) && !(postcode && validPostcode(country, postcode)) ? `Indicative for ${samplePostcode(country)?.place ?? "a sample postcode"} ${samplePostcode(country)?.postcode ?? ""}; set your postcode on a product page.` : null} />
        </p>
      </div>

      {error ? (
        <LoadFailed what="The dropship catalogue" />
      ) : rows.length === 0 ? (
        <EmptyState
          title={category||q||stock?"No products match your filters.":"No products are published yet."}
          body="Try another search or check back later."
        />
      ) : (
        <Refine live={live} items={rows.map(p=>({
          id:p.product_id,
          sample:!p.only_for_you && p.stock_status!=="out" && p.stock_status!=="out_of_stock" &&
            stockMap.get(p.product_id)?.samples_available===true && stockMap.get(p.product_id)?.qc_passed!==false,
          price:p.goods_cents??unitPriceCents(p),processing:p.processing_cents}))}>
          {rows.map((p,index) => (
            <DropshipCard availability={p.only_for_you ? undefined : stockMap.get(p.product_id)} key={p.product_id} p={p} country={country} estimate={null} priority={index===0} liveParcel={!!liveItems[index]?.parcel} />
          ))}
        </Refine>
      )}

      {pages > 1 && (
        <div className="mt-4 flex flex-wrap items-center gap-3.5 pb-3">
          <Pager page={page} pages={pages} hrefFor={hrefFor} />
        </div>
      )}
    </LiveRatesProvider>
    </>
  );
}

function DropshipCard({ p, availability, country, estimate, priority, liveParcel = false }: {
  availability?: Stock;
  priority:boolean;
  p: BrowserProduct;
  country: string;
  /** Cheapest rate-card shipping in cents, the fallback when live is unavailable; null when none. */
  estimate: number | null;
  /** Whether a live carrier quote was requested for this card. */
  liveParcel?: boolean;
}) {
  const href = withParams(`${PATH}/${encodeURIComponent(p.product_id)}`, { country });
  const soldOut = p.stock_status === "out" || p.stock_status === "out_of_stock";
  const held = availability?.qc_passed === false;
  const chip = held ? {tone:"grey" as const,label:"QC hold"} : soldOut ? { tone: "grey" as const, label: "Out of stock" } : stockChip(p);
  const goods = p.goods_cents ?? unitPriceCents(p);
  const stock = onHand(p);
  const img = imageUrl(p);
  const meta = [!availability && stock != null ? `${stock.toLocaleString()} on hand` : null, p.min_order_qty > 1 ? `min ${p.min_order_qty.toLocaleString()} pc` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <article id={"sample-"+p.product_id} className="cc-drop">
      <Link prefetch={false} href={href} aria-label={p.title} className="cc-drop-photo">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <Photo sizes="(max-width: 640px) 95vw, 384px" src={img} alt="" className="h-full w-full object-contain mix-blend-multiply transition-transform duration-200 group-hover:scale-[1.03]" fetchPriority={priority?"high":"auto"} loading="lazy" decoding="async" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-[12px] text-[#6B7280]">{p.category ?? "Product photo"}</span>
        )}
        <span className="absolute left-2 top-2"><Chip tone={chip.tone}>{chip.label}</Chip></span>
      </Link>

      <div className="cc-drop-body">
        <span className="cc-category">{p.category || "Dropshipping"}</span>
        <h3>
          <Link prefetch={false} href={href} title={p.title} className="block min-h-9 text-heading hover:underline">
            {cardTitle(p.title)}
          </Link>
        </h3>
        <div className="mt-1 font-mono text-[11px] text-[#6B7280]">{sku(p)}</div>
        <div className="grow" />

        <div className="cc-prices mt-3 flex items-end justify-between gap-2 border-t border-line pt-2.5">
          <div className="min-w-0">
            <LiveLanded id={p.product_id} country={country} goodsCents={goods} processingCents={p.processing_cents} estimateCents={estimate ?? null} hasParcel={liveParcel} />
          </div>
          <div className="shrink-0 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">Goods</div>
            <div className="text-[13px] font-semibold leading-6 tabular-nums text-heading">{goods != null ? usd(goods) : "—"}</div>
          </div>
        </div>
        {meta && <div className="mt-0.5 truncate text-[11px] text-[#6B7280]">{meta}</div>}

        {!soldOut && <Availability item={availability}/>}
        <div className="cc-order-actions mt-2.5 flex flex-wrap gap-1.5">
          <Link
            prefetch={false} href={(soldOut || held)?`${href}#profit`:`${href}#store-import`}
            className="inline-flex min-h-11 grow items-center justify-center rounded-control bg-primary px-2.5 text-[12px] font-semibold text-white hover:bg-primary-hover"
          >
            {(soldOut || held)?"Check margin":"Review product"}
          </Link>
          {!soldOut && !held && availability?.samples_available !== false && <Link
            prefetch={false} href={`${PATH}/${encodeURIComponent(p.product_id)}/sample?country=${country}`}
            className={availability?.samples_available ? "cc-sample-buy grow" : "inline-flex min-h-11 items-center justify-center rounded-control border px-3 text-sm"}
          >
            {availability?.samples_available ? "Buy a Sample" : "Check samples"}
          </Link>}
        </div>
      </div>
      <ProductActions id={"d:"+p.product_id}/>
    </article>
  );
}
