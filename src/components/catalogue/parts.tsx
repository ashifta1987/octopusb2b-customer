import {RetryLoad} from "../RetryLoad";
import Link from "next/link";

/** Shared pieces of the three catalogue pages (sourcing, dropship, turnkey). */

const CATALOGUES = [
  { key: "dropship", label: "Dropshipping", href: "/dropshipping", note: "Live freight and store imports" },
  { key: "sourcing", label: "Product sourcing", href: "/sourcing", note: "Wholesale prices and factory quotes" },
  { key: "turnkey", label: "Business setup", href: "/turnkey", note: "Equipment and complete projects" },
] as const;

export type CatalogueKey = (typeof CATALOGUES)[number]["key"];

/** Catalogue links stack when the available workspace is narrow. */
export function CatalogueSwitcher({ active }: { active?: CatalogueKey }) {
  return (
    <nav
      aria-label="Catalogues"
      className="catalogue-links grid gap-1 rounded-card border border-line bg-white p-1"
    >
      {CATALOGUES.map((c) => {
        const on = c.key === active;
        return (
          <Link
            key={c.key} prefetch={false}
            href={c.href}
            data-catalogue-title={c.key === "dropship" ? "dropshipping" : c.key}
            aria-current={on ? "page" : undefined}
            className={[
              "flex min-h-12 min-w-0 flex-col justify-center gap-1 rounded-control px-1 py-2 text-center sm:px-3 sm:text-left",
              on ? "bg-navy text-white" : "hover:bg-blue-50",
            ].join(" ")}
          >
            <span
              className={[
                "text-[11px] sm:text-sm",
                on ? "font-bold text-white" : "font-semibold text-[#44536B]",
              ].join(" ")}
            >
              {c.label}
            </span>
            <span className={on ? "hidden lg:block text-xs text-blue-100" : "hidden lg:block text-xs text-slate-600"}>{c.note}</span>
          </Link>
        );
      })}
    </nav>
  );
}

const TONES = {
  green: { box: "bg-[#DCFCE7] text-[#166534]", dot: "bg-[#166534]" },
  amber: { box: "bg-[#FEF9C3] text-[#854D0E]", dot: "bg-[#854D0E]" },
  red: { box: "bg-[#FEE2E2] text-[#B91C1C]", dot: "bg-[#B91C1C]" },
  blue: { box: "bg-[#DBEAFE] text-[#1D4ED8]", dot: "bg-[#1D4ED8]" },
  grey: { box: "bg-[#F1F3F7] text-[#3F3F46]", dot: "bg-[#3F3F46]" },
} as const;

export type Tone = keyof typeof TONES;

/** Status chip: soft fill, strong text, fully rounded, 6px dot in the text colour. */
export function Chip({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 self-start rounded-full px-[9px] py-[3px] text-[11px] font-semibold ${TONES[tone].box}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${TONES[tone].dot}`} />
      {children}
    </span>
  );
}

/** Underlined filter tabs under the switcher. */
export function FilterTabs({
  tabs,
}: {
  tabs: { label: string; href: string; count?: number; on: boolean }[];
}) {
  return (
    <nav aria-label="Filter results" className="portal-tabs mt-3.5 flex gap-1 overflow-x-auto rounded-card border border-line bg-white p-1">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.on ? "page" : undefined}
          className={[
            "shrink-0 rounded-control whitespace-nowrap px-[13px] py-[9px] text-[13px]",
            t.on
              ? "bg-navy font-[650] text-white"
              : "text-slate-600 hover:bg-blue-50 hover:text-heading",
          ].join(" ")}
        >
          {t.label}
          {t.count != null && (
            <span className={t.on ? "ml-2 text-blue-100" : "ml-2 text-slate-600"}>{t.count.toLocaleString()}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}

const BTN_SECONDARY =
  "inline-flex min-h-11 items-center justify-center text-center whitespace-normal rounded-button border border-[#CBD2DC] bg-white px-[13px] text-[13px] font-semibold text-navy hover:border-navy hover:bg-blue-50";
const BTN_PRIMARY =
  "inline-flex min-h-11 items-center justify-center text-center whitespace-normal rounded-button bg-primary px-[13px] text-[13px] font-semibold text-white hover:bg-primary-hover";

export function ButtonLink({
  href,
  primary,
  children,
}: {
  href: string;
  primary?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={primary ? BTN_PRIMARY : BTN_SECONDARY}>
      {children}
    </Link>
  );
}

export const buttonClass = { primary: BTN_PRIMARY, secondary: BTN_SECONDARY };

/** Previous / Page n of m / Next. Links keep the other search params. */
export function Pager({
  page,
  pages,
  hrefFor,
}: {
  page: number;
  pages: number;
  hrefFor: (page: number) => string;
}) {
  const disabled =
    "inline-flex h-9 items-center rounded-button border border-line bg-[#F8F9FB] px-[13px] text-[13px] font-semibold text-[#9AA3AF]";
  return (
    <div className="flex items-center gap-2.5">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className={BTN_SECONDARY}>
          Previous
        </Link>
      ) : (
        <span aria-disabled className={disabled}>
          Previous
        </span>
      )}
      <span className="text-[12px] text-[#6B7280]">
        Page {page} of {Math.max(pages, 1)}
      </span>
      {page < pages ? (
        <Link href={hrefFor(page + 1)} className={BTN_SECONDARY}>
          Next
        </Link>
      ) : (
        <span aria-disabled className={disabled}>
          Next
        </span>
      )}
    </div>
  );
}

/** Shown when a database read fails. The real error goes to the server log. */
export function LoadFailed({ what }: { what: string }) {
  return (
    <div className="mt-4 rounded-card border border-line bg-white p-4">
      <p role="alert" className="text-sm font-semibold text-heading">{what} could not be loaded just now.</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <RetryLoad />
        <Link href="/support" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Contact support</Link>
      </div>
    </div>
  );
}

/** One sentence plus one action — for empty and signed-out states. Never an error. */
export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: { label: string; href: string };
}) {
  return (
    <div className="mt-4 rounded-card border border-line bg-white px-6 py-8 text-center portal-empty">
      <p className="text-base font-semibold text-heading">{title}</p>
      {body && <p className="mx-auto mt-2 max-w-lg text-[13px] leading-5 text-slate-600">{body}</p>}
      {action && (
        <div className="mt-3">
          <ButtonLink href={action.href} primary>
            {action.label}
          </ButtonLink>
        </div>
      )}
    </div>
  );
}

/** Build "/path?a=1&b=2", dropping empty values. */
export function withParams(path: string, params: Record<string, string | number | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "" && v !== null) sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `${path}?${s}` : path;
}

export function firstParam(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export function pageParam(v: string | string[] | undefined): number {
  const n = Number.parseInt(firstParam(v) ?? "1", 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}
