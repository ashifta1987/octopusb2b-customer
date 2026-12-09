import { Shell } from "@/components/shell/Shell";
import { Chip, LoadFailed, withParams } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, Muted, Table, formatDate } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { money, quoteStatus } from "@/lib/status";
import {
  QUOTE_COLUMNS,
  QUOTE_FACTORY_COLUMNS,
  RFQ_COLUMNS,
  type QuoteFactory,
  type QuoteRow,
  type RfqRow,
} from "@/lib/types";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeclineForm } from "./client";
import { PAY } from "@/lib/payments";

export const dynamic = "force-dynamic";

export default async function QuotePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const quoteCode = decodeURIComponent(code);
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "Quotes", href: "/quotes" }, { label: quoteCode }];

  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">{quoteCode}</h1>
        {!user ? <SignInState what="this quote" /> : <NoCompanyState what="Quotes" />}
      </Shell>
    );
  }

  // Org-scoped: another organisation's quote code returns no row → 404.
  const { data: quote, error } = await supabase
    .from("quotes")
    .select(QUOTE_COLUMNS)
    .eq("code", quoteCode)
    .maybeSingle()
    .returns<QuoteRow | null>();
  if (error) {
    console.error("[quote] quotes query failed:", error.message);
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">{quoteCode}</h1>
        <LoadFailed what="This quote" />
      </Shell>
    );
  }
  if (!quote) notFound();

  const [rfq, siblings] = await Promise.all([
    supabase.from("rfqs").select(RFQ_COLUMNS).eq("id", quote.rfq_id).maybeSingle().returns<RfqRow | null>(),
    supabase
      .from("quotes")
      .select(QUOTE_COLUMNS)
      .eq("rfq_id", quote.rfq_id)
      .order("unit_price_cents", { ascending: true })
      .returns<QuoteRow[]>(),
  ]);
  if (rfq.error) console.error("[quote] rfq query failed:", rfq.error.message);
  if (siblings.error) console.error("[quote] sibling quotes failed:", siblings.error.message);

  const options = siblings.data && siblings.data.length > 0 ? siblings.data : [quote];
  const factories = await supabase
    .from("quote_factory")
    .select(QUOTE_FACTORY_COLUMNS)
    .in("quote_id", options.map((o) => o.id))
    .returns<QuoteFactory[]>();
  if (factories.error) console.error("[quote] quote_factory failed:", factories.error.message);
  const factoryBy = new Map((factories.data ?? []).map((f) => [f.quote_id, f]));

  const st = quoteStatus(quote.status, quote.valid_until);
  const awaiting = st.group === "awaiting";
  const goods = quote.unit_price_cents * quote.quantity;
  const advance = Math.round(goods * 0.3);
  const target = rfq.data?.target_price_cents ?? null;
  const unit = rfq.data?.unit ?? "pcs";

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">{quote.code}</h1>
        <Chip tone={st.tone}>{st.label}</Chip>
        <Chip tone="grey">
          {st.group === "expired" ? "Expired" : "Expires"} {formatDate(quote.valid_until)}
        </Chip>
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_320px] gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          <Card title="What Octopus negotiated">
            <p className="mb-3 text-[12px] text-[#6B7280]">
              {options.length === 1 ? "One factory" : `${options.length} factories`} quoted
              {target != null ? ` against your target of ${money(target, quote.currency)} / ${unit.replace(/s$/, "")}` : ""}.
              Factory names are released when you place the order.
            </p>
            <Table
              caption="Factory options"
              head={[{ label: "Option" }, { label: "Unit", align: "right" }, { label: "Lead time" }, { label: "Notes" }, { label: "" }]}
            >
              {options.map((o, i) => {
                const f = factoryBy.get(o.id);
                const mine = o.id === quote.id;
                return (
                  <tr key={o.id} className={mine ? "bg-[#F5F9FF]" : ""}>
                    <td className="font-semibold text-heading">
                      {String.fromCharCode(65 + i)} · {[f?.province, f?.country].filter(Boolean).join(", ") || "China"}
                    </td>
                    <td className="text-right tabular-nums">{money(o.unit_price_cents, o.currency)}</td>
                    <td>{o.lead_time_days ? `${o.lead_time_days} days` : "—"}</td>
                    <td className="max-w-[260px] text-[12px] text-[#6B7280]">{o.notes ?? "—"}</td>
                    <td className="text-right">
                      {mine ? (
                        <Chip tone="blue">This quote</Chip>
                      ) : (
                        <Link href={`/quotes/${encodeURIComponent(o.code)}`} className="text-[12px] font-semibold text-primary">
                          Open
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
          </Card>

          <Card title="Quoted line">
            <Table
              caption="Quoted lines"
              head={[{ label: "Item" }, { label: "Qty", align: "right" }, { label: "Unit", align: "right" }, { label: "Amount", align: "right" }]}
            >
              <tr>
                <td className="font-semibold text-heading">{rfq.data?.title ?? "Goods"}</td>
                <td className="text-right tabular-nums">
                  {quote.quantity.toLocaleString()} {unit}
                </td>
                <td className="text-right tabular-nums">{money(quote.unit_price_cents, quote.currency)}</td>
                <td className="text-right font-semibold text-heading tabular-nums">{money(goods, quote.currency)}</td>
              </tr>
            </Table>
            <p className="mt-2 text-[12px] text-[#6B7280]">
              {quote.shipping_cents > 0
                ? `Shipping quoted at ${money(quote.shipping_cents, quote.currency)}.`
                : "Freight is quoted on acceptance."}{" "}
              Under DDP the duty is paid by the shipping partner inside the shipping price; it is not an Octopus charge.
            </p>
          </Card>

          {awaiting && (
            <Card title="Decline this quote">
              <p className="mb-3 text-[12px] text-[#6B7280]">
                The RFQ closes and the factory is released. Re-opening means re-pricing, and the price can move.
              </p>
              <DeclineForm quoteId={quote.id} code={quote.code} />
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <Card title="If you accept">
            <div className="space-y-1.5 text-[13px]">
              {[
                ["Goods", money(goods, quote.currency)],
                [PAY.advanceLabel, money(advance, quote.currency)],
                [PAY.balanceLabel, money(goods - advance, quote.currency)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <span className="text-[#6B7280]">{k}</span>
                  <span className="font-semibold text-heading tabular-nums">{v}</span>
                </div>
              ))}
            </div>
            {/* STUB: there is no customer function to accept a sourcing quote and
                create the order (only pp_accept_quote for pools). See GAPS.md. */}
            <button
              type="button"
              disabled
              title="Accepting a quote is not wired yet"
              className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-button bg-primary/40 px-[13px] text-[13px] font-semibold text-white"
            >
              Accept and create order
            </button>
            <p className="mt-2 text-[12px] leading-5 text-[#6B7280]">
              A proforma invoice is issued on acceptance. {PAY.confirmNote}{" "}
              <Link href={PAY.href} className="font-semibold text-primary">
                {PAY.cta} &rarr;
              </Link>
            </p>
          </Card>

          <Card title="Terms">
            <Facts
              cols={1}
              rows={[
                { label: "Incoterm", value: quote.incoterm ? `${quote.incoterm} · Incoterms 2020` : null },
                { label: "Lead time", value: quote.lead_time_days ? `About ${quote.lead_time_days} days from advance` : null },
                { label: "Minimum order", value: quote.moq != null ? `${quote.moq.toLocaleString()} ${unit}` : null },
                { label: "Valid until", value: formatDate(quote.valid_until) },
                {
                  label: "From",
                  value: rfq.data ? (
                    <Link href={withParams("/quotes", { rfq: rfq.data.code })} className="text-primary">
                      {rfq.data.code}
                    </Link>
                  ) : null,
                },
              ]}
            />
          </Card>

          {awaiting && (
            <Card title="Counter-offer">
              {/* STUB: no counter-offer function exists. See GAPS.md. */}
              <Muted>
                Counter-offers are not available online yet. Reply through{" "}
                <Link href={withParams("/support/new", { quote: quote.code })} className="font-semibold text-primary">
                  Support
                </Link>{" "}
                and your sourcing manager will take it to the factory.
              </Muted>
            </Card>
          )}
        </div>
      </div>
    </Shell>
  );
}
