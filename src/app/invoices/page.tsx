import { SandboxHistory } from "@/components/SandboxHistory";
import {documentRows} from "@/lib/issued-documents";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, FilterTabs, LoadFailed, firstParam, withParams } from "@/components/catalogue/parts";
import { Card, Muted, Table, formatDate } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { orderRefs } from "@/lib/orders";
import { isInvoiceType } from "@/lib/documents";
import { humanise, invoiceState, money } from "@/lib/status";
import { DOCUMENT_COLUMNS, ORG_BILLING_COLUMNS, type DocumentRow, type OrgBilling } from "@/lib/types";
import Link from "next/link";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

const TABS = [
  { key: "", label: "All" },
  { key: "unpaid", label: "Unpaid" },
  { key: "paid", label: "Paid" },
  { key: "credit", label: "Credit notes" },
] as const;

function bucket(d: DocumentRow): "paid" | "unpaid" | "credit" | "void" {
  if (/credit/i.test(d.doc_type)) return "credit";
  if(/receipt/i.test(d.doc_type) || d.status?.toLowerCase()==="paid")return "paid";
  const s = invoiceState(d).label;
  if (s === "Paid") return "paid";
  if (s === "Void") return "void";
  return "unpaid";
}

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const tab = firstParam(sp.tab) ?? "";
  const { supabase, user, orgIds } = await getViewer();

  return (
    <Shell>
      <h1 className="text-[19px] leading-7 font-bold text-heading">Invoices</h1>
      <p className="mt-1 text-[13px] text-[#6B7280]">
        Review issued invoices, payments and credit notes. Open the document for the issuing entity and original file.
      </p>
      {user && orgIds.length===1 && <SandboxHistory />}
      {!user ? (
        <SignInState what="your invoices" />
      ) : orgIds.length === 0 ? (
        <NoCompanyState what="Invoices" />
      ) : (
        <Body supabase={supabase} tab={tab} />
      )}
    </Shell>
  );
}

async function Body({
  supabase,
  tab,
}: {
  supabase: Awaited<ReturnType<typeof getViewer>>["supabase"];
  tab: string;
}) {
  // Org-scoped reads. RLS restricts both tables to the viewer's organisations.
  const [docs, orgs] = await Promise.all([
    documentRows(supabase),
    supabase.from("organizations").select(ORG_BILLING_COLUMNS).returns<OrgBilling[]>(),
  ]);
  if (orgs.error) console.error("[invoices] organizations query failed:", orgs.error.message);
  if (docs.error) {
    console.error("[invoices] documents query failed:", docs.error.message);
    return <LoadFailed what="Your invoices" />;
  }

  const invoices = (docs.data ?? []).filter((d) => isInvoiceType(d.doc_type));
  const counts = { "": invoices.length, unpaid: 0, paid: 0, credit: 0 } as Record<string, number>;
  for (const d of invoices) {
    const b = bucket(d);
    if (b in counts) counts[b] += 1;
  }
  const rows = tab ? invoices.filter((d) => bucket(d) === tab) : invoices;
  const orders = await orderRefs(supabase, rows.map((d) => d.order_id), "invoices");

  // Outstanding per currency. Read-only arithmetic on amount_cents - paid_cents.
  const now = Date.now();
  const in30 = now + 30 * 86400_000;
  const dueNow = new Map<string, number>();
  const dueSoon = new Map<string, number>();
  for (const d of invoices) {
    if (/receipt|credit|proforma|packing/i.test(d.doc_type) || bucket(d) !== "unpaid" || d.amount_cents == null) continue;
    const open = d.amount_cents - d.paid_cents;
    if (open <= 0) continue;
    const cur = d.currency.trim();
    const due = d.due_at ? new Date(d.due_at).getTime() : now;
    if (due <= now) dueNow.set(cur, (dueNow.get(cur) ?? 0) + open);
    else if (due <= in30) dueSoon.set(cur, (dueSoon.get(cur) ?? 0) + open);
  }
  const lines = (m: Map<string, number>) =>
    m.size === 0 ? "—" : [...m.entries()].map(([c, v]) => money(v, c)).join(" · ");

  return (
    <div className="mt-4 grid workspace-split gap-4">
      <div className="min-w-0">
        <h2 className="mb-2 text-base font-bold text-heading">Issued invoices and credit notes</h2>
        <FilterTabs
          tabs={TABS.map((t) => ({
            label: t.label,
            href: withParams("/invoices", { tab: t.key || undefined }),
            count: counts[t.key] ?? 0,
            on: tab === t.key,
          }))}
        />
        <div className="mt-4">
          {rows.length === 0 ? (
            <EmptyState
              title={tab ? "Nothing in this list." : "No billing documents issued yet."}
              body="Proforma, commercial and warehouse invoices appear here. Sandbox receipts are listed separately."
            />
          ) : (
            <Table
              caption="Invoices issued to you"
              head={[
                { label: "Invoice" },
                { label: "Issued" },
                { label: "For" },
                { label: "Type" },
                { label: "Due" },
                { label: "Amount", align: "right" },
                { label: "Status" },
                { label: "", align: "right" },
              ]}
            >
              {rows.map((d) => {
                const st = invoiceState(d);
                const order = d.order_id ? orders.get(d.order_id) : undefined;
                return (
                  <tr key={d.id}>
                    <td className="font-mono text-[12px] font-semibold text-heading">{d.number}</td>
                    <td>{formatDate(d.created_at) ?? "—"}</td>
                    <td>
                      {order ? (
                        <Link href={`/orders/${encodeURIComponent(order.code)}`} className="text-primary">
                          {order.code}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{humanise(d.doc_type)}</td>
                    <td>{st.label === "Paid" ? "paid" : formatDate(d.due_at) ?? "—"}</td>
                    <td className="text-right tabular-nums">{money(d.amount_cents, d.currency)}</td>
                    <td>
                      <Chip tone={st.tone}>{st.label}</Chip>
                    </td>
                    <td className="text-right">
                      <Link className="text-sm font-semibold text-primary underline" href={"/documents/"+d.id}>View summary</Link>
                      {d.pdf_path&&<a className="ml-2 text-sm font-semibold text-primary underline" href={"/documents/"+d.id+"/file"} download>Download</a>}
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <Card title="Outstanding">
          <div className="space-y-2 text-[13px]">
            <div className="flex justify-between gap-2">
              <span className="text-[#6B7280]">Due now</span>
              <span className="font-semibold text-heading tabular-nums">{lines(dueNow)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6B7280]">Due in 30 days</span>
              <span className="font-semibold text-heading tabular-nums">{lines(dueSoon)}</span>
            </div>
          </div>
          <div className="mt-3">
            <ButtonLink href="/wallet" primary>
              Pay from wallet
            </ButtonLink>
          </div>
        </Card>

        <Card title="Billing details">
          <Muted>
            Shown on every invoice. Change them in Settings before your next order, not after an invoice is issued.
          </Muted>
          {(orgs.data ?? []).map((o) => (
            <div key={o.id} className="mt-3 text-[13px]">
              <div className="font-semibold text-heading">{o.name}</div>
              <div className="text-[12px] text-[#6B7280]">
                {[o.registration_no, [o.city, o.country].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || "—"}
              </div>
            </div>
          ))}
          <div className="mt-3">
            <Link href="/settings" className="text-[12px] font-semibold text-primary">
              Edit billing details
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
