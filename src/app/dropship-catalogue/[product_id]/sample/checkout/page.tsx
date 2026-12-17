import { Shell } from "@/components/shell/Shell";
import { Breadcrumb } from "@/components/detail";
import { SampleCheckout, type SavedAddress } from "@/components/catalogue/SampleCheckout";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { isObj } from "@/lib/untyped";
import { readDropshipProduct } from "@/lib/dropship";
import { cleanCountry, cleanPostcode } from "@/lib/destination-memory";
import { destinations } from "@/lib/shipping-parcel";
import { redirect } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";

const regionNames = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
const countryName = (c: string) => { try { return regionNames?.of(c) ?? c; } catch { return c; } };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const uuid = (v: string | undefined) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

export const metadata: Metadata = { title: "Sample checkout · Dropship · Octopus B2B" };

/** Pay for a sample from the wallet at the live price chosen on the sample page. */
export default async function SampleCheckoutPage({ params, searchParams }: { params: Promise<{ product_id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { product_id: id } = await params;
  const sp = await searchParams;
  const productHref = `/dropship-catalogue/${encodeURIComponent(id)}`;
  const { supabase, user, orgIds } = await getViewer();
  if (!user) redirect("/sign-in?next=" + encodeURIComponent(`${productHref}/sample`));

  const country = cleanCountry(first(sp.country));
  const variant = uuid(first(sp.variant));
  const qty = Number(first(sp.qty));
  const service = (first(sp.service) ?? "").toUpperCase();
  const postcode = cleanPostcode(first(sp.postcode));
  if (!country || !destinations.includes(country) || !variant || ![1, 2, 3].includes(qty) || !/^OCT-[A-Z0-9]{2,6}$/.test(service)) {
    redirect(`${productHref}/sample${country ? `?country=${country}` : ""}`);
  }
  const countryLabel = countryName(country);

  const [countries, walletRes, addrRes, orgRes, optRes, provRes] = await Promise.all([
    rpc(supabase, "get_dropship_countries"),
    rpc(supabase, "my_wallet_summary"),
    supabase.from("addresses").select("id, label, line1, line2, city, region, postal_code, country, is_default").order("is_default", { ascending: false }).returns<SavedAddress[]>(),
    supabase.from("organizations").select("name").limit(1).maybeSingle<{ name: string }>(),
    // "Pay for this order" is offered only when HQ has pay-now switched on for
    // dropship and an online provider enabled; otherwise wallet only.
    supabase.from("payment_option_settings").select("enabled").eq("service", "dropship").eq("option", "pay_now").maybeSingle<{ enabled: boolean }>(),
    supabase.from("payment_provider_settings").select("provider").eq("enabled", true).neq("provider", "mock").limit(1),
  ]);
  const onlinePayments = optRes.data?.enabled === true && (provRes.data?.length ?? 0) > 0;
  const served = (countries.data ?? []).filter((c) => c.has_active_routes).map((c) => c.country);
  const loadCountry = served.includes(country) ? country : served[0];
  const { data } = loadCountry ? await rpc(supabase, "get_dropship_product", { p_product_id: id, p_country: loadCountry }) : { data: null };
  const p = isObj(data) && data.product_id === id ? readDropshipProduct(data) : null;
  const title = p?.title ?? "Dropship product";
  const v = p?.variants.find((x) => x.id === variant);
  const w = isObj(walletRes.data) ? walletRes.data : null;
  const available = w && typeof w.available_cents === "number" ? w.available_cents : null;

  return (
    <Shell>
      <Breadcrumb items={[
        { label: "Dropship catalogue", href: `/dropship-catalogue?country=${country}` },
        { label: title, href: `${productHref}?country=${country}` },
        { label: "Sample", href: `${productHref}/sample?country=${country}` },
        { label: "Checkout" },
      ]} />
      <div className="customer-title flex flex-col !items-start gap-1">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#A8C8EB]">Sample checkout · pay from your wallet or online</div>
        <h1 className="text-heading">{qty} × {v ? [v.sku, v.options].filter(Boolean).join(" ") : "sample"} · {title}</h1>
      </div>

      <div className="mt-4">
        {orgIds.length !== 1 || !p || !v ? (
          <p className="rounded-card border border-line bg-white p-4 text-[13px] text-[#6B7280]">
            This sample cannot be ordered from this account. <Link href={`${productHref}/sample`} className="font-semibold text-primary">Back to the sample page</Link>
          </p>
        ) : (
          <SampleCheckout
            productId={id}
            country={country}
            countryLabel={countryLabel}
            postcode={postcode}
            variant={variant}
            qty={qty}
            service={service}
            wallet={{ available, reference: w && typeof w.reference === "string" ? w.reference : null }}
            addresses={addrRes.data ?? []}
            companyName={orgRes.data?.name ?? ""}
            productHref={productHref}
            email={user.email ?? null}
            onlinePayments={onlinePayments}
          />
        )}
      </div>
    </Shell>
  );
}
