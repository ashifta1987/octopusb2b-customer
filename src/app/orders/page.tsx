import { SandboxHistory } from "@/components/SandboxHistory";
import { Suspense } from "react";
import OrderCentre from "./OrderCentre";
import { Shell } from "@/components/shell/Shell";
import {
  ButtonLink,
  Chip,
  EmptyState,
  FilterTabs,
  LoadFailed,
  Pager,
  firstParam,
  pageParam,
  withParams,
} from "@/components/catalogue/parts";
import { Table, formatDate } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { ORDER_TABS, money, orderStatus } from "@/lib/status";
import { ORDER_COLUMNS, type OrderRow } from "@/lib/types";
import Link from "next/link";

export const dynamic = "force-dynamic";

const PER_PAGE = 20;

type Search = { [key: string]: string | string[] | undefined };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const tab = firstParam(sp.tab) ?? "all";
  const page = pageParam(sp.page);
  const wholesale=firstParam(sp.view)==="wholesale"||!!firstParam(sp.tab);
  const { supabase, user, orgIds } = await getViewer();

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Orders</h1>
        <div className="grow" />
        <ButtonLink href="/orders/approvals">Purchase approvals</ButtonLink>
        <ButtonLink href="/rfq" primary>
          Request a quote
        </ButtonLink>
      </div>
      {user && orgIds.length===1 && <SandboxHistory orders />}
      {!user ? (
        <SignInState what="your orders" />
      ) : orgIds.length === 0 ? (
        <NoCompanyState what="Orders" />
      ) : (
        <>
          <div className="portal-shortcuts my-4">
            <Link href={wholesale?"/orders":"/orders?view=wholesale"}>{wholesale?"All orders":"Wholesale payment details"} →</Link>
            <Link href="/brand">Brand projects</Link>
            <Link href="/shipments">Track shipments</Link>
            <Link href="/requests?path=sample">Sample history</Link>
          </div>
          <Suspense key={JSON.stringify(sp)} fallback={<p role="status">Loading orders…</p>}>
            {wholesale?<><h2 className="mt-5 text-lg font-bold">Wholesale orders</h2>
              <List supabase={supabase} tab={tab} page={page}/></>:
              <OrderCentre q={(firstParam(sp.q)??"").trim().slice(0,100)} source={firstParam(sp.source)??"All"} due={firstParam(sp.due)==="1"} page={page}/>}
          </Suspense>
        </>
      )}
    </Shell>
  );
}

async function List({
  supabase,
  tab,
  page,
}: {
  supabase: Awaited<ReturnType<typeof getViewer>>["supabase"];
  tab: string;
  page: number;
}) {
  // orders is org-scoped: RLS limits it to the viewer's organisations, so we
  // never add an org filter of our own.
  const { data, error } = await supabase
    .from("orders")
    .select(ORDER_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(500)
    .returns<OrderRow[]>();

  if (error) {
    console.error("[orders] query failed:", error.message);
    return <LoadFailed what="Your orders" />;
  }

  const all = data ?? [];
  const counts = new Map<string, number>();
  for (const o of all) {
    const g = orderStatus(o.status).group;
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  counts.set("all", all.length);

  const filtered = tab === "all" ? all : all.filter((o) => orderStatus(o.status).group === tab);
  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const safePage = Math.min(page, pages);
  const rows = filtered.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);

  const outstanding = all
    .filter((o) => orderStatus(o.status).group === "awaiting_payment")
    .reduce((sum, o) => sum + Math.max(0, o.total_cents - o.paid_cents), 0);
  const currency = all[0]?.currency ?? "USD";

  return (
    <>
      {outstanding > 0 && (
        <div className="mt-3 rounded-card border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-[13px] text-[#854D0E]">
          <strong>{money(outstanding, currency)} outstanding</strong> across orders awaiting payment. An order moves on
          once the money clears.
        </div>
      )}

      <FilterTabs
        tabs={ORDER_TABS.map((t) => ({
          label: t.label,
          href: withParams("/orders", { tab: t.key }),
          count: counts.get(t.key) ?? 0,
          on: tab === t.key,
        }))}
      />

      <div className="mt-4">
        {rows.length === 0 ? (
          <EmptyState
            title={all.length === 0 ? "No wholesale orders yet." : "Nothing in this list."}
            body={
              all.length === 0
                ? "An order is created when you accept a quote. Send a request and the quotes come back to you."
                : "Try another tab — your orders are all still here."
            }
            action={all.length === 0 ? { label: "Send a request", href: "/rfq" } : undefined}
          />
        ) : (
          <>
            <Table
              caption="Your orders, newest first"
              head={[
                { label: "Order" },
                { label: "Product" },
                { label: "Stage" },
                { label: "Payment" },
                { label: "Placed" },
                { label: "Value", align: "right" },
              ]}
            >
              {rows.map((o) => {
                const st = orderStatus(o.status);
                const owed = Math.max(0, o.total_cents - o.paid_cents);
                const payment =
                  o.paid_cents === 0
                    ? "Nothing paid yet"
                    : owed === 0
                      ? "Paid in full"
                      : `${money(o.paid_cents, o.currency)} of ${money(o.total_cents, o.currency)}`;
                return (
                  <tr key={o.id}>
                    <td>
                      <Link
                        href={`/orders/${encodeURIComponent(o.code)}`}
                        className="font-semibold text-primary"
                      >
                        {o.code}
                      </Link>
                    </td>
                    <td className="max-w-[260px] truncate">{o.title}</td>
                    <td>
                      <Chip tone={st.tone}>{st.label}</Chip>
                    </td>
                    <td className={owed > 0 && o.paid_cents > 0 ? "text-[#854D0E]" : "text-[#6B7280]"}>{payment}</td>
                    <td>{formatDate(o.created_at) ?? "—"}</td>
                    <td className="text-right tabular-nums">{money(o.total_cents, o.currency)}</td>
                  </tr>
                );
              })}
            </Table>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12px] text-[#6B7280]">
                Showing {rows.length} of {filtered.length}
                {tab === "all" ? " orders" : " in this list"}.
              </p>
              {pages > 1 && (
                <Pager page={safePage} pages={pages} hrefFor={(p) => withParams("/orders", { tab, page: p })} />
              )}
            </div>
          </>
        )}
        <p className="mt-3 text-[12px] text-[#6B7280]">
          This view shows wholesale payment details. Incoterm and lead time come from the factory that quoted you,
          so they differ from order to order.
        </p>
      </div>
    </>
  );
}
