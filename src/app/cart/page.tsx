import { randomUUID } from "node:crypto";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, EmptyState, LoadFailed } from "@/components/catalogue/parts";
import { Card } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { money } from "@/lib/status";
import {
  QUOTE_LIST_COLUMNS,
  type PriceTier,
  type ProductDetail,
  type QuoteListItem,
} from "@/lib/types";
import Link from "next/link";
import { removeLine } from "./actions";
import { LineForm, SubmitForm } from "./client";

export const dynamic = "force-dynamic";

type ProductLite = Pick<ProductDetail, "id" | "slug" | "title" | "moq" | "unit" | "incoterm" | "min_price_usd_cents">;
type TierLite = Pick<PriceTier, "min_qty" | "unit_price_usd_cents"> & { product_id: string };

function tierPrice(tiers: TierLite[], qty: number): number | null {
  let best: TierLite | null = null;
  for (const t of tiers) if (qty >= t.min_qty && t.unit_price_usd_cents != null && (!best || t.min_qty > best.min_qty)) best = t;
  return best?.unit_price_usd_cents ?? null;
}

export default async function CartPage() {
  const { supabase, user, orgIds } = await getViewer();

  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        <h1 className="text-[19px] leading-7 font-bold text-heading">Quote cart</h1>
        {!user ? <SignInState what="your quote cart" /> : <NoCompanyState what="Quote carts" />}
      </Shell>
    );
  }

  // quote_list_items is org-scoped by RLS. There is no list function for it,
  // so it is read directly (decision to check — see NIGHT-REPORT.md).
  const { data: items, error } = await supabase
    .from("quote_list_items")
    .select(QUOTE_LIST_COLUMNS)
    .eq("saved_for_later", false)
    .order("seq", { ascending: true })
    .returns<QuoteListItem[]>();

  if (error) {
    console.error("[cart] quote_list_items query failed:", error.message);
    return (
      <Shell>
        <h1 className="text-[19px] leading-7 font-bold text-heading">Quote cart</h1>
        <LoadFailed what="Your quote cart" />
      </Shell>
    );
  }

  const lines = items ?? [];
  const ids = [...new Set(lines.map((l) => l.product_id))];
  const [products, tiers, pastRfqs] = await Promise.all([
    ids.length
      ? supabase.from("products").select("id, slug, title, moq, unit, incoterm, min_price_usd_cents").in("id", ids).returns<ProductLite[]>()
      : Promise.resolve({ data: [] as ProductLite[], error: null }),
    ids.length
      ? supabase.from("price_tiers").select("product_id, min_qty, unit_price_usd_cents").in("product_id", ids).returns<TierLite[]>()
      : Promise.resolve({ data: [] as TierLite[], error: null }),
    supabase.from("rfqs").select("destination_country").limit(50).returns<{ destination_country: string | null }[]>(),
  ]);
  if (products.error) console.error("[cart] products lookup failed:", products.error.message);
  if (tiers.error) console.error("[cart] price_tiers lookup failed:", tiers.error.message);

  const productBy = new Map((products.data ?? []).map((p) => [p.id, p]));
  const tiersBy = new Map<string, TierLite[]>();
  for (const t of tiers.data ?? []) tiersBy.set(t.product_id, [...(tiersBy.get(t.product_id) ?? []), t]);
  const countries = [...new Set((pastRfqs.data ?? []).map((r) => r.destination_country).filter((c): c is string => Boolean(c)))];

  let indicative = 0;
  let priced = 0;
  for (const l of lines) {
    const unit = tierPrice(tiersBy.get(l.product_id) ?? [], l.quantity);
    if (unit != null) {
      indicative += unit * l.quantity;
      priced += 1;
    }
  }

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Quote cart</h1>
        <span className="text-[12px] text-[#6B7280]">
          {lines.length} product{lines.length === 1 ? "" : "s"}
        </span>
      </div>
      <p className="mt-1 text-[13px] text-[#6B7280]">
        Several products, one request. We quote them together, and where they share a factory you save on freight by
        consolidating into one shipment.
      </p>

      {lines.length === 0 ? (
        <EmptyState
          title="Your quote cart is empty."
          body="Add products from the sourcing catalogue to ask for one quote across all of them."
          action={{ label: "Browse the sourcing catalogue", href: "/catalogue" }}
        />
      ) : (
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)_320px] gap-4">
          <div className="flex min-w-0 flex-col gap-4">
            <section className="rounded-card border border-line bg-white">
              {lines.map((l) => {
                const p = productBy.get(l.product_id);
                const unit = tierPrice(tiersBy.get(l.product_id) ?? [], l.quantity);
                const below = p ? l.quantity < p.moq : false;
                return (
                  <div key={l.id} className="border-b border-[#EEF0F4] p-4 last:border-0">
                    <div className="mb-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={p ? `/product/${p.slug}` : "#"}
                          className="line-clamp-1 text-[13px] font-semibold text-heading hover:text-primary"
                        >
                          {p?.title ?? "Product no longer listed"}
                        </Link>
                        <div className="text-[12px] text-[#6B7280]">
                          {p ? `MOQ ${p.moq.toLocaleString()} ${p.unit} · ${p.incoterm ?? "Incoterm —"}` : "—"}
                          {below && <span className="ml-2 text-[#854D0E]">Below the factory minimum</span>}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-[#6B7280]">At tier price</div>
                        <div className="text-[13px] font-semibold text-heading tabular-nums">
                          {unit != null ? money(unit * l.quantity, "USD") : "On RFQ"}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <LineForm item={l.id} qty={l.quantity} targetMinor={l.target_price_minor} customisation={l.customisation} />
                      <form action={removeLine}>
                        <input type="hidden" name="item" value={l.id} />
                        <button type="submit" className="h-9 px-2 text-[12px] font-semibold text-[#E0263C] hover:underline">
                          Remove
                        </button>
                      </form>
                    </div>
                  </div>
                );
              })}
              <div className="flex gap-3 border-t border-line px-4 py-3 text-[12px]">
                <Link href="/catalogue" className="font-semibold text-primary">
                  Add another product
                </Link>
                <span className="text-[#CBD2DC]">|</span>
                <Link href="/rfq" className="font-semibold text-primary">
                  Request something not in the catalogue
                </Link>
              </div>
            </section>

            <Card title="One request, applied to every line">
              <SubmitForm countries={countries} idem={randomUUID()} />
            </Card>
          </div>

          <div className="flex flex-col gap-4">
            <Card title="Indicative">
              <div className="space-y-1.5 text-[13px]">
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">
                    Goods, {priced} of {lines.length} lines
                  </span>
                  <span className="font-semibold text-heading tabular-nums">{priced ? money(indicative, "USD") : "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Freight</span>
                  <span className="text-heading">quoted</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">30% to lock</span>
                  <span className="font-semibold text-heading tabular-nums">
                    {priced ? money(Math.round(indicative * 0.3), "USD") : "—"}
                  </span>
                </div>
              </div>
              <p className="mt-2 text-[12px] text-[#6B7280]">
                At the published tier prices. The RFQ sets the real figure, and we negotiate against your target on each
                line.
              </p>
              <div className="mt-3">
                <ButtonLink href="#send-rfq" primary>
                  Send as one RFQ
                </ButtonLink>
              </div>
            </Card>
            <Card title="Why one RFQ">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                A single request keeps one thread, one quote and one order number, and lets us push harder on price with
                a factory that is getting several lines instead of one.
              </p>
            </Card>
          </div>
        </div>
      )}
    </Shell>
  );
}
