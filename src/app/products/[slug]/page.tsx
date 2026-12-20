import { getUser } from "@/lib/viewer";
import {Photo} from "@/components/catalogue/Photo";
import {ProductLists,ProductActions} from "@/components/catalogue/Selection";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { Chip } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, Muted, PlainText } from "@/components/detail";
import { createClient } from "@/lib/supabase/server";
import {
  CATEGORY_COLUMNS,
  PRICE_TIER_COLUMNS,
  PRODUCT_CARD_COLUMNS,
  PRODUCT_DETAIL_COLUMNS,
  PRODUCT_MEDIA_COLUMNS,
  PRODUCT_SPEC_COLUMNS,
  type Category,
  type PriceTier,
  type ProductCard,
  type ProductDetail,
  type ProductMedia,
  type ProductSpec,
} from "@/lib/types";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PriceBox } from "./PriceBox";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Incoterm explainer. There is no platform Incoterm (BRIEF §6): the badge marks
 *  the term THIS factory quotes; nothing here is described as a default. */
const TERMS = [
  {
    code: "EXW",
    name: "Ex Works (factory gate)",
    body: "Goods packed and ready for collection at the factory in China. You or your forwarder handle export clearance, haulage and international freight.",
  },
  {
    code: "FOB",
    name: "Free On Board (China port)",
    body: "The factory clears Chinese export customs and loads your cartons onto the vessel or aircraft at the named port.",
  },
  {
    code: "CIF",
    name: "Cost, Insurance and Freight",
    body: "China export clearance plus ocean or air freight and cargo insurance to your named destination port. You arrange local clearance and inland trucking.",
  },
  {
    code: "DDP",
    name: "Delivered Duty Paid",
    body: "Door to door. Duty and import tax are paid by our shipping partner and included in the shipping price.",
  },
];

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  preloadShell();
  const { slug } = await params;
  const key = decodeURIComponent(slug);
  const [supabase,viewer] = await Promise.all([createClient(),getUser()]);

  // Public read. RLS shows only live, unarchived products from live suppliers.
  const { data: product, error } = await supabase
    .from("products")
    .select(PRODUCT_DETAIL_COLUMNS)
    .eq(UUID.test(key) ? "id" : "slug", key)
    .maybeSingle()
    .returns<ProductDetail | null>();

  if (error) console.error("[product] products query failed:", error.message);
  if (!product) notFound();

  const [media, specs, tiers, category, similar] = await Promise.all([
    supabase
      .from("product_media")
      .select(PRODUCT_MEDIA_COLUMNS)
      .eq("product_id", product.id)
      .order("sort", { ascending: true })
      .returns<ProductMedia[]>(),
    supabase
      .from("product_specs")
      .select(PRODUCT_SPEC_COLUMNS)
      .eq("product_id", product.id)
      .order("sort", { ascending: true })
      .returns<ProductSpec[]>(),
    supabase
      .from("price_tiers")
      .select(PRICE_TIER_COLUMNS)
      .eq("product_id", product.id)
      .order("min_qty", { ascending: true })
      .returns<PriceTier[]>(),
    product.category_id
      ? supabase
          .from("categories")
          .select(CATEGORY_COLUMNS)
          .eq("id", product.category_id)
          .maybeSingle()
          .returns<Category | null>()
      : Promise.resolve({ data: null, error: null }),
    product.category_id
      ? supabase
          .from("products")
          .select(PRODUCT_CARD_COLUMNS)
          .eq("category_id", product.category_id)
          .neq("id", product.id)
          .limit(4)
          .returns<ProductCard[]>()
      : Promise.resolve({ data: [] as ProductCard[], error: null }),
  ]);

  for (const [name, r] of [
    ["product_media", media],
    ["product_specs", specs],
    ["price_tiers", tiers],
    ["categories", category],
    ["similar products", similar],
  ] as const) {
    if (r.error) console.error(`[product] ${name} query failed:`, r.error.message);
  }

  const images = [
    ...(product.image_url ? [{ url: product.image_url, alt: product.title }] : []),
    ...(media.data ?? [])
      .filter((m) => m.kind === "image" && m.url !== product.image_url)
      .map((m) => ({ url: m.url, alt: m.alt ?? product.title })),
  ];

  // Prices in USD cents. A tier with no USD figure is only usable if it is already USD.
  const priceTiers = (tiers.data ?? [])
    .map((t) => ({
      min_qty: t.min_qty,
      cents: t.unit_price_usd_cents ?? (t.currency.trim() === "USD" ? t.unit_price_cents : null),
    }))
    .filter((t): t is { min_qty: number; cents: number } => t.cents != null);

  const hsShort = product.hs_code && product.hs_code.replace(/\D/g, "").length < 6;
  const incoterm = product.incoterm?.trim() || null;
  const unit = product.unit || "pcs";

  return (
    <Shell>
      <Breadcrumb
        items={[
          { label: "Sourcing catalogue", href: "/products" },
          ...(category.data ? [{ label: category.data.name }] : []),
          { label: product.title },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between"><ProductActions id={"w:"+product.id} view/><ProductLists/></div>
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-4">
        {/* Left: pictures, seller panel, packing */}
        <div className="flex min-w-0 flex-col gap-4">
          <div className="overflow-hidden rounded-card border border-line bg-white">
            <div className="relative aspect-square bg-[#F1F3F7]">
              {images[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <Photo hero src={images[0].url} alt={images[0].alt} className="h-full w-full object-contain" />
              ) : (
                <div className="flex h-full items-center justify-center text-[12px] text-[#6B7280]">
                  Product photograph
                </div>
              )}
              <div className="absolute left-3 top-3 flex gap-1.5">
                {product.ready_to_ship && <Chip tone="green">Ready to ship</Chip>}
              </div>
            </div>
            {images.length > 1 && (
              <div className="grid grid-cols-5 gap-2 p-2">
                {images.slice(1, 11).map((im, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <Photo
                    key={i}
                    src={im.url}
                    alt={im.alt}
                    loading="lazy"
                    className="aspect-square w-full rounded-control border border-line object-cover"
                  />
                ))}
              </div>
            )}
          </div>

          <Card title="Who you buy from">
            <Facts
              cols={1}
              rows={[
                { label: "Seller", value: "Octopus, as principal" },
                { label: "Made by", value: "A factory in our network — named with your quote" },
                { label: "Manufacturing country", value: product.origin_country },
                { label: "Payment", value: "See the quote and invoice for payment terms." },
              ]}
            />
          </Card>

          <Card title="Carton and logistics">
            <Facts
              rows={[
                { label: "Product size", value: product.product_size_mm },
                { label: "Colour box", value: product.colour_box_mm },
                { label: "Master carton", value: product.carton_size_mm },
                { label: "Qty / carton", value: product.qty_per_carton },
                { label: "Gross weight", value: product.gross_weight },
                { label: "Net weight", value: product.net_weight },
              ]}
            />
          </Card>
        </div>

        {/* Right: title, price, paths, structure */}
        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <h1 className="text-[19px] leading-7 font-bold text-heading">{product.title}</h1>
          </div>

          <Card title="Price by quantity" aside="Factory terms">
            <PriceBox
              guest={!viewer}
              productId={product.id}
              tiers={priceTiers}
              moq={product.moq}
              unit={unit}
              fromCents={product.min_price_usd_cents}
            />
            <div className="mt-4 border-t border-line pt-3">
              <Facts
                cols={4}
                rows={[
                  { label: "Minimum order", value: `${product.moq.toLocaleString()} ${unit}` },
                  // BRIEF §6: read products.incoterm, "—" when null, never default to FOB.
                  { label: "Incoterm", value: incoterm },
                  {
                    label: "Lead time",
                    value: product.lead_time_days ? `About ${product.lead_time_days} days` : "Not set",
                  },
                  {
                    label: "HS code",
                    value: product.hs_code ? (
                      <>
                        {product.hs_code}
                        {hsShort && (
                          <span className="block text-[11px] font-normal text-[#854D0E]">
                            Short code — to be confirmed for your destination
                          </span>
                        )}
                      </>
                    ) : null,
                  },
                  { label: "Packing", value: product.qty_per_carton },
                  { label: "Ships from", value: product.origin_country },
                ]}
              />
            </div>
          </Card>

          <Card title="Other ways to request it" aside="Every path is a request — nothing is bought at a listed price">
            <div className="grid grid-cols-2 gap-2">
              {[
                { t: "Request a sample", tag: "Evaluate first", tone: "grey", href: `/support/new?sample=${encodeURIComponent(product.id)}&item=${encodeURIComponent(product.title.slice(0,95))}`, sub: "Check the product before you commit to a run" },
                { t: "Request an MOQ pool", tag: "Below MOQ", tone: "amber", href: `/pools?product=${product.id}`, sub: "Factory price by sharing a run with other buyers" },
                { t: "Request Make My Brand", tag: "OEM / logo", tone: "blue", href: `/brand/new?product=${product.id}`, sub: "Logo, box and manual produced with the run" },
                { t: "Request private dropshipping", tag: "Your own stock", tone: "blue", href: `/dropship/new?product=${product.id}&private=1`, sub: "Your own stock in our warehouse, sold only by you" },
                { t: "Request dropshipping", tag: "We hold the stock", tone: "blue", href: `/dropship/new?product=${product.id}`, sub: "White-label from Foshan, no stock of your own" },
              ].map((p) => (
                <Link
                  key={p.t}
                  href={p.href}
                  className="rounded-card border border-line bg-white px-3.5 py-3 hover:border-primary"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-heading">{p.t}</span>
                    <Chip tone={p.tone as "grey" | "amber" | "blue"}>{p.tag}</Chip>
                  </span>
                  <span className="mt-1 block text-[12px] text-[#6B7280]">{p.sub}</span>
                </Link>
              ))}
            </div>
          </Card>

          <aside className="rounded-card border border-line bg-[#FAFBFC] p-4">
            <h3 className="text-[14px] font-[650] text-heading">How the order is structured</h3>
            <p className="mt-1.5 text-[13px] leading-5 text-[#374151]">
              Octopus is the seller on every order. We buy from the factory and sell to you, so your invoice,
              payment and any claim run through Octopus. Review the deposit and total on your quote. Request payment instructions from the order page.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[10.5px] font-semibold tracking-wide text-[#3F3F46]">
              {[incoterm ? `${incoterm} · INCOTERMS 2020` : null, "HONG KONG LAW", "HKIAC ARBITRATION", "WALLET PREPAYMENT"]
                .filter(Boolean)
                .map((b) => (
                  <span key={b} className="rounded-full border border-line bg-white px-2 py-0.5">
                    {b}
                  </span>
                ))}
            </div>
          </aside>
        </div>
      </div>

      <nav aria-label="Product sections" className="mt-6 flex gap-0.5 border-b border-line">
        {[
          ["#details", "Details"],
          ["#specifications", "Specifications"],
          ["#shipping", "Shipping and duties"],
          ["#similar", "Similar products"],
        ].map(([href, label]) => (
          <a key={href} href={href} className="px-[13px] py-[9px] text-[13px] text-[#6B7280] hover:text-heading">
            {label}
          </a>
        ))}
      </nav>

      <div className="mt-4 grid grid-cols-2 gap-4">
        <Card id="details" title="Product overview">
          {product.description ? <PlainText text={product.description} /> : <Muted>No description from the factory yet.</Muted>}
        </Card>
        <Card id="specifications" title="Specifications">
          {specs.data && specs.data.length > 0 ? (
            <Facts cols={2} rows={specs.data.map((s) => ({ label: s.name, value: s.value }))} />
          ) : (
            <Muted>Specifications come with the quote.</Muted>
          )}
        </Card>
      </div>

      <section id="shipping" className="mt-6">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[15px] font-[650] text-heading">International shipping terms</h2>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {TERMS.map((t) => {
            const mine = incoterm?.toUpperCase() === t.code;
            return (
              <article
                key={t.code}
                className={`rounded-card border bg-white p-4 ${mine ? "border-primary" : "border-line"}`}
              >
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-bold text-heading">{t.code}</span>
                  {mine && <Chip tone="blue">This product</Chip>}
                </div>
                <h3 className="mt-1 text-[13px] font-semibold text-heading">{t.name}</h3>
                <p className="mt-1 text-[12px] leading-5 text-[#6B7280]">{t.body}</p>
              </article>
            );
          })}
        </div>
        {!incoterm && (
          <p className="mt-2 text-[12px] text-[#6B7280]">
            This factory has not set an Incoterm on the listing yet. It is confirmed on your quote.
          </p>
        )}
      </section>

      <section id="similar" className="mt-6 pb-4">
        <h2 className="mb-3 text-[15px] font-[650] text-heading">Similar products</h2>
        {similar.data && similar.data.length > 0 ? (
          <div className="grid catalogue-grid gap-4">
            {similar.data.map((p) => (
              <Link
                key={p.id}
                href={`/products/${p.slug ?? p.id}`}
                className="flex flex-col overflow-hidden rounded-card border border-line bg-white hover:border-primary"
              >
                <div className="aspect-square bg-[#F1F3F7]">
                  {p.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <Photo src={p.image_url} alt={p.title ?? ""} className="h-full w-full object-cover" loading="lazy" />
                  )}
                </div>
                <div className="p-3">
                  <div className="line-clamp-2 text-[13px] font-semibold text-heading">{p.title}</div>
                  <div className="mt-1 flex justify-between text-[11px] text-[#6B7280]">
                    <span>MOQ {p.moq.toLocaleString()}</span>
                    <span>{p.incoterm ?? "—"}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <Muted>No similar products listed yet.</Muted>
        )}
      </section>
    </Shell>
  );
}
