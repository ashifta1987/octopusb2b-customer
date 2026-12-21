import { personalDelivery, forCheckout } from "@/lib/personal-delivery";
import { CommerceSteps } from "@/components/CommerceSteps";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { customerProducts } from "@/lib/customer-products";
import { Shell, preloadShell, loadShell } from "@/components/shell/Shell";
import { Breadcrumb } from "@/components/detail";
import { SampleCheckout, type RememberedDelivery, type SavedAddress } from "@/components/catalogue/SampleCheckout";
import { getViewer } from "@/lib/viewer";
import { checkoutReturn, sampleId } from "@/lib/sample-route";
import { sampleSandboxOnly } from "@/lib/sample-mode";
import { samplePaymentReady } from "@/lib/sample-pay.server";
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
const uuid = (v: string | undefined) => (v && sampleId.test(v) ? v : null);

export const metadata: Metadata = { title: "Sample checkout · Dropship · Octopus B2B" };

/** Delivery memory is only used for real orders. */
const txt = (v: unknown, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "");
function rememberDelivery(rows: { order_number: string; buyer_name: string | null; buyer_phone: string | null; shipping_address: unknown; destination_country: string | null }[], country: string): RememberedDelivery | null {
  const latest = rows[0];
  if (!latest) return null;
  const same = rows.find((r) => r.destination_country === country) ?? null;
  const raw = same?.shipping_address;
  const a = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  const address = a && txt(a.line1) && txt(a.city)
    ? { line1: txt(a.line1), line2: txt(a.line2), city: txt(a.city, 80), region: txt(a.region, 80), postalCode: txt(a.postal_code, 20) }
    : null;
  const name = txt((same ?? latest).buyer_name, 80);
  if (!name && !address) return null;
  return { name, phone: txt((same ?? latest).buyer_phone, 32), address, orderNumber: (same ?? latest).order_number };
}

