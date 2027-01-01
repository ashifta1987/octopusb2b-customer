import { SourcingSteps } from "@/components/SourcingSteps";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { historyPhotos } from "@/lib/product-previews";
import { Shell } from "@/components/shell/Shell";
import { buttonClass, ButtonLink, Chip, EmptyState, FilterTabs, LoadFailed, type Tone, firstParam, withParams } from "@/components/catalogue/parts";
import { Table, formatDate } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { isObj } from "@/lib/untyped";
import { rpc } from "@/lib/rpc";
import { humanise, pledgeStatus, rfqStatus } from "@/lib/status";
import {
  PLEDGE_COLUMNS,
  POOL_REF_COLUMNS,
  RFQ_COLUMNS,
  type PledgeRow,
  type PoolRef,
  type RfqRow,
} from "@/lib/types";
import Link from "next/link";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

type Item = {
  key: string;
  ref: string;
  path: "rfq" | "pool" | "sample" | "dropship" | "shipment";
  product: string;
  image?: string;
  sent: string | null;
  status: { label: string; tone: Tone };
  who: string;
  href: string;
  cta: string;
};

const PATHS = [
  { key: "rfq", label: "Quote request" },
  { key: "pool", label: "Group order" },
  { key: "sample", label: "Samples" },
  { key: "dropship", label: "Dropship" },
  { key: "shipment", label: "Shipment requests" },
] as const;
const PATH_LABEL: Record<Item["path"], string> = { rfq: "Bulk quote", pool: "Group order", sample: "Sample", dropship: "Dropship", shipment: "Warehouse shipment" };

const actions = {
  rfq: { href: "/rfq", label: "Request a quote", hint: "Choose a sourcing product or describe what you need." },
  sample: { href: "/sample", label: "Find a sample", hint: "Browse samples and review delivery costs before ordering." },
  shipment: { href: "/warehouse/shipment", label: "Request shipment", hint: "Your warehouse shipment requests and replies will appear here." },
  dropship: { href: "/dropship/new", label: "Request dropshipping", hint: "Tell us which product you want to sell in your store." },
  pool: { href: "/pools", label: "Browse group orders", hint: "Join a group order to combine quantities with other buyers." },
};
function actionFor(path: string) {
  return PATHS.some(p => p.key === path) ? actions[path as keyof typeof actions] : actions.rfq;
}

export default async function RequestsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const selected = firstParam(sp.path);
  const path = PATHS.find(p => p.key === selected)?.key ?? "";
  const q = (firstParam(sp.q) ?? "").trim().toLowerCase();
  const { supabase, user, orgIds } = await getViewer();

  return (
    <Shell>
      <div data-catalogue-title={path === "rfq" ? "sourcing" : undefined} className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">{path === "rfq" ? "Quote requests" : "Requests"}</h1>
        <div className="grow" />
        {!path && <ButtonLink href="/warehouse/shipment">Request shipment</ButtonLink>}
        <ButtonLink href={actionFor(path).href} primary>{actionFor(path).label}</ButtonLink>
      </div>
      {path === "rfq" && <SourcingSteps current="Request" />}
      {!user ? (
        <SignInState what="your requests" />
      ) : orgIds.length === 0 ? (
        <NoCompanyState what="Requests" />
      ) : (
        <List supabase={supabase} path={path} q={q} />
      )}
    </Shell>
  );
}

