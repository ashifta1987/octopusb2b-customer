import { personalDelivery } from "@/lib/personal-delivery";
import { CommerceSteps } from "@/components/CommerceSteps";
import { sampleSandboxOnly } from "@/lib/sample-mode";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { customerProducts } from "@/lib/customer-products";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { Breadcrumb } from "@/components/detail";
import { DestinationPicker } from "@/components/catalogue/DestinationPicker";
import { SampleQuote } from "@/components/catalogue/SampleQuote";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { isObj } from "@/lib/untyped";
import { money, humanise } from "@/lib/status";
import { readDropshipProduct } from "@/lib/dropship";
import { COUNTRY_COOKIE, POSTCODE_COOKIE, cleanPostcode, scopedPostcode, resolveDestination } from "@/lib/destination-memory";
import { destinations, needsPostcode } from "@/lib/shipping-parcel";
import { cookies } from "next/headers";
import { DropshipPreview } from "@/components/catalogue/DropshipPreview";
import Link from "next/link";
import type { Metadata } from "next";

const regionNames = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
const countryName = (c: string) => { try { return regionNames?.of(c) ?? c; } catch { return c; } };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export const metadata: Metadata = { title: "Request a sample · Dropship · Octopus B2B" };

/**
 * Sample request, priced live to any destination. The destination and postcode
 * come from the same picker (and cookie) as the catalogue; the form below
 * quotes every live service and sends the request with the chosen figures.
 */
export default async function Sample({ params, searchParams }: { params: Promise<{ product_id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  preloadShell();
  const { product_id: id } = await params;
  const sp = await searchParams;
  const { supabase, user, orgIds } = await getViewer();
  if (!user) return <Shell><DropshipPreview id={id} country={first(sp.country)} /></Shell>;

  const jar = await cookies();
  const [delivery, products, history] = await Promise.all([
    personalDelivery(supabase, orgIds),
    customerProducts(supabase, { p_id: id }),
    rpc(supabase, "list_my_dropship_sample_orders", { p_product_id: id }),
  ]);
  const country = resolveDestination({
    param: first(sp.country), cookie: delivery?.country ?? jar.get(COUNTRY_COOKIE)?.value, allowed: destinations, fallback: "GB",
  }) ?? "GB";
  const memoryScope=user && orgIds.length===1 ? user.id+":"+orgIds[0] : "";
  const postcode = cleanPostcode(first(sp.postcode) ?? (delivery?.country === country ? delivery.postal : scopedPostcode(jar.get(POSTCODE_COOKIE)?.value,memoryScope,country)));
  const countryLabel = countryName(country);

  const data = products.data?.[0];
  const p = isObj(data) && data.product_id === id ? readDropshipProduct(data) : null;
  const title = p?.title ?? "Dropship product";
  const variants = (p?.variants ?? [])
    .filter((v) => v.id && v.stockStatus !== "out")
    .map((v) => ({ id: v.id as string, label: [v.sku, v.options].filter(Boolean).join(" ") || "Variant", stock: v.stock, unit:v.priceCents }));

  const options = [...destinations]
    .sort((a, b) => countryName(a).localeCompare(countryName(b), "en"))
    .map((c) => ({ country: c, label: countryName(c), hasRoutes: false }));

  return (
    <Shell>
      <Breadcrumb items={[
        { label: "Dropship catalogue", href: `/dropshipping?country=${country}` },
        { label: "Product", href: `/dropshipping/${encodeURIComponent(id)}?country=${country}` },
        { label: "Sample" },
      ]} />
      <div className="customer-title mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-heading">Request a sample</h1>
        {sampleSandboxOnly && <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-navy">Airwallex test mode</span>}
      </div>
      <CommerceSteps journey="dropshipping" current={0} />
      {p && <ProductSummary title={title} image={p.images.find(url => url.startsWith("https://"))} description={p.description}
        href={`/dropshipping/${id}?country=${country}`} />}

      <section className="mt-4 rounded-card border border-line border-l-[5px] border-l-primary bg-white px-4 py-3">
        <DestinationPicker key={country+postcode} scope={memoryScope} current={country} postcode={postcode} options={options} />
      </section>

      <div className="mt-4">
        {orgIds.length !== 1 ? (
          <p className="rounded-card border border-line bg-white p-4 text-[13px] text-[#6B7280]">
            Samples are ordered from one account. <Link href={"/support/new?sample=" + id} className="font-semibold text-primary">Request help</Link>
          </p>
        ) : !p || variants.length === 0 ? (
          <p className="rounded-card border border-line bg-white p-4 text-[13px] text-[#6B7280]">
            No variant of this product is available for a sample right now. <Link href={"/support/new?sample=" + id} className="font-semibold text-primary">Ask us</Link>
          </p>
        ) : (
          <SampleQuote scope={user.id + ":" + orgIds[0]}
            productId={id}
            title={title}
            variants={variants}
            country={country}
            countryLabel={countryLabel}
            postcode={postcode}
            postcodeNeeded={needsPostcode(country)}
            initialService={first(sp.service)} initialVariant={first(sp.variant)}
            initialQty={Number(first(sp.qty)) || undefined}
          />
        )}
      </div>

      <section className="mt-6 rounded-card border border-line bg-white">
        <div className="border-b border-line px-4 py-3"><h2 className="text-[15px] font-bold text-heading">Sample order history</h2></div>
        <div className="p-4 text-[13px]">
          {history.error ? <p className="text-[#6B7280]">Could not load order history.</p>
            : history.data?.length ? (
              <ul className="space-y-1">
                {history.data.map((o) => (
                  <li key={o.store_order_id} className="flex flex-wrap items-center gap-x-3">
                    <Link className="font-mono text-heading underline" href={`/dropship/orders/${encodeURIComponent(o.order_number)}`}>{o.order_number} →</Link>
                    <span className="text-[#6B7280]">{humanise(o.merchant_status)}</span>
                    <span className="tabular-nums text-heading">{money(o.total_cents, "USD")}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-[#6B7280]">No samples ordered yet.</p>}
        </div>
      </section>
    </Shell>
  );
}
