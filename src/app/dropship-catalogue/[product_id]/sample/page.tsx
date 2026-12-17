import { Shell } from "@/components/shell/Shell";
import { Breadcrumb } from "@/components/detail";
import { DestinationPicker } from "@/components/catalogue/DestinationPicker";
import { SampleQuote } from "@/components/catalogue/SampleQuote";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { isObj } from "@/lib/untyped";
import { money, humanise } from "@/lib/status";
import { readDropshipProduct } from "@/lib/dropship";
import { COUNTRY_COOKIE, POSTCODE_COOKIE, cleanPostcode, resolveDestination } from "@/lib/destination-memory";
import { destinations, needsPostcode } from "@/lib/shipping-parcel";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";

const regionNames = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
const countryName = (c: string) => { try { return regionNames?.of(c) ?? c; } catch { return c; } };
const url = (id: string) => "/dropship-catalogue/" + encodeURIComponent(id) + "/sample";
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export const metadata: Metadata = { title: "Request a sample · Dropship · Octopus B2B" };

/**
 * Sample request, priced live to any destination. The destination and postcode
 * come from the same picker (and cookie) as the catalogue; the form below
 * quotes every live service and sends the request with the chosen figures.
 */
export default async function Sample({ params, searchParams }: { params: Promise<{ product_id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { product_id: id } = await params;
  const sp = await searchParams;
  const { supabase, user, orgIds } = await getViewer();
  if (!user) redirect("/sign-in?next=" + encodeURIComponent(url(id)));

  const jar = await cookies();
  const [markets, history] = await Promise.all([
    rpc(supabase, "get_dropship_countries"),
    rpc(supabase, "list_my_dropship_sample_orders", { p_product_id: id }),
  ]);
  const served = (markets.data ?? []).filter((m) => m.has_active_routes).map((m) => m.country);
  const country = resolveDestination({
    param: first(sp.country), cookie: jar.get(COUNTRY_COOKIE)?.value, allowed: destinations, fallback: served[0],
  }) ?? served[0] ?? "GB";
  const postcode = cleanPostcode(first(sp.postcode) ?? jar.get(POSTCODE_COOKIE)?.value);
  const countryLabel = countryName(country);

  // The product RPC answers for a market with routes; prices are live regardless.
  const loadCountry = served.includes(country) ? country : served[0];
  const { data } = loadCountry ? await rpc(supabase, "get_dropship_product", { p_product_id: id, p_country: loadCountry }) : { data: null };
  const p = isObj(data) && data.product_id === id ? readDropshipProduct(data) : null;
  const title = p?.title ?? "Dropship product";
  const variants = (p?.variants ?? [])
    .filter((v) => v.id && v.stockStatus !== "out")
    .map((v) => ({ id: v.id as string, label: [v.sku, v.options].filter(Boolean).join(" ") || "Variant", stock: v.stock }));

  const options = [...destinations]
    .sort((a, b) => countryName(a).localeCompare(countryName(b), "en"))
    .map((c) => ({ country: c, label: countryName(c), hasRoutes: false }));

  return (
    <Shell>
      <Breadcrumb items={[
        { label: "Dropship catalogue", href: `/dropship-catalogue?country=${country}` },
        { label: title, href: `/dropship-catalogue/${encodeURIComponent(id)}?country=${country}` },
        { label: "Sample" },
      ]} />
      <div className="customer-title flex flex-col !items-start gap-1">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#A8C8EB]">Dropship sample · ships from Foshan</div>
        <h1 className="text-heading">Request a sample · {title}</h1>
      </div>

      <section className="mt-4 rounded-card border border-line border-l-[5px] border-l-navy bg-white px-4 py-3">
        <DestinationPicker current={country} postcode={postcode} options={options} />
      </section>

      <div className="mt-4">
        {orgIds.length !== 1 ? (
          <p className="rounded-card border border-line bg-white p-4 text-[13px] text-[#6B7280]">
            Samples are ordered from a single company account. <Link href={"/support/new?sample=" + id} className="font-semibold text-primary">Request help</Link>
          </p>
        ) : !p || variants.length === 0 ? (
          <p className="rounded-card border border-line bg-white p-4 text-[13px] text-[#6B7280]">
            No variant of this product is available for a sample right now. <Link href={"/support/new?sample=" + id} className="font-semibold text-primary">Ask us</Link>
          </p>
        ) : (
          <SampleQuote
            productId={id}
            title={title}
            variants={variants}
            country={country}
            countryLabel={countryLabel}
            postcode={postcode}
            postcodeNeeded={needsPostcode(country)}
            initialVariant={first(sp.variant)}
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
                    <span className="font-mono text-heading">{o.order_number}</span>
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
