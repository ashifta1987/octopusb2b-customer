import { NAV, matchesPage } from "@/components/shell/nav";
import {customerProducts} from "@/lib/customer-products";
import Form from "next/form";
import {ResultMark} from "@/components/catalogue/ResultMark";
import {issuedStatuses} from "@/lib/statement";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { Chip, FilterTabs, firstParam, withParams } from "@/components/catalogue/parts";
import { Card, PageHead, TwoCol } from "@/components/detail";
import { getViewer } from "@/lib/viewer";
import Link from "next/link";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };
type Hit = { kind: "Product" | "Dropshipping" | "Turnkey" | "Order" | "Quote" | "Document"; title: string; sub: string; href: string };

/** Strip characters that carry meaning in PostgREST filters. */
function clean(q: string) {
  return q.replace(/[,()*%\\:"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

/**
 * Global search. There is no search function (GAPS #6), so this page runs a
 * few plain reads in parallel: products (public, by title), and — when signed
 * in with a company — orders, quotes and documents by their codes. RLS scopes
 * the org-scoped tables; no org filter is added here.
 */
export default async function SearchPage({ searchParams }: { searchParams: Promise<Search> }) {
  preloadShell();
  const sp = await searchParams;
  const q = clean(firstParam(sp.q) ?? "");
  const kind = firstParam(sp.kind) ?? "";
  const { supabase, user, orgIds } = await getViewer();
  const hits: Hit[] = [];
  const pages = user && q && !kind ? NAV.flatMap(group =>
    group.items.filter(item => matchesPage(item,group.group,q))
  ).slice(0,6) : [];
  let searchFailed=false;

  if (q) {
    const company = Boolean(user) && orgIds.length > 0;
    const [products, orders, quotes, docs, turnkey, stock] = await Promise.all([
      supabase.from("products").select("id, slug, title, moq, incoterm").ilike("title", `%${q}%`).limit(24)
        .returns<{ id: string; slug: string; title: string; moq: number; incoterm: string | null }[]>(),
      company
        ? supabase.from("orders").select("id, code, title, status").or(`code.ilike.*${q}*,title.ilike.*${q}*`).limit(10)
            .returns<{ id: string; code: string; title: string; status: string }[]>()
        : Promise.resolve({ data: [], error: null }),
      company
        ? supabase.from("quotes").select("id, code, status").ilike("code", `%${q}%`).limit(10).returns<{ id: string; code: string; status: string }[]>()
        : Promise.resolve({ data: [], error: null }),
      company
        ? supabase.from("documents").select("id, number, doc_type").in("org_id",orgIds).in("status",issuedStatuses).ilike("number", `%${q}%`).limit(10)
            .returns<{ id: string; number: string; doc_type: string }[]>()
        : Promise.resolve({ data: [], error: null }),
      supabase.from("turnkey_projects").select("project_id,title,category").ilike("title",`%${q}%`).limit(24).returns<{project_id:string;title:string;category:string|null}[]>(),
      user ? customerProducts(supabase,{p_search:q,p_page:1}) : Promise.resolve({data:[],error:null}),
    ]);
    for (const [n, r] of [["turnkey",turnkey],["dropshipping",stock],["products", products], ["orders", orders], ["quotes", quotes], ["documents", docs]] as const) {
      if(r.error)searchFailed=true;
      if (r.error) console.error(`[search] ${n} failed:`, r.error.message);
    }
    for (const p of products.data ?? []) hits.push({ kind: "Product", title: p.title, sub: `MOQ ${p.moq.toLocaleString()} · ${p.incoterm ?? "—"}`, href: `/sourcing/${encodeURIComponent(p.slug || p.id)}` });
    for (const d of stock.data??[]) hits.push({kind:"Dropshipping",title:d.title,sub:"Stock, shipping and margin",href:"/dropshipping/"+encodeURIComponent(d.product_id)});
    for (const t of turnkey.data??[]) hits.push({kind:"Turnkey",title:t.title,sub:t.category??"Project",href:"/turnkey/"+encodeURIComponent(t.project_id)});
    for (const o of orders.data ?? []) hits.push({ kind: "Order", title: o.code, sub: o.title, href: `/orders/${encodeURIComponent(o.code)}` });
    for (const x of quotes.data ?? []) hits.push({ kind: "Quote", title: x.code, sub: x.status, href: `/quotes/${encodeURIComponent(x.code)}` });
    for (const d of docs.data ?? []) hits.push({ kind: "Document", title: d.number, sub: d.doc_type, href: "/documents/"+d.id });
  }

  const kinds = ["Product", "Dropshipping", "Turnkey", "Order", "Quote", "Document"] as const;
  const rows = kind ? hits.filter((h) => h.kind === kind) : hits;

  return (
    <Shell>
      <PageHead title="Search" />
      <ResultMark count={rows.length} failed={searchFailed} query={q+kind}/>
      <Form data-search="" action="/search" className="mt-3 flex max-w-[760px] gap-2">
        <label htmlFor="sq" className="sr-only">
          Search
        </label>
        <input
          id="sq"
          name="q"
          type="search"
          autoFocus
          defaultValue={q}
          placeholder="Find pages, products, orders and documents"
          className="h-10 min-w-0 flex-1 rounded-control border border-[#CBD2DC] bg-white px-3 text-[13px]"
        />
        <button type="submit" className="inline-flex h-10 items-center rounded-button bg-primary px-4 text-[13px] font-semibold text-white hover:bg-primary-hover">
          Search
        </button>
      </Form>
      {pages.length > 0 && <nav aria-label="Matching pages" className="mt-4 flex flex-wrap items-center gap-2">
        <strong className="text-sm">Go to</strong>
        {pages.map(item => <Link prefetch={false} key={item.href} href={item.href} className="inline-flex min-h-10 items-center rounded-lg border border-line bg-white px-3 text-sm font-semibold text-primary hover:bg-blue-50">{item.label}</Link>)}
      </nav>}
      <TwoCol
        aside={
          <>
            <Card title="Shortcuts">
              <ul className="space-y-1.5 text-[13px]">
                {[
                  ["New request for quote", "/rfq"],
                  ["Top up the wallet", "/wallet/top-up"],
                  ["Request a product we do not list", "/dropship/new"],
                  ["Track a shipment", "/shipments"],
                ].map(([l, h]) => (
                  <li key={h}>
                    <Link href={h} className="text-primary">
                      {l}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Nothing here?">
              <p className="text-[12px] text-[#6B7280]">If no product matches, our China team can source it.</p>
              <div className="mt-2">
                <Link href="/rfq" className="text-[12px] font-semibold text-primary">
                  Request a product
                </Link>
              </div>
            </Card>
          </>
        }
      >
        {q ? (
          <>
            <p className="text-[12px] text-[#6B7280]">
              {hits.length} result{hits.length === 1 ? "" : "s"} for “{q}”
              {user && orgIds.length === 0 && " · join a company to search your orders and documents too"}
              {!user && " · sign in to search your orders and documents too"}
            </p>
            <FilterTabs
              tabs={[
                { label: "All", href: withParams("/search", { q }), count: hits.length, on: !kind },
                ...kinds.map((k) => ({ label: k==="Product"?"Sourcing":k==="Dropshipping"||k==="Turnkey"?k:`${k}s`, href: withParams("/search", { q, kind: k }), count: hits.filter((h) => h.kind === k).length, on: kind === k })),
              ]}
            />
            <ul className="rounded-card border border-line bg-white">
              {rows.length === 0 ? (
                <li className="p-4 text-[13px] text-[#6B7280]">{searchFailed?"Some results could not load. Try again.":"No matching records. Try fewer words or check the spelling."}</li>
              ) : (
                rows.map((h, i) => (
                  <li key={i} className="border-b border-[#EEF0F4] last:border-0">
                    <Link href={h.href} className="flex items-center gap-3 p-3 hover:bg-[#FAFBFD]">
                      <Chip tone={h.kind === "Product" ? "blue" : "grey"}>{h.kind==="Product"?"Sourcing":h.kind}</Chip>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-heading">{h.title}</span>
                        <span className="block truncate text-[12px] text-[#6B7280]">{h.sub}</span>
                      </span>
                    </Link>
                  </li>
                ))
              )}
            </ul>
          </>
        ) : (
          <p className="text-[13px] text-[#6B7280]">Find a page by name, search for a product, or enter an order, quote or document number.</p>
        )}
      </TwoCol>
    </Shell>
  );
}
