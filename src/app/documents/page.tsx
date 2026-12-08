import { Shell } from "@/components/shell/Shell";
import { EmptyState, FilterTabs, LoadFailed, buttonClass, firstParam, withParams } from "@/components/catalogue/parts";
import { Table, formatDate } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { orderRefs } from "@/lib/orders";
import { DOC_GROUPS, docGroup } from "@/lib/documents";
import { humanise } from "@/lib/status";
import { DOCUMENT_COLUMNS, ORDER_REF_COLUMNS, type DocumentRow, type OrderRef } from "@/lib/types";
import Link from "next/link";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const group = firstParam(sp.type) ?? "";
  const q = (firstParam(sp.q) ?? "").trim();
  const orderCode = (firstParam(sp.order) ?? "").trim();
  const { supabase, user, orgIds } = await getViewer();

  return (
    <Shell>
      <h1 className="text-[19px] leading-7 font-bold text-heading">Documents</h1>
      <p className="mt-1 text-[13px] text-[#6B7280]">
        Every document Octopus has issued you, in one place. Order documents also sit on the order itself.
      </p>
      {!user ? (
        <SignInState what="your documents" />
      ) : orgIds.length === 0 ? (
        <NoCompanyState what="Documents" />
      ) : (
        <List supabase={supabase} group={group} q={q} orderCode={orderCode} />
      )}
    </Shell>
  );
}

async function List({
  supabase,
  group,
  q,
  orderCode,
}: {
  supabase: Awaited<ReturnType<typeof getViewer>>["supabase"];
  group: string;
  q: string;
  orderCode: string;
}) {
  // Resolve an order code filter to an id first (orders is org-scoped too).
  let orderId: string | null = null;
  if (orderCode) {
    const { data, error } = await supabase
      .from("orders")
      .select(ORDER_REF_COLUMNS)
      .eq("code", orderCode)
      .maybeSingle()
      .returns<OrderRef | null>();
    if (error) console.error("[documents] order lookup failed:", error.message);
    orderId = data?.id ?? "00000000-0000-0000-0000-000000000000"; // unknown code → no rows
  }

  let query = supabase
    .from("documents")
    .select(DOCUMENT_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(500);
  if (orderId) query = query.eq("order_id", orderId);
  const clean = q.replace(/[,()*%\\:"']/g, " ").trim();
  if (clean) query = query.ilike("number", `%${clean}%`);

  const { data, error } = await query.returns<DocumentRow[]>();
  if (error) {
    console.error("[documents] documents query failed:", error.message);
    return <LoadFailed what="Your documents" />;
  }

  const all = data ?? [];
  const counts = new Map<string, number>();
  for (const d of all) counts.set(docGroup(d.doc_type), (counts.get(docGroup(d.doc_type)) ?? 0) + 1);
  const rows = group ? all.filter((d) => docGroup(d.doc_type) === group) : all;
  const orders = await orderRefs(supabase, rows.map((d) => d.order_id), "documents");
  const keep = { q: clean || undefined, order: orderCode || undefined };

  return (
    <>
      <FilterTabs
        tabs={[
          { label: "All", href: withParams("/documents", keep), count: all.length, on: !group },
          ...DOC_GROUPS.map((g) => ({
            label: g.label,
            href: withParams("/documents", { ...keep, type: g.key }),
            count: counts.get(g.key) ?? 0,
            on: group === g.key,
          })),
        ]}
      />

      <form action="/documents" className="mt-3.5 flex flex-wrap items-center gap-2">
        {group && <input type="hidden" name="type" value={group} />}
        <label htmlFor="ds" className="sr-only">
          Search documents
        </label>
        <input
          id="ds"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Search by document number"
          className="h-9 min-w-0 flex-[1_1_300px] rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        />
        <input
          name="order"
          defaultValue={orderCode}
          placeholder="Order code"
          aria-label="Order code"
          className="h-9 w-40 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
        />
        <button type="submit" className={buttonClass.secondary}>
          Search
        </button>
        {(q || orderCode) && (
          <Link href={withParams("/documents", { type: group || undefined })} className="text-[12px] font-semibold text-primary">
            Clear
          </Link>
        )}
      </form>

      <div className="mt-4">
        {rows.length === 0 ? (
          <EmptyState
            title={q || orderCode || group ? "No documents match." : "No documents yet."}
            body="Invoices, packing lists, QC reports and certificates appear here as Octopus issues them."
          />
        ) : (
          <Table
            caption="Documents issued to you"
            head={[
              { label: "Document" },
              { label: "Number" },
              { label: "Belongs to" },
              { label: "Issued" },
              { label: "Type" },
              { label: "", align: "right" },
            ]}
          >
            {rows.map((d) => {
              const order = d.order_id ? orders.get(d.order_id) : undefined;
              return (
                <tr key={d.id}>
                  <td className="font-semibold text-heading">{humanise(d.doc_type)}</td>
                  <td className="font-mono text-[12px]">{d.number}</td>
                  <td>
                    {order ? (
                      <Link href={`/orders/${encodeURIComponent(order.code)}`} className="text-primary">
                        {order.code}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>{formatDate(d.created_at) ?? "—"}</td>
                  <td>{DOC_GROUPS.find((g) => g.key === docGroup(d.doc_type))?.label ?? "Other"}</td>
                  <td className="text-right">
                    {/* STUB: no customer download path is known for documents.pdf_path
                        (bucket and signing function unconfirmed). See GAPS.md. */}
                    <span
                      title={d.pdf_path ? "Download is not wired yet" : "No PDF on file yet"}
                      className="text-[12px] font-semibold text-[#9AA3AF]"
                    >
                      PDF
                    </span>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
        <p className="mt-3 text-[12px] text-[#6B7280]">
          A bill of lading appears only after the balance clears.
        </p>
      </div>
    </>
  );
}
