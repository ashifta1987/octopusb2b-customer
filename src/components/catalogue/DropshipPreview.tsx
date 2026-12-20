import { PRODUCT_PAGE, productPage } from "@/lib/catalogue-page";
import { SamplePitch } from "./SamplePitch";
import { pricedSample } from "./sample-offer";
import { Availability, ParcelFacts, publicDetails, productStock } from "./HqFacts";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { GuestSample, type SampleOffer } from "./GuestSample";
import { destinations } from "@/lib/shipping-parcel";
import { sampleId } from "@/lib/sample-route";
import { DEFAULT_COUNTRY, cleanCountry } from "@/lib/destination-memory";
import { Photo } from "./Photo";
import { EmptyState, LoadFailed, Pager, withParams } from "./parts";

type Card = SampleOffer & { product_id: string; title: string; category: string | null; photo: string | null; total: number };
type ReadPreview = {
  rpc(name: "public_sample_offers", params: {p_id: string | null; p_search: string; p_page: number}):
    PromiseLike<{data: Card[] | null; error: unknown}>;
};
const path = "/dropshipping";
const primary = "inline-flex min-h-12 items-center justify-center rounded-lg bg-navy px-4 text-sm font-semibold text-white hover:bg-primary";
const back = <Link href={path} className="inline-flex min-h-12 items-center text-sm font-semibold text-primary">← Back to dropshipping</Link>;

export async function DropshipPreview({id, q = "", page = 1, country}: {id?: string; country?: string; q?: string; page?: number}) {
  if (id !== undefined && !sampleId.test(id)) {
    return <><h1>Product unavailable</h1>{back}</>;
  }
  const client = await createClient() as unknown as ReadPreview;
  const read = (batch:number) => client.rpc("public_sample_offers", {p_id: id ?? null, p_search: q, p_page: batch});
  const {data, error} = id ? await read(1) : await productPage<Card>(page, async batch => {
    const result = await read(batch);
    return {
      data: result.data ? {rows:result.data,total:Number(result.data[0]?.total ?? 0)} : null,
      error: result.error ? {message:"Preview unavailable"} : null,
    };
  }, item=>item.product_id).then(result=>({data:result.data?.rows,error:result.error}));
  if (error || !data) return <><LoadFailed what="The dropshipping preview" />{back}</>;
  if (id) {
    const item = data[0];
    if (!item || item.product_id !== id) return <><h1>Product unavailable</h1>{back}</>;
    const {stock,info}=await publicDetails(id);
    const names = new Intl.DisplayNames(["en"], {type:"region"});
    const countries = destinations.map((code): [string,string] => [code, names.of(code) || code])
      .sort((a,b) => a[1].localeCompare(b[1], "en"));
    const initial = cleanCountry(country) ?? DEFAULT_COUNTRY;
    return <>
      {back}
      <article className="cc-project-hero">
        <div className="aspect-[4/3] self-start overflow-hidden rounded-lg bg-slate-50 md:sticky md:top-6 md:aspect-square">
          <Photo sizes="(min-width: 1600px) 750px, (min-width: 768px) 48vw, 96vw" src={item.photo ?? ""} alt={item.title} hero className="h-full w-full object-contain" />
        </div>
        <div className="cc-buy">
          <p className="text-sm font-semibold text-primary">{item.category || "Dropshipping"}</p>
          <h1 data-catalogue-title="dropshipping" style={{ color: "var(--catalogue-title)" }} className="my-3 break-words text-2xl font-bold text-heading">{item.title}</h1>
          <ParcelFacts info={info}/><Availability item={stock}/>
          {stock?.samples_available && stock.qc_passed !== false && pricedSample(item) && <SamplePitch detail href="#sample-options"/>}
          {info?.description && <p>{info.description}</p>}
          {stock?.qc_passed !== false && stock?.samples_available === true && <GuestSample id={id} offer={item} countries={countries} country={destinations.includes(initial) ? initial : DEFAULT_COUNTRY} />}
          <Link prefetch={false} href={path + "/" + id + "?access=trade"} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-primary">Sign in to import this product →</Link>
        </div>
      </article>
    </>;
  }
  const stocks = await productStock(data.map(row=>row.product_id));
  const eligible = (item:Card) => {
    const stock = stocks.get(item.product_id);
    return stock?.samples_available === true && stock.qc_passed !== false && pricedSample(item);
  };
  const firstSample = data.find(eligible);
  return <section aria-label="Public dropshipping preview">
    <p className="my-3 text-sm text-slate-600">Compare unit prices and sample fees. Sign in with Google at checkout to review delivery options.</p>
    <form action={path} role="search" className="mb-5 flex flex-wrap gap-2">
      <input type="search" name="q" aria-label="Search dropshipping products" maxLength={80} defaultValue={q} placeholder="Search products or categories" className="min-h-12 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-base" />
      <button type="submit" className={primary}>Search</button>
      {q && <Link href={path} className="inline-flex min-h-12 items-center px-3 text-primary">Clear</Link>}
    </form>
    {firstSample && <SamplePitch href={"#sample-"+firstSample.product_id}/>}
    {!data.length ? <EmptyState title={q ? "No matching products" : "No products on this page"} body="Try a different search or return to the catalogue." action={{label:"All products",href:path}} /> :
    <div className="cc-drop-grid">
      {data.map((item,i)=><Link id={"sample-"+item.product_id} key={item.product_id} prefetch={false} href={path + "/" + item.product_id} className="cc-drop">
        <div className="cc-drop-photo">
          <Photo src={item.photo ?? ""} alt="" hero={i===0} className="h-full w-full object-contain" />
        </div>
        <div className="cc-drop-body"><span className="cc-category">{item.category || "Dropshipping"}</span>
        <h2 className="mb-4 mt-1 break-words text-sm font-semibold text-heading">{item.title}</h2>
        <div className="mt-auto">
          {item.unit_cents && Number.isSafeInteger(item.unit_cents) && item.unit_cents > 0
            ? <p className="mb-1 text-base font-bold tabular-nums text-heading">From US${(item.unit_cents / 100).toFixed(2)} <span className="text-xs font-normal">/ unit</span></p>
            : <p className="mb-1 text-sm text-slate-600">Price on request</p>}
          <Availability item={stocks.get(item.product_id)}/>{eligible(item) ? <span className="cc-sample-buy">Buy a Sample →</span> : <span className="cc-start">View product →</span>}
        </div>
        </div>
      </Link>)}
    </div>}
    {data[0]?.total > PRODUCT_PAGE && <Pager page={page} pages={Math.ceil(data[0].total/PRODUCT_PAGE)} hrefFor={n=>withParams(path,{q,page:n})} />}
  </section>;
}
