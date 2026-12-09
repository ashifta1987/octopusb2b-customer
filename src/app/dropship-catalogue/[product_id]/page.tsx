import Link from "next/link";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, LoadFailed, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, Muted, PlainText, Table, usdCents } from "@/components/detail";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { readDropshipProduct } from "@/lib/dropship";
import { countryName } from "@/lib/countries";
import { quoteCountries, type FreightPriced } from "@/lib/dropship-freight";
import { MarginPreview, PushButton } from "./client";

export const dynamic = "force-dynamic";

/** A figure the backend did not supply is a dash, never a zero. */
function cents(v: number | null): string {
  return v != null ? usdCents(v) : "—";
}

type Search = { [key: string]: string | string[] | undefined };

export default async function DropshipProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ product_id: string }>;
  searchParams: Promise<Search>;
}) {
  const { product_id } = await params;
  const id = decodeURIComponent(product_id);
  const sp = await searchParams;

  const { supabase, user, orgIds } = await getViewer();

  const crumbs = [{ label: "Dropship catalogue", href: "/dropship-catalogue" }];

  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        <Breadcrumb items={[...crumbs, { label: "Product" }]} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">Dropship product</h1>
        {!user ? <SignInState what="dropship stock, routes and landed prices" /> : <DropshipNoCompanyState />}
      </Shell>
    );
  }

  const { data: countries, error: cErr } = await rpc(supabase, "get_dropship_countries");
  if (cErr) console.error("[dropship-product] get_dropship_countries failed:", cErr.message);
  // Every market the merchant has, not only the ones with a live route. A
  // market with no rate card is shown and labelled, because hiding it is how
  // the page ended up looking like AE was the only country Octopus serves.
  const markets = (countries ?? []).map((c) => c.country);
  const served = (countries ?? []).filter((c) => c.has_active_routes);
  const wanted = firstParam(sp.country);
  const country = served.find((c) => c.country === wanted)?.country ?? served[0]?.country ?? markets[0];

  const { data, error } = country
    ? await rpc(supabase, "get_dropship_product", { p_country: country, p_product_id: id })
    : { data: null, error: null };
  if (error) console.error("[dropship-product] get_dropship_product failed:", error.message);

  const p = readDropshipProduct(data);

  if (error || cErr || !country || !p) {
    return (
      <Shell>
        <Breadcrumb items={[...crumbs, { label: "Product" }]} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">Dropship product</h1>
        <LoadFailed what="This product" />
      </Shell>
    );
  }

  const onHand = p.variants.reduce<number | null>((sum, v) => (v.stock == null ? sum : (sum ?? 0) + v.stock), null);
  const price = p.variants.map((v) => v.priceCents).filter((n): n is number => n != null);
  const unitCents = price.length ? Math.min(...price) : null;
  // The audit of 9 Dec found a landed price shown beside a blank goods price,
  // blank freight and a blank on-hand figure — enough for a merchant to price
  // a listing off a number with no parts. A landed figure is only presented as
  // usable when the goods price and the route's shipping are both there.
  const available =
    p.stockStatus === "out_of_stock" || p.stockStatus === "out"
      ? false
      : p.stockStatus === "in_stock" || p.stockStatus === "low_stock" || p.stockStatus === "low"
        ? true
        : null;
  const priceComplete = unitCents != null;
  const askHref = `/support/new?dropship_product=${encodeURIComponent(id)}`;

  // One quote per market, cheapest service each, so the merchant sees the
  // markets side by side instead of one at a time behind a Show button.
  const quoteVariant = p.variants.find((v) => v.priceCents != null && v.id) ?? p.variants.find((v) => v.id);
  const freight = quoteVariant?.id ? await quoteCountries(supabase, quoteVariant.id, markets) : [];
  const pricedFreight = freight.filter((f): f is FreightPriced => f.ok);
  const unpricedFreight = freight.filter((f) => !f.ok);
  const landed = pricedFreight
    .filter((f): f is FreightPriced & { totalCents: number } => f.totalCents != null)
    .map((f) => ({ country: countryName(f.country), landedCents: f.totalCents }));

  const restricted = [
    p.hasBattery != null ? `Battery, ${p.hasBattery ? "yes" : "no"}` : null,
    p.hasLiquid != null ? `Liquid, ${p.hasLiquid ? "yes" : "no"}` : null,
  ].filter((x): x is string => Boolean(x));
  const img = p.images.find((u) => /^https:\/\//.test(u));
  const title = p.title ?? "Dropship product";

  return (
    <Shell>
      <Breadcrumb items={[...crumbs, { label: title }]} />

      <div className="flex flex-wrap items-start gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">{title}</h1>
        <Chip tone="grey">Octopus stock</Chip>
        <div className="grow" />
        <ButtonLink href="/dropship-catalogue">Back</ButtonLink>
        {available === true && priceComplete ? (
          <PushButton productId={id} />
        ) : (
          <ButtonLink href={askHref} primary>
            {!priceComplete ? "Request pricing" : available === false ? "Ask us to restock" : "Check availability"}
          </ButtonLink>
        )}
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="overflow-hidden rounded-card border border-line bg-white">
            <div className="flex aspect-square items-center justify-center bg-[#F1F3F7] text-[12px] text-[#6B7280]">
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img} alt={title} className="h-full w-full object-contain" />
              ) : (
                "Product photo"
              )}
            </div>
            <p className="p-3 text-[12px] text-[#6B7280]">
              Images are ours to use and already checked for supplier branding. Replace them with your own on your
              store if you prefer.
            </p>
          </div>

          <Card title="Identifiers">
            <Facts
              cols={1}
              rows={[
                { label: "Minimum order", value: p.minOrder != null ? `${p.minOrder} pc` : null },
                { label: "Dropship model no.", value: p.modelNo },
                { label: "SKU", value: p.sku ?? p.variants[0]?.sku },
                { label: "Customs code (HS)", value: p.hsCode },
                { label: "Country of origin", value: p.origin },
                { label: "Weight", value: p.weightG != null ? `${p.weightG.toLocaleString()} g` : null },
              ]}
            />
          </Card>

          {restricted.length > 0 && (
            <Card title="Restricted goods">
              <div className="flex flex-wrap gap-1.5">
                {restricted.map((r) => (
                  <Chip key={r} tone={r.endsWith("yes") ? "amber" : "grey"}>
                    {r}
                  </Chip>
                ))}
              </div>
              {(p.hasBattery || p.hasLiquid) && (
                <p className="mt-2 text-[12px] text-[#6B7280]">
                  Batteries and liquids rule out air on some lanes. The routes shown already leave out the ones that
                  will not carry it.
                </p>
              )}
            </Card>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Card>
              <div className="text-[11px] text-[#6B7280]">On hand, Foshan</div>
              <div className="text-[19px] font-bold text-heading tabular-nums">
                {onHand != null ? onHand.toLocaleString() : available === false ? "0" : "—"}
              </div>
              <div className="text-[11px] text-[#6B7280]">
                {available === false
                  ? "Out of stock today"
                  : onHand != null
                    ? "Across every variant of this product"
                    : "Not published for this product"}
              </div>
            </Card>
            <Card>
              <div className="text-[11px] text-[#6B7280]">Goods price, ex-warehouse</div>
              <div className="text-[19px] font-bold text-heading tabular-nums">
                {unitCents != null ? usdCents(unitCents) : "—"}
              </div>
              <div className="text-[11px] text-[#6B7280]">
                {unitCents != null ? (
                  "Before shipping and duty"
                ) : (
                  <Link href={askHref} className="font-semibold text-primary">
                    Not published — request pricing
                  </Link>
                )}
              </div>
            </Card>
          </div>

          <section>
            <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-[14px] font-[650] text-heading">Freight and landed cost, by market</h2>
                <p className="text-[12px] text-[#6B7280]">
                  What one piece costs you, landed at your buyer&apos;s door, in every country you sell to. The
                  minimum order is 1 pc, so these are the real numbers on a single sale. Goods, processing and
                  shipping are shown apart so you can price each market yourself.
                </p>
              </div>
              <ButtonLink href="/dropship/markets">Change your countries</ButtonLink>
            </div>
            <div id="routes">
              {freight.length > 0 ? (
                <Table
                  caption="One piece, landed at your buyer's door"
                  head={[
                    { label: "Country" },
                    { label: "Service" },
                    { label: "Goods", align: "right" },
                    { label: "Processing", align: "right" },
                    { label: "Shipping", align: "right" },
                    { label: "Landed", align: "right" },
                    { label: "Transit" },
                  ]}
                >
                  {freight.map((f) =>
                    f.ok ? (
                      <tr key={`${f.country}-${f.method}`}>
                        <td className="font-semibold text-heading">{countryName(f.country)}</td>
                        <td className="capitalize">{f.method}</td>
                        <td className="text-right tabular-nums">{cents(f.productCents)}</td>
                        <td className="text-right tabular-nums">{cents(f.processingCents)}</td>
                        <td className="text-right tabular-nums">{cents(f.shippingCents)}</td>
                        <td className="text-right font-semibold text-heading tabular-nums">{cents(f.totalCents)}</td>
                        <td>{f.daysMin != null && f.daysMax != null ? `${f.daysMin} to ${f.daysMax} days` : "—"}</td>
                      </tr>
                    ) : (
                      <tr key={`${f.country}-unpriced`}>
                        <td className="font-semibold text-heading">{countryName(f.country)}</td>
                        <td colSpan={6} className="text-[#6B7280]">
                          {f.reason === "no_rate" ? (
                            <>
                              No carrier rate loaded for this country yet, so there is no landed cost to price
                              from.{" "}
                              <Link href={askHref} className="font-semibold text-primary">
                                Ask us to add it
                              </Link>
                            </>
                          ) : (
                            <>This lane could not be quoted just now. {f.message}</>
                          )}
                        </td>
                      </tr>
                    ),
                  )}
                </Table>
              ) : (
                <Muted>
                  No selling country set for your account yet. Choose your markets to see freight and landed cost.
                </Muted>
              )}
            </div>
            {unpricedFreight.length > 0 && pricedFreight.length > 0 && (
              <p className="mt-2 rounded-card border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[12px] leading-5 text-[#854D0E]">
                {unpricedFreight.length} of your {freight.length} markets has no carrier rate loaded yet. Price a
                listing only in the markets priced above — the others have no landed cost behind them.
              </p>
            )}
            {pricedFreight.length > 0 && pricedFreight.some((f) => f.remoteAreaFeeMayApply) && (
              <p className="mt-2 text-[12px] text-[#6B7280]">
                A remote-area fee applies on some postcodes in these lanes. It depends on the buyer&apos;s address, so
                it is added at the order, never guessed here.
              </p>
            )}
            {pricedFreight.length > 0 && (
              <p className="mt-2 text-[12px] text-[#6B7280]">
                Shipping is billed on{" "}
                {pricedFreight[0].billedWeightG != null ? `${pricedFreight[0].billedWeightG} g` : "the billed weight"}
                {pricedFreight[0].actualWeightG != null && pricedFreight[0].volumetricWeightG != null && (
                  <>
                    {" "}
                    — the greater of {pricedFreight[0].actualWeightG} g actual and{" "}
                    {pricedFreight[0].volumetricWeightG} g volumetric
                  </>
                )}
                .
              </p>
            )}
            <p className="mt-2 text-[12px] text-[#6B7280]">
              Duty and import tax are paid by our shipping partner and are inside the shipping price. Rates follow the
              carrier rate card in force; when it changes you see the new landed cost before it reaches your pricing.
            </p>
          </section>

          {landed.length > 0 && (
            <Card title="Your margin, by market">
              <p className="mb-3 text-[12px] text-[#6B7280]">
                A preview only. When you save a pricing rule in My dropship store, the rule and the prices pushed to
                your store are stored with your listing so the sync can keep them current.
              </p>
              <MarginPreview routes={landed} />
            </Card>
          )}

          {p.variants.length > 1 && (
            <Card title="Variants">
              <Table head={[{ label: "SKU" }, { label: "Options" }, { label: "On hand", align: "right" }]}>
                {p.variants.map((v, i) => (
                  <tr key={v.id ?? i}>
                    <td className="font-mono text-[12px]">{v.sku ?? "—"}</td>
                    <td>{v.options ?? "—"}</td>
                    <td className="text-right tabular-nums">{v.stock != null ? v.stock.toLocaleString() : "—"}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}

          {p.description && (
            <Card title="Description">
              <PlainText text={p.description} />
            </Card>
          )}
        </div>
      </div>
    </Shell>
  );
}
