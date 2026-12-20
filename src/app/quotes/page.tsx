import { SourcingSteps } from "@/components/SourcingSteps";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { historyPhotos } from "@/lib/product-previews";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, FilterTabs, LoadFailed, firstParam, withParams } from "@/components/catalogue/parts";
import { Table, formatDate } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { money, quoteStatus } from "@/lib/status";
import { QUOTE_COLUMNS, RFQ_COLUMNS, type QuoteRow, type RfqRow } from "@/lib/types";
import Link from "next/link";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

const TABS = [
  { key: "awaiting", label: "Awaiting you" },
  { key: "accepted", label: "Accepted" },
  { key: "declined", label: "Declined" },
  { key: "expired", label: "Expired" },
] as const;

export default async function QuotesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const tab = firstParam(sp.tab) ?? "awaiting";
  const rfqCode = (firstParam(sp.rfq) ?? "").trim();
  const { supabase, user, orgIds } = await getViewer();

  return (
    <Shell>
      {firstParam(sp.review)==="expired" && <p role="alert">This quote is no longer available for acceptance. Check your orders or request an updated offer.</p>}
      <div data-catalogue-title="sourcing" className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Quotes</h1>
        <div className="grow" />
        <ButtonLink href="/orders/approvals">Purchase approvals</ButtonLink>
        <ButtonLink href="/rfq" primary>
          Request a quote
        </ButtonLink>
      </div>
      <SourcingSteps current="Quote" />
      {!user ? (
        <SignInState what="your quotes" />
      ) : orgIds.length === 0 ? (
        <NoCompanyState what="Quotes" />
      ) : (
        <List supabase={supabase} tab={tab} rfqCode={rfqCode} />
      )}
    </Shell>
  );
}

async function List({
  supabase,
  tab,
  rfqCode,
}: {
  supabase: Awaited<ReturnType<typeof getViewer>>["supabase"];
  tab: string;
  rfqCode: string;
}) {
  // Both tables are org-scoped; RLS limits them to the viewer's organisations.
  const [quotes, rfqs] = await Promise.all([
    supabase.from("quotes").select(QUOTE_COLUMNS).order("created_at", { ascending: false }).limit(300).returns<QuoteRow[]>(),
    supabase.from("rfqs").select(RFQ_COLUMNS).order("created_at", { ascending: false }).limit(300).returns<RfqRow[]>(),
  ]);
  if (rfqs.error) console.error("[quotes] rfqs query failed:", rfqs.error.message);
  if (quotes.error) {
    console.error("[quotes] quotes query failed:", quotes.error.message);
    return <LoadFailed what="Your quotes" />;
  }

  const rfqById = new Map((rfqs.data ?? []).map((r) => [r.id, r]));
  const rfqFilter = rfqCode ? (rfqs.data ?? []).find((r) => r.code === rfqCode) : undefined;
  const all = (quotes.data ?? []).filter((q) => !rfqCode || q.rfq_id === rfqFilter?.id);

  const counts = new Map<string, number>();
  for (const q of all) {
    const g = quoteStatus(q.status, q.valid_until).group;
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  const rows = all.filter((q) => quoteStatus(q.status, q.valid_until).group === tab);

  const photos = await historyPhotos(supabase, rows.map(q => rfqById.get(q.rfq_id)?.product_id));
  const soon = all
    .filter((q) => quoteStatus(q.status, q.valid_until).group === "awaiting")
    .filter((q) => new Date(q.valid_until).getTime() - Date.now() < 3 * 86400_000)
    .sort((a, b) => a.valid_until.localeCompare(b.valid_until))[0];

  return (
    <>
      {soon && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-card border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-[13px] text-[#854D0E]">
          <span>
            <strong>{soon.code} expires {formatDate(soon.valid_until)}.</strong> A quote that lapses goes back to the
            factory for re-pricing, and the price can move.
          </span>
          <Link href={`/quotes/${encodeURIComponent(soon.code)}`} className="whitespace-nowrap font-semibold text-primary">
            Review now
          </Link>
        </div>
      )}

      {rfqCode && (
        <p className="mt-3 text-[12px] text-[#6B7280]">
          Showing quotes for {rfqCode}.{" "}
          <Link href="/quotes" className="font-semibold text-primary">
            Show all
          </Link>
        </p>
      )}

      <FilterTabs
        tabs={TABS.map((t) => ({
          label: t.label,
          href: withParams("/quotes", { tab: t.key, rfq: rfqCode || undefined }),
          count: counts.get(t.key) ?? 0,
          on: tab === t.key,
        }))}
      />

      <div className="mt-4">
        {rows.length === 0 ? (
          <EmptyState
            title={rfqCode ? `No quotes in this list for ${rfqCode} yet.` : "Nothing in this list."}
            body="Octopus quotes up to three factories against your target. Quotes land here as they come in."
            action={{ label: "Request a quote", href: "/rfq" }}
          />
        ) : (
          <Table
            caption="Your quotes"
            head={[
              { label: "Quote" },
              { label: "For" },
              { label: "Qty", align: "right" },
              { label: "Unit", align: "right" },
              { label: "Against target" },
              { label: "Goods total", align: "right" },
              { label: "Valid until" },
              { label: "", align: "right" },
            ]}
          >
            {rows.map((q) => {
              const rfq = rfqById.get(q.rfq_id);
              const st = quoteStatus(q.status, q.valid_until);
              const target = rfq?.target_price_cents ?? null;
              const vs =
                target == null
                  ? "—"
                  : q.unit_price_cents <= target
                    ? "at or under target"
                    : `${money(q.unit_price_cents - target, q.currency)} over`;
              return (
                <tr key={q.id}>
                  <td>
                    <Link href={`/quotes/${encodeURIComponent(q.code)}`} className="font-semibold text-primary">
                      {q.code}
                    </Link>
                  </td>
                  <td className="max-w-[260px]"><div className="min-w-44"><ProductSummary compact title={rfq?.title ?? "—"} image={photos.get(rfq?.product_id ?? "")} /></div></td>
                  <td className="text-right tabular-nums">
                    {q.quantity.toLocaleString()} {rfq?.unit ?? ""}
                  </td>
                  <td className="text-right tabular-nums">{money(q.unit_price_cents, q.currency)}</td>
                  <td className={target != null && q.unit_price_cents <= target ? "text-[#166534]" : "text-[#6B7280]"}>{vs}</td>
                  <td className="text-right tabular-nums">{money(q.unit_price_cents * q.quantity, q.currency)}</td>
                  <td>
                    <Chip tone={st.tone}>{st.group === "awaiting" ? formatDate(q.valid_until) ?? "—" : st.label}</Chip>
                  </td>
                  <td className="text-right">
                    <Link href={`/quotes/${encodeURIComponent(q.code)}`} className="font-semibold text-primary">
                      Review
                    </Link>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
        <p className="mt-3 text-[12px] text-[#6B7280]">
          Sourcing quotes land here. Turnkey quotes follow the bill of quantities you approve and appear under My
          turnkey projects.
        </p>
      </div>
    </>
  );
}