export default async function SampleCheckoutPage({ params, searchParams }: { params: Promise<{ product_id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  preloadShell();
  const { product_id: id } = await params;
  const sp = await searchParams;
  if (!sampleId.test(id)) redirect("/dropshipping");
  const productHref = `/dropshipping/${encodeURIComponent(id)}`;
  const { supabase, user, orgIds } = await getViewer();
  if (!user) {
    const query = new URLSearchParams();
    for (const key of ["country", "variant", "qty", "service"]) query.set(key, first(sp[key]) ?? "");
    const next = checkoutReturn(productHref + "/sample/checkout", query);
    redirect("/sign-in?" + new URLSearchParams({from:"website", next}));
  }

  const country = cleanCountry(first(sp.country));
  const variant = uuid(first(sp.variant));
  const qty = Number(first(sp.qty));
  const service = (first(sp.service) ?? "").toUpperCase();
  const postcode = cleanPostcode(first(sp.postcode));
  if (!country || !destinations.includes(country) || !variant || ![1, 2, 3].includes(qty) || (service && !/^OCT-[A-Z0-9]{2,6}$/.test(service))) {
    redirect(`${productHref}/sample${country ? `?country=${country}` : ""}`);
  }
  const editSample = productHref + "/sample?" + new URLSearchParams({
    country, variant, qty: String(qty), service, ...(postcode ? { postcode } : {}),
  });
  const countryLabel = countryName(country);
  if (orgIds.length !== 1) return (
    <Shell>
      <h1 className="text-xl font-bold text-heading">Sample checkout</h1>
      <p className="my-4">Sample checkout requires one account. No payment has been taken.</p>
      <Link href={"/support/new?sample=" + id} className="font-semibold text-primary">Get help with your account</Link>
    </Shell>
  );

  // This only enables the eligibility lookup. The database checks the owner,
  // single-use session and current quote again before authorising a demo intent.
  const testBasket = sampleSandboxOnly && process.env.VERCEL_ENV === "production";
  const [delivery, products, walletRes, addrRes, orgRes, optRes, providerReady, access, lastRes] = await Promise.all([
    personalDelivery(supabase, orgIds),
    customerProducts(supabase, { p_id: id }),
    sampleSandboxOnly ? null : rpc(supabase, "my_wallet_summary"),
    sampleSandboxOnly ? null : supabase.from("addresses").select("id, label, line1, line2, city, region, postal_code, country, is_default").order("is_default", { ascending: false }).returns<SavedAddress[]>(),
    sampleSandboxOnly ? null : supabase.from("organizations").select("name").eq("id",orgIds[0]).limit(1).maybeSingle<{ name: string }>(),
    // "Pay for this order" is offered only when HQ has pay-now switched on for
    // dropship and an online provider enabled; otherwise wallet only.
    sampleSandboxOnly ? null : supabase.from("payment_option_settings").select("enabled").eq("service", "dropship").eq("option", "pay_now").maybeSingle<{ enabled: boolean }>(),
    sampleSandboxOnly ? false : samplePaymentReady(),
    testBasket ? (supabase as unknown as {
      rpc(name: string, args: { p_ref: null }): Promise<{data: unknown; error: unknown}>;
    }).rpc("sample_sandbox_access", { p_ref: null }) : null,
    // Memory: the most recent sample orders (cancelled ones excluded) — the
    // latest gives the recipient; the latest to this country gives the address.
    sampleSandboxOnly ? null : supabase.from("store_orders").select("order_number, buyer_name, buyer_phone, shipping_address, destination_country")
      .eq("kind", "sample").is("cancelled_at", null).order("created_at", { ascending: false }).limit(12)
      .returns<{ order_number: string; buyer_name: string | null; buyer_phone: string | null; shipping_address: unknown; destination_country: string | null }[]>(),
  ]);
  const verified = (await loadShell()).status === "verified";
  const sandbox = access?.data === true && !access.error;
  const onlinePayments = !sandbox && optRes?.data?.enabled === true && providerReady;
  const remembered = forCheckout(delivery, country, postcode) ?? rememberDelivery(lastRes?.data ?? [], country);
  const data = products.data?.[0];
  const p = isObj(data) && data.product_id === id ? readDropshipProduct(data) : null;
  const title = p?.title ?? "Dropship product";
  const v = p?.variants.find((x) => x.id === variant && x.stockStatus !== "out" && (x.stock == null || x.stock >= qty));
  const w = isObj(walletRes?.data) ? walletRes?.data : null;
  const available = w && typeof w.available_cents === "number" ? w.available_cents : null;

  return (
    <Shell>
      <Breadcrumb items={[
        { label: "Dropship catalogue", href: `/dropshipping?country=${country}` },
        { label: "Product", href: `${productHref}?country=${country}` },
        { label: "Sample", href: editSample },
        { label: "Checkout" },
      ]} />
      <div className="customer-title mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-heading">Sample checkout</h1>
        {sampleSandboxOnly && (<span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-navy">Airwallex test mode</span>)}
      </div>
      <CommerceSteps journey="dropshipping" current={1} />
      {p && <ProductSummary title={title} image={p.images.find(url => url.startsWith("https://"))} description={p.description}
        href={`${productHref}?country=${country}`}>
        <span className="rounded bg-blue-50 px-2 font-semibold text-navy">Qty {qty}</span>
        {v?.options && <span>{v.options}</span>}
        {v?.sku && <span className="font-mono">{v.sku}</span>}
      </ProductSummary>}

      {sampleSandboxOnly && (
        <p role="status" className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-navy">
          <strong>Test checkout only.</strong> No money will be taken from your card or wallet. No order will be shipped.
          {!sandbox && " Only approved testers can open the Airwallex sandbox."}
        </p>
      )}
      <div className="mt-4">
        {orgIds.length !== 1 || !p || !v ? (
          <p className="rounded-card border border-line bg-white p-4 text-[13px] text-[#6B7280]">
            This sample or quantity is unavailable for your account. Try another option. <Link href={editSample} className="font-semibold text-primary">Back to the sample page</Link>
          </p>
        ) : !verified && !delivery && !sandbox ? (
          <section className="space-y-3 py-4">
            <h2 className="font-semibold">Where should we send your sample?</h2>
            <Link className="inline-flex min-h-12 items-center rounded-button bg-primary px-5 font-semibold text-white" href={"/verification?" + new URLSearchParams({returnTo: checkoutReturn(productHref + "/sample/checkout", new URLSearchParams({country,variant,qty:String(qty),service}))})}>
              Add delivery details
            </Link>
            <p className="text-sm">Personal buyers can continue immediately. Business buyers can check verification here.</p>
          </section>
        ) : (
          <><div className="mb-3 text-sm">{delivery && sampleSandboxOnly && <Link className="text-primary underline" href={"/verification?" + new URLSearchParams({returnTo: checkoutReturn(productHref + "/sample/checkout", new URLSearchParams({country,variant,qty:String(qty),service}))})}>Edit saved delivery details</Link>}</div>
          <SampleCheckout scope={user.id + ":" + orgIds[0]} key={[id,variant,qty,service,country,postcode].join(":")}
            verified={verified}
            sandbox={sandbox}
            productId={id}
            country={country}
            countryLabel={countryLabel}
            postcode={postcode || (delivery?.country === country ? delivery.postal : "")}
            variant={variant}
            qty={qty}
            service={service}
            wallet={{ available, reference: w && typeof w.reference === "string" ? w.reference : null }}
            addresses={addrRes?.data ?? []}
            companyName={orgRes?.data?.name ?? ""}
            productHref={productHref}
            email={sampleSandboxOnly ? null : user.email ?? null}
            onlinePayments={onlinePayments}
            remembered={sampleSandboxOnly ? null : remembered}
          /></>
        )}
      </div>
    </Shell>
  );
}
