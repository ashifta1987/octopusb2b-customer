import Link from "next/link";
import { Shell } from "@/components/shell/Shell";
import { NoCompanyState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import {
  money,
  invoiceState,
  orderStatus,
  quoteStatus,
  rfqStatus,
  shipmentStatus,
} from "@/lib/status";
import { readAccount } from "./data";
import { period, totals, day } from "./metrics";

export const dynamic = "force-dynamic";
export const metadata = { title: "My dashboard" };
const panel = "rounded-xl border border-line bg-white p-5";
const fmt = (v: string | null) =>
  v
    ? new Date(v).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "—";
const link = "font-semibold text-primary hover:underline";
const detail = (path: string, code: string) =>
  path + "/" + encodeURIComponent(code);
function amounts<T extends { currency: string }>(
  rows: T[] | null,
  amount: (r: T) => number,
) {
  if (!rows) return "—";
  if (!rows.length) return "None";
  return (
    totals(rows, amount)
      ?.map(([c, n]) => money(n, c))
      .join(" · ") ?? "—"
  );
}
function Lines({
  title,
  href,
  items,
}: {
  title: string;
  href: string;
  items: [string, string | number | null | undefined, string?][];
}) {
  return (
    <section className={panel}>
      <h2 className="mb-3 text-base font-bold">
        <Link href={href}>{title} →</Link>
      </h2>
      <div className="divide-y divide-slate-100">
        {items.map(([label, value, url]) => (
          <Link
            className="flex justify-between gap-3 py-2.5 hover:text-primary"
            href={url ?? href}
            key={label}
          >
            <span>{label}</span>
            <strong className="text-right tabular-nums">{value ?? "—"}</strong>
          </Link>
        ))}
      </div>
    </section>
  );
}
type Entry = {
  key: string;
  label: string;
  sub: string;
  value: string;
  href: string;
};
function Recent({
  title,
  href,
  rows,
}: {
  title: string;
  href: string;
  rows: Entry[] | undefined;
}) {
  return (
    <section className={panel}>
      <div className="mb-3 flex justify-between gap-3">
        <h2 className="text-base font-bold">{title}</h2>
        <Link className={link} href={href}>
          View all →
        </Link>
      </div>
      {!rows ? (
        "Unavailable"
      ) : !rows.length ? (
        <p className="text-slate-500">No records to show.</p>
      ) : (
        rows.map((r) => (
          <Link
            key={r.key}
            href={r.href}
            className="flex items-center justify-between gap-4 border-t border-slate-100 py-3 hover:text-primary"
          >
            <span className="min-w-0">
              <strong className="block truncate">{r.label}</strong>
              <span className="block truncate text-xs text-slate-500">
                {r.sub}
              </span>
            </span>
            <span className="text-right font-semibold">{r.value}</span>
          </Link>
        ))
      )}
    </section>
  );
}
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; org?: string }>;
}) {
  const { user, orgIds, supabase } = await getViewer();
  if (!user)
    return (
      <Shell signInHref="/sign-in?next=/dashboard">
        <section className={panel}>
          <h1 className="text-xl font-bold">My dashboard</h1>
          <p className="mt-2">
            Sign in above to see your RFQs, wallet, orders and deliveries.
          </p>
        </section>
      </Shell>
    );
  if (!orgIds.length)
    return (
      <Shell>
        <NoCompanyState what="your dashboard" />
      </Shell>
    );
  const sp = await searchParams;
  const days = [30, 90, 365].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const org = sp.org && orgIds.includes(sp.org) ? sp.org : orgIds[0];
  const url = (n: number, id = org) =>
    "/dashboard?days=" + n + "&org=" + encodeURIComponent(id);
  const [names, data] = await Promise.all([
    supabase
      .from("organizations")
      .select("id,name")
      .in("id", orgIds)
      .returns<{ id: string; name: string }[]>(),
    readAccount(supabase, org, orgIds.length === 1),
  ]);
  const name = (id: string) =>
    names.data?.find((x) => x.id === id)?.name ||
    "Account " + (orgIds.indexOf(id) + 1);
  const { wallet: w, rfqs, quotes, orders, shipments, docs, tickets } = data;
  const now = Date.now(),
    split = period(days, now);
  const due =
    orders?.filter(
      (o) =>
        orderStatus(o.status).group === "awaiting_payment" &&
        o.total_cents > o.paid_cents,
    ) ?? null;
  const waiting = quotes
    ?.filter((q) => quoteStatus(q.status, q.valid_until).group === "awaiting")
    .sort((a, b) =>
      (a.valid_until || "9999").localeCompare(b.valid_until || "9999"),
    );
  const openDocs =
    docs?.filter(
      (d) =>
        /invoice/i.test(d.doc_type) &&
        !/credit|pro.?forma|receipt/i.test(d.doc_type) &&
        !["Paid", "Void", "Draft"].includes(invoiceState(d).label) &&
        d.amount_cents != null &&
        d.amount_cents > d.paid_cents,
    ) ?? null;
  const overdue =
    openDocs?.filter((d) => d.due_at && Date.parse(d.due_at) < now) ?? null;
  const purchase = orders
    ? split(orders.filter((o) => o.status !== "cancelled"))
    : null;
  const requests = rfqs
    ? split(
        rfqs.filter((r) => r.status !== "draft" && r.status !== "cancelled"),
      ).current
    : null;
  const quoted = new Set(
    quotes?.filter((q) => q.status !== "draft").map((q) => q.rfq_id),
  );
  const matched =
    requests && quotes ? requests.filter((r) => quoted.has(r.id)).length : null;
  const pct = (n: number | null, d?: number) =>
    n != null && d ? Math.round((100 * n) / d) + "%" : "—";
  const stats = [
    ["RFQs created", "/requests", rfqs],
    ["Quotes created", "/quotes", quotes],
    [
      "Orders placed",
      "/orders",
      orders?.filter((o) => o.status !== "cancelled"),
    ],
    ["Shipments created", "/shipments", shipments],
  ] as const;
  const issues = [
    ["RFQs", rfqs],
    ["quotes", quotes],
    ["orders", orders],
    ["shipments", shipments],
    ["invoices", docs],
    ["support", tickets],
  ]
    .filter(([, v]) => v == null)
    .map(([k]) => k);
  return (
    <Shell>
      <div className="mx-auto max-w-[1500px] space-y-5 text-[13px]">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h1 className="text-2xl font-bold">My dashboard</h1>
            <p className="mt-1 text-slate-600">
              {name(org)} · {user.email}
            </p>
          </div>
          {orgIds.length > 1 &&
            orgIds.map((id) => (
              <Link
                key={id}
                className={id === org ? "font-bold" : link}
                href={url(days, id)}
              >
                {name(id)}
              </Link>
            ))}
          <Link href="/octo" className={link}>
            Ask Octo
          </Link>
          <Link
            href="/rfq"
            className="rounded-lg bg-primary px-4 py-2.5 font-semibold text-white"
          >
            + New RFQ
          </Link>
        </div>
        {(issues.length > 0 || w?.partial) && (
          <p
            role="status"
            className="rounded-lg bg-amber-50 p-3 text-amber-900"
          >
            Incomplete data for{" "}
            {[...issues, ...(w?.partial ? ["wallet"] : [])].join(", ")}. Missing
            figures are hidden.{" "}
            <Link href={url(days)} className={link}>
              Reload
            </Link>
          </p>
        )}
        <section className="rounded-xl bg-linear-to-r from-navy to-[#143665] p-6 text-white">
          <div className="mb-5 flex flex-wrap items-center gap-4">
            <h2 className="mr-auto text-base font-bold">
              Wallet · Current balances
            </h2>
            <Link href="/wallet">View wallet →</Link>
            {w && (
              <Link
                href="/wallet/top-up"
                className="rounded-lg bg-white px-4 py-2 font-bold text-navy"
              >
                Top up
              </Link>
            )}
          </div>
          {w ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-5">
              {(
                [
                  ["Available incl. credit", w.availableMinor],
                  ["Balance", w.balanceMinor],
                  ["Committed", w.heldMinor],
                  ["Pending transfers", w.pendingTransfersMinor],
                  ["Credit limit", w.creditLimitMinor],
                ] as const
              ).map(([label, n]) => (
                <div key={label}>
                  <p className="text-blue-100">{label}</p>
                  <strong className="mt-1 block text-xl tabular-nums">
                    {money(n, w.currency)}
                  </strong>
                </div>
              ))}
            </div>
          ) : (
            <p>
              Open Wallet to see your account balance. The wallet service does
              not identify which company owns the balance.
            </p>
          )}
        </section>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Lines
            title="Needs your attention"
            href="/quotes"
            items={[
              ["Quotes awaiting review", waiting?.length],
              [
                "Expiring within 7 days",
                waiting?.filter(
                  (q) =>
                    q.valid_until && Date.parse(q.valid_until) <= now + 7 * day,
                ).length,
              ],
              [
                "Orders awaiting payment",
                due?.length,
                "/orders?tab=awaiting_payment",
              ],
              [
                "Shipment exceptions",
                shipments?.filter(
                  (s) => shipmentStatus(s.status).group === "exception",
                ).length,
                "/shipments?status=exception",
              ],
              ["Support replies needed", tickets, "/support"],
            ]}
          />
          <Lines
            title="Outstanding payments"
            href="/invoices"
            items={[
              [
                "Due on orders",
                amounts(due, (o) => o.total_cents - o.paid_cents),
                "/orders?tab=awaiting_payment",
              ],
              ["Open invoices", openDocs?.length],
              [
                "Invoice balance",
                amounts(openDocs, (d) => d.amount_cents! - d.paid_cents),
              ],
              ["Overdue invoices", overdue?.length],
              [
                "Overdue balance",
                amounts(overdue, (d) => d.amount_cents! - d.paid_cents),
              ],
            ]}
          />
          <Lines
            title="Fulfilment"
            href="/orders"
            items={[
              [
                "In production",
                orders?.filter(
                  (o) => orderStatus(o.status).group === "in_production",
                ).length,
                "/orders?tab=in_production",
              ],
              [
                "Disputed orders",
                orders?.filter((o) => o.status === "disputed").length,
                "/orders?tab=disputed",
              ],
              [
                "Bookings & drafts",
                shipments?.filter(
                  (s) => shipmentStatus(s.status).group === "booked",
                ).length,
                "/shipments?status=booked",
              ],
              [
                "In transit",
                shipments?.filter(
                  (s) => shipmentStatus(s.status).group === "transit",
                ).length,
                "/shipments?status=transit",
              ],
              [
                "Delivered shipments",
                shipments?.filter((s) => s.status === "delivered").length,
                "/shipments?status=delivered",
              ],
            ]}
          />
        </div>
        <p className="text-xs text-slate-600">
          Current amounts across all dates. Orders and invoices may cover the
          same purchase. Invoice totals exclude pro formas, receipts and credit
          notes.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-bold">Buying activity</h2>
          {[30, 90, 365].map((n) => (
            <Link
              key={n}
              href={url(n)}
              aria-current={days === n ? "page" : undefined}
              className={
                days === n
                  ? "rounded-lg bg-navy px-3 py-2 text-white"
                  : "rounded-lg bg-white px-3 py-2"
              }
            >
              {n} days
            </Link>
          ))}
        </div>
        <p className="text-xs text-slate-600">
          {fmt(new Date(now - days * day).toISOString())} –{" "}
          {fmt(new Date(now).toISOString())} UTC · Compared with the preceding{" "}
          {days} days. Bars show ten equal intervals, oldest first.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map(([label, href, rows]) => {
            const values = rows ? split<{ created_at: string }>(rows) : null;
            return (
              <Link
                key={label}
                className={panel + " hover:border-primary"}
                href={href}
              >
                <h3 className="font-semibold">{label} ↗</h3>
                <strong className="text-3xl">
                  {values?.current.length ?? "—"}
                </strong>
                {values && (
                  <>
                    <span className="ml-3 text-xs text-slate-600">
                      Previous {values.prior.length}
                    </span>
                    <div
                      className="mt-3 flex h-12 items-end gap-1"
                      role="img"
                      aria-label={values.bins.join(", ")}
                    >
                      {values.bins.map((n, i) => (
                        <div
                          key={i}
                          title={String(n)}
                          className="flex-1 rounded-t-sm border-b border-blue-100 bg-primary"
                          style={{
                            height: n
                              ? Math.max(
                                  4,
                                  (100 * n) / Math.max(...values.bins),
                                ) + "%"
                              : "1px",
                          }}
                        />
                      ))}
                    </div>
                  </>
                )}
              </Link>
            );
          })}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Lines
            title="RFQ progress"
            href="/requests"
            items={[
              [
                "Drafts",
                rfqs
                  ? split(rfqs).current.filter((r) => r.status === "draft")
                      .length
                  : null,
              ],
              ["Non-draft, non-cancelled RFQs", requests?.length],
              ["With at least one quote", matched, "/quotes"],
              ["Quote coverage", pct(matched, requests?.length)],
              [
                "Awaiting first quote",
                matched != null && requests
                  ? requests.filter(
                      (r) =>
                        ["submitted", "assigned", "quoting"].includes(
                          r.status,
                        ) && !quoted.has(r.id),
                    ).length
                  : null,
              ],
            ]}
          />
          <Lines
            title="Order value"
            href="/orders"
            items={[
              ["Non-cancelled orders", purchase?.current.length],
              [
                "Total ordered",
                amounts(purchase?.current ?? null, (o) => o.total_cents),
              ],
              [
                "Previous period",
                amounts(purchase?.prior ?? null, (o) => o.total_cents),
              ],
              [
                "Paid on these orders",
                amounts(purchase?.current ?? null, (o) => o.paid_cents),
              ],
              [
                "Unpaid incl. future instalments",
                amounts(purchase?.current ?? null, (o) =>
                  Math.max(0, o.total_cents - o.paid_cents),
                ),
              ],
            ]}
          />
          <Recent
            title="Recent RFQs · all dates"
            href="/requests"
            rows={rfqs
              ?.slice(0, 5)
              .map((r) => ({
                key: r.id,
                label: r.code + " · " + r.title,
                sub: [
                  fmt(r.created_at),
                  [r.quantity, r.unit].filter(Boolean).join(" "),
                ].join(" · "),
                value: rfqStatus(r.status).label,
                href: "/quotes?rfq=" + encodeURIComponent(r.code),
              }))}
          />
          <Recent
            title="Quotes to review"
            href="/quotes"
            rows={waiting
              ?.slice(0, 5)
              .map((q) => ({
                key: q.id,
                label: q.code,
                sub: rfqs?.find((r) => r.id === q.rfq_id)?.title ?? "Quote",
                value: q.valid_until
                  ? "Expires " + fmt(q.valid_until)
                  : "Review",
                href: detail("/quotes", q.code),
              }))}
          />
          <Recent
            title="Recent orders · all dates"
            href="/orders"
            rows={orders
              ?.slice(0, 5)
              .map((o) => ({
                key: o.id,
                label: o.code + " · " + o.title,
                sub: fmt(o.created_at) + " · " + orderStatus(o.status).label,
                value: money(o.total_cents, o.currency),
                href: detail("/orders", o.code),
              }))}
          />
          <Recent
            title="Recent shipments · all dates"
            href="/shipments"
            rows={shipments
              ?.slice(0, 5)
              .map((s) => ({
                key: s.id,
                label: s.code,
                sub: [
                  s.tracking_no,
                  s.eta ? "ETA " + fmt(s.eta) : fmt(s.created_at),
                ]
                  .filter(Boolean)
                  .join(" · "),
                value: shipmentStatus(s.status).label,
                href: detail("/shipments", s.code),
              }))}
          />
        </div>
      </div>
    </Shell>
  );
}
