import { Shell } from "@/components/shell/Shell";
import { createClient } from "@/lib/supabase/server";
import { PRODUCT_CARD_COLUMNS, type ProductCard } from "@/lib/types";
import { CatalogueSwitcher, Chip } from "@/components/catalogue/parts";
import Link from "next/link";

export const dynamic = "force-dynamic";


function money(cents: number | null, currency: string | null) {
  if (cents == null) return null;
  return `${(currency ?? "USD").trim()} ${(cents / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default async function SourcingCatalogue() {
  const supabase = await createClient();

  // Public read. RLS already restricts this to status='live', not archived,
  // supplier listings live. Do not add those filters here.
  const { data: products, error } = await supabase
    .from("products")
    .select(PRODUCT_CARD_COLUMNS)
    .order("featured", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(24)
    .returns<ProductCard[]>();

  // Database errors go to the server log, never to the customer: the raw message
  // leaks column and policy names.
  if (error) console.error("[catalogue] products query failed:", error.message);

  return (
    <Shell>
      <div className="mb-4 flex items-end justify-between">
        <div>
          <h1 className="text-[19px] leading-7 font-bold text-heading">Sourcing catalogue</h1>
          <p className="text-[13px] text-[#6B7280]">
            Made to order by verified China factories. Each factory sets its own minimum and Incoterm — shown on every product.
          </p>
        </div>
        <span className="text-[12px] text-[#6B7280]">
          {products?.length ?? 0} shown
        </span>
      </div>

      <div className="mb-4">
        <CatalogueSwitcher active="sourcing" />
      </div>

      {error && (
        <div className="rounded-card border border-line bg-white p-5">
          <p className="text-[13px] font-semibold text-heading">
            The catalogue could not be loaded just now.
          </p>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Nothing is wrong with your account. Refresh the page, or{" "}
            <Link href="/support" className="text-primary">
              tell us
            </Link>{" "}
            if it keeps happening.
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {products?.map((p) => (
          <Link
            key={p.id}
            href={`/product/${p.slug ?? p.id}`}
            className="flex flex-col overflow-hidden rounded-card border border-line bg-white hover:border-primary"
          >
            <div className="aspect-square bg-[#F1F3F7]">
              {p.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={p.image_url}
                  alt={p.title ?? ""}
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              ) : null}
            </div>
            <div className="flex flex-1 flex-col gap-1.5 p-3">
              <div className="line-clamp-2 text-[13px] font-semibold leading-snug text-heading">
                {p.title}
              </div>
              <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                {p.ready_to_ship && <Chip tone="green">Ready to ship</Chip>}
                {p.moq ? <Chip tone="grey">MOQ {p.moq.toLocaleString()} {p.unit ?? "pcs"}</Chip> : null}
                {p.lead_time_days ? <Chip tone="blue">{p.lead_time_days} days</Chip> : null}
              </div>
              <div className="flex items-baseline justify-between pt-1">
                <span className="text-[13px] font-bold text-heading">
                  {money(p.min_price_usd_cents, p.currency) ?? "Price on request"}
                </span>
                <span className="text-[11px] text-[#6B7280]">{p.incoterm ?? "—"}</span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </Shell>
  );
}