async function List({
  supabase,
  path,
  q,
}: {
  supabase: Awaited<ReturnType<typeof getViewer>>["supabase"];
  path: string;
  q: string;
}) {
  // rfqs and pool_pledges are org-scoped tables (RLS). Samples and dropship
  // requests come from their own list functions.
  const [rfqs, pledges, samples, dsReqs, shipments] = await Promise.all([
    supabase.from("rfqs").select(RFQ_COLUMNS).order("created_at", { ascending: false }).limit(200).returns<RfqRow[]>(),
    supabase.from("pool_pledges").select(PLEDGE_COLUMNS).order("joined_at", { ascending: false }).limit(100).returns<PledgeRow[]>(),
    rpc(supabase, "list_my_dropship_sample_orders", {}),
    rpc(supabase, "list_my_dropship_requests"),
    rpc(supabase,"my_org_id").then(({data,error})=>data ? rpc(supabase,"wh_portal_support",{p_org:data}) : {data:null,error}),
  ]);
  for (const [n, r] of [["rfqs", rfqs], ["pool_pledges", pledges], ["list_my_dropship_sample_orders", samples], ["list_my_dropship_requests", dsReqs]] as const) {
    if (r.error) console.error(`[requests] ${n} failed:`, r.error.message);
  }
  if (path==="shipment" && shipments.error) return <LoadFailed what="Shipment requests" />;
  if (rfqs.error && pledges.error && samples.error && dsReqs.error && shipments.error) return <LoadFailed what="Your requests" />;

  // Pool titles: pools is public, products is public.
  const poolIds = [...new Set((pledges.data ?? []).map((p) => p.pool_id))];
  const rfqIds=(rfqs.data ?? []).map(r=>r.id);
  const [pools,attachments] = await Promise.all([
    poolIds.length
    ? supabase.from("pools").select(POOL_REF_COLUMNS).in("id", poolIds).returns<PoolRef[]>()
    : { data: [] as PoolRef[], error: null },
    rfqIds.length ? (supabase as unknown as import("@supabase/supabase-js").SupabaseClient)
    .from("customer_rfq_files").select("id,rfq_id,filename").in("rfq_id",rfqIds)
    .returns<{id:string;rfq_id:string;filename:string}[]>() : {data:[],error:null},
  ]);
  if (pools.error) console.error("[requests] pools lookup failed:", pools.error.message);
  const productIds = [...new Set((pools.data ?? []).map((p) => p.product_id))];
  const titles = productIds.length
    ? await supabase.from("products").select("id, title").in("id", productIds).returns<{ id: string; title: string }[]>()
    : { data: [] as { id: string; title: string }[], error: null };
  const poolById = new Map((pools.data ?? []).map((p) => [p.id, p]));
  const titleById = new Map((titles.data ?? []).map((p) => [p.id, p.title]));

  const [photos, dropshipPhotos] = await Promise.all([
    historyPhotos(supabase, [...productIds, ...(rfqs.data ?? []).map(r => r.product_id)]),
    historyPhotos(supabase, [...(samples.data ?? []).map(s => s.product_id), ...(dsReqs.data ?? []).map(d => d.dropship_product_id)], true),
  ]);
  const items: Item[] = [
    ...(rfqs.data ?? []).map((r): Item => {
      const st = rfqStatus(r.status);
      return {
        key: `rfq-${r.id}`,
        ref: r.code,
        path: "rfq",
        product: r.title,
        image: photos.get(r.product_id ?? ''),
        sent: r.created_at,
        status: st,
        who: st.who,
        href: withParams("/quotes", { rfq: r.code }),
        cta: r.status === "quoted" ? "Review quote" : "Open",
      };
    }),
    ...(pledges.data ?? []).map((p): Item => {
      const pool = poolById.get(p.pool_id);
      const pct = pool && pool.target_qty > 0 ? Math.round((pool.filled_qty / pool.target_qty) * 100) : null;
      const st = pledgeStatus(p.status);
      return {
        key: `pool-${p.id}`,
        ref: pool?.code ?? "Pool",
        path: "pool",
        image: photos.get(pool?.product_id ?? ''),
        product: (pool && titleById.get(pool.product_id)) ?? "—",
        sent: p.joined_at,
        status: pct != null && p.status === "pending" ? { label: `${pct}% filled`, tone: "amber" } : st,
        who: "Other buyers",
        href: pool ? `/pools/${encodeURIComponent(pool.code)}` : "/pools",
        cta: "View pool",
      };
    }),
    ...(samples.data ?? []).map((s): Item => ({
      key: `smp-${s.store_order_id}`,
      ref: s.order_number,
      path: "sample",
      product: s.title_snapshot,
      image: dropshipPhotos.get(s.product_id),
      sent: s.created_at,
      status: { label: humanise(s.merchant_status), tone: s.delivered_at ? "green" : "blue" },
      who: s.delivered_at ? "—" : "Courier",
      href: `/dropship/orders/${encodeURIComponent(s.order_number)}`,
      cta: s.tracking_no ? "Track" : "Open",
    })),
    ...(Array.isArray(shipments.data)?shipments.data:[]).flatMap((r):Item[]=>{
      if(!isObj(r)||r.kind!=="shipment"||typeof r.id!=="string"||typeof r.code!=="string"||
         typeof r.status!=="string"||typeof r.subject!=="string") return [];
      const done=["closed","resolved"].includes(r.status);
      const sea=typeof r.sea_state==="string"?r.sea_state:"";
      const label=sea==="approved"?"Freight approved":sea==="offered"?"Quote ready":sea==="estimate"?"Estimate ready":sea==="expired"?"Quote expired":"";
      return [{key:"ship-"+r.id,ref:r.code,path:"shipment",product:r.subject,
        sent:typeof r.created_at==="string"?r.created_at:null,
        status:{label:done?humanise(r.status):label||(r.status==="new"?"Requested":humanise(r.status)),tone:done?"grey":sea==="approved"?"green":"blue"},
        who:done?"—":sea==="estimate"?"—":r.status==="waiting_customer"?"You":"Warehouse",
        href:"/support/"+encodeURIComponent(r.id),cta:!done&&sea==="offered"?"Review quote":"View request"}];
    }),
    ...(dsReqs.data ?? []).map((d): Item => ({
      key: `drp-${d.rfq_id}`,
      ref: d.rfq_code,
      path: "dropship",
      product: d.title,
      image: dropshipPhotos.get(d.dropship_product_id),
      sent: d.created_at,
      status: { label: d.merchant_label || humanise(d.merchant_status), tone: "blue" },
      who: "—",
      href: d.dropship_product_id ? `/dropshipping/${encodeURIComponent(d.dropship_product_id)}` : "/dropship",
      cta: d.dropship_product_id ? "View product" : "My stores",
    })),
  ].sort((a, b) => (b.sent ?? "").localeCompare(a.sent ?? ""));

  const counts = new Map<string, number>();
  for (const i of items) counts.set(i.path, (counts.get(i.path) ?? 0) + 1);

  const rows = items
    .filter((i) => !path || i.path === path)
    .filter((i) => !q || i.ref.toLowerCase().includes(q) || i.product.toLowerCase().includes(q));

  return (
    <>
      {shipments.error && <LoadFailed what="Shipment requests" />}
      <FilterTabs
        tabs={[
          { label: "All", href: withParams("/requests", { q: q || undefined }), count: items.length, on: !path },
          ...PATHS.map((p) => ({
            label: p.label,
            href: withParams("/requests", { path: p.key, q: q || undefined }),
            count: counts.get(p.key) ?? 0,
            on: path === p.key,
          })),
        ]}
      />
      <form action="/requests" className="mt-3.5 flex flex-wrap items-center gap-2">
        {path && <input type="hidden" name="path" value={path} />}
        <label htmlFor="rs" className="sr-only">
          Search requests
        </label>
        <input
          id="rs"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Search reference or product"
          className="h-9 min-w-0 flex-[1_1_300px] rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        />
        <button type="submit" className={buttonClass.secondary}>Search</button>
        {q && (
          <Link href={withParams("/requests", { path: path || undefined })} className="text-[12px] font-semibold text-primary">
            Clear
          </Link>
        )}
      </form>

      <div className="mt-4">
        {rows.length === 0 ? (
          <EmptyState
            title={q || path ? "No requests match." : "No requests yet."}
            body={q ? "Try another reference or clear the search." : actionFor(path).hint}
            action={q ? { href: withParams("/requests", {path: path || undefined}), label: "Clear search" } : actionFor(path)}
          />
        ) : (
          <div className="request-history">
          <Table
            caption="Your requests, newest first"
            head={[
              { label: "Reference" },
              { label: "Path" },
              { label: "Product" },
              { label: "Sent" },
              { label: "Status" },
              { label: "Waiting on" },
              { label: "", align: "right" },
            ]}
          >
            {rows.map((r) => (
              <tr key={r.key}>
                <td>
                  <Link href={r.href} className="font-semibold text-primary">
                    {r.ref}
                  </Link>
                  {r.path==="rfq" && attachments.data?.filter(f=>"rfq-"+f.rfq_id===r.key).map(f=>(
                    <a key={f.id} href={"/api/rfq-files/"+f.id} download className="mt-1 block max-w-52 truncate py-1 text-xs text-indigo-800 underline" title={f.filename}>↓ {f.filename}</a>
                  ))}
                </td>
                <td>{PATH_LABEL[r.path]}</td>
                <td className="max-w-[280px]"><div className="min-w-44"><ProductSummary compact title={r.product} image={r.image} /></div></td>
                <td>{formatDate(r.sent) ?? "—"}</td>
                <td>
                  <Chip tone={r.status.tone}>{r.status.label}</Chip>
                </td>
                <td><span className="md:hidden">Waiting on </span>{r.who}</td>
                <td className="text-right">
                  <Link href={r.href} className="font-semibold text-primary">
                    {r.cta}
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
          </div>
        )}
        <p className="mt-3 text-[12px] text-[#6B7280]">
          {attachments.error && <span role="status" className="block">File links could not load. Refresh to try again.</span>}
          Showing {rows.length} of {items.length}. Find branding requests under Brand projects.
        </p>
      </div>
    </>
  );
}
