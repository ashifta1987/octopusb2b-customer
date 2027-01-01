import {TableFrame} from "./TableFrame";
import Link from "next/link";

/** Small building blocks for detail pages (product, project, shipment, quote). */

export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-3 text-[12px] text-[#6B7280]">
      {items.map((it, i) => (
        <span key={i}>
          {i > 0 && <span className="mx-1.5">/</span>}
          {it.href ? (
            <Link href={it.href} className="inline-block py-1.5 hover:text-primary">
              {it.label}
            </Link>
          ) : (
            <span aria-current={i===items.length-1?"page":undefined} className="text-heading">{it.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function Card({
  title,
  aside,
  id,
  children,
  className = "",
}: {
  title?: string;
  aside?: React.ReactNode;
  id?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={`rounded-card border border-line bg-white p-4 ${className}`}>
      {(title || aside) && (
        <div className="portal-card-heading -mx-4 -mt-4 mb-4 flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          {title && <h2 className="text-[15px] font-bold">{title}</h2>}
          {aside && <div className="text-xs text-slate-600 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Label / value rows. Values that are null or empty render as "—". */
export function Facts({
  rows,
  cols = 2,
}: {
  rows: { label: string; value: React.ReactNode | null | undefined }[];
  cols?: 1 | 2 | 4;
}) {
  const grid = cols === 4 ? "grid-cols-4" : cols === 2 ? "grid-cols-2" : "grid-cols-1";
  return (
    <dl className={`grid ${grid} gap-x-4 gap-y-2.5`}>
      {rows.map((r) => (
        <div key={r.label} className="min-w-0">
          <dt className="text-[11px] text-[#6B7280]">{r.label}</dt>
          <dd className="text-[13px] font-semibold text-heading break-words">
            {r.value === null || r.value === undefined || r.value === "" ? "—" : r.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Index table per BRIEF §5: 11px uppercase headers on #FAFBFC, 12px row padding. */
export function Table({
  head,
  children,
  caption,
}: {
  head: { label: string; align?: "right" }[];
  children: React.ReactNode;
  caption?: string;
}) {
  return (
    <TableFrame label={caption || head.map(h=>h.label).join(", ")}>
      <table className="w-full border-collapse text-[13px] text-[#374151]">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="bg-[var(--color-band)]">
            {head.map((h, i) => (
              <th
                key={i}
                scope="col"
                className={`border-b border-line px-3 py-2.5 whitespace-nowrap text-xs font-semibold text-white ${
                  h.align === "right" ? "text-right" : "text-left"
                }`}
              >
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-[#EEF0F4] [&>tr:last-child]:border-0 [&_td]:px-3 [&_td]:py-3">
          {children}
        </tbody>
      </table>
    </TableFrame>
  );
}

export function Muted({ children }: { children: React.ReactNode }) {
  return <p className="text-[12px] leading-5 text-[#6B7280]">{children}</p>;
}

/** Plain-text rendering of a markdown field: paragraphs only, no HTML injection. */
export function PlainText({ text }: { text: string }) {
  return (
    <div className="space-y-2 text-[13px] leading-5 text-[#374151]">
      {text
        .split(/\n{2,}/)
        .map((p) => p.replace(/[#*_`>]/g, "").trim())
        .filter(Boolean)
        .map((p, i) => (
          <p key={i}>{p}</p>
        ))}
    </div>
  );
}

export function usdCents(cents: number) {
  return `US$ ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDate(iso: string | null | undefined) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Page heading row: h1 (19/28, 700) with optional chips and actions on the right. */
export function PageHead({
  title,
  sourcing,
  chips,
  actions,
}: {
  title: string;
  sourcing?: boolean;
  chips?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div data-catalogue-title={sourcing ? "sourcing" : undefined} className="customer-title flex flex-wrap items-center gap-3">
      <h1 className="text-[19px] leading-7 font-bold text-heading">{title}</h1>
      {chips}
      <div className="grow hidden sm:block" />
      {actions}
    </div>
  );
}

export function Intro({ children }: { children: React.ReactNode }) {
  return <p className="customer-intro mt-1 max-w-[900px] text-[13px] text-[#6B7280]">{children}</p>;
}

/** Two-column layout: content + 320px aside (BRIEF §5). */
export function TwoCol({ children, aside }: { children: React.ReactNode; aside: React.ReactNode }) {
  return (
    <div className="mt-4 grid workspace-split gap-4">
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
      <div className="flex flex-col gap-4">{aside}</div>
    </div>
  );
}

export function KV({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <div className="space-y-1.5 text-[13px]">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3">
          <span className="text-[#6B7280]">{k}</span>
          <span className="text-right font-semibold text-heading tabular-nums">{v ?? "—"}</span>
        </div>
      ))}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-card border border-line border-t-[3px] border-t-navy bg-white p-4">
      <div className="text-xs font-semibold text-slate-600">{label}</div>
      <div className="text-[19px] font-bold text-heading tabular-nums [overflow-wrap:anywhere]">{value ?? "—"}</div>
      {sub && <div className="text-[11px] text-[#6B7280]">{sub}</div>}
    </section>
  );
}
