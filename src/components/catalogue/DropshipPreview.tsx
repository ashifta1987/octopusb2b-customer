import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Photo } from "./Photo";
import { EmptyState, LoadFailed, Pager, withParams } from "./parts";

type Card = { product_id: string; title: string; category: string | null; photo: string | null; total: number };
type ReadPreview = {
  rpc(name: "public_dropship_preview", params: {p_id: string | null; p_search: string; p_page: number}):
    PromiseLike<{data: Card[] | null; error: unknown}>;
};
const path = "/dropshipping";
const primary = "inline-flex min-h-12 items-center justify-center rounded-lg bg-navy px-4 text-sm font-semibold text-white hover:bg-primary";
const back = <Link href={path} className="inline-flex min-h-12 items-center text-sm font-semibold text-primary">Back to dropshipping</Link>;

export async function DropshipPreview({id, q = "", page = 1}: {id?: string; q?: string; page?: number}) {
  if (id !== undefined && !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
    return <><h1>Product unavailable</h1>{back}</>;
  }
  const client = await createClient() as unknown as ReadPreview;
  const {data, error} = await client.rpc("public_dropship_preview", {p_id: id ?? null, p_search: q, p_page: page});
  if (error || !data) return <><LoadFailed what="The dropshipping preview" />{back}</>;
  if (id) {
    const item = data[0];
    if (!item) return <><h1>Product unavailable</h1>{back}</>;
    return <>
      {back}
      <article className="grid gap-6 rounded-xl border border-line bg-white p-4 md:grid-cols-2 md:p-6">
        <div className="aspect-square overflow-hidden rounded-lg bg-slate-50">
          <Photo src={item.photo ?? ""} alt={item.title} hero className="h-full w-full object-contain" />
        </div>
        <div className="min-w-0 self-center">
          <p className="text-sm font-semibold text-primary">{item.category || "Dropshipping"}</p>
          <h1 className="my-3 break-words text-2xl font-bold text-heading">{item.title}</h1>
          <p className="mb-5 text-sm leading-6 text-slate-600">Sign in with Google to check price, available stock and shipping before you order a sample or import this product.</p>
          <Link prefetch={false} href={path + "/" + id + "?access=trade"} className={primary}>Continue with Google</Link>
        </div>
      </article>
    </>;
  }
  return <section aria-label="Public dropshipping preview">
    <p className="my-3 text-sm text-slate-600">Browse without an account. Sign in with Google for pricing, stock and requests.</p>
    <form action={path} role="search" className="mb-5 flex flex-wrap gap-2">
      <input type="search" name="q" aria-label="Search dropshipping products" maxLength={80} defaultValue={q} placeholder="Search products or categories" className="min-h-12 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-base" />
      <button type="submit" className={primary}>Search</button>
      {q && <Link href={path} className="inline-flex min-h-12 items-center px-3 text-primary">Clear</Link>}
    </form>
    {!data.length ? <EmptyState title={q ? "No matching products" : "No products on this page"} body="Try a different search or return to the catalogue." action={{label:"All products",href:path}} /> :
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {data.map((item,i)=><Link key={item.product_id} prefetch={false} href={path + "/" + item.product_id} className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-white p-3 hover:border-primary">
        <div className="aspect-square overflow-hidden rounded-lg bg-slate-50">
          <Photo src={item.photo ?? ""} alt="" hero={i===0} className="h-full w-full object-contain" />
        </div>
        <span className="mt-3 text-xs text-slate-600">{item.category || "Dropshipping"}</span>
        <h2 className="mb-4 mt-1 break-words text-sm font-semibold text-heading">{item.title}</h2>
        <span className="mt-auto text-sm font-semibold text-primary group-hover:underline">View product →</span>
      </Link>)}
    </div>}
    {data[0]?.total > 24 && <Pager page={page} pages={Math.ceil(data[0].total/24)} hrefFor={n=>withParams(path,{q,page:n})} />}
  </section>;
}
