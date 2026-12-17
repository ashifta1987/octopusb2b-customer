import { Shell } from "@/components/shell/Shell";
import { Breadcrumb } from "@/components/detail";
import { SampleCheckout, type RememberedDelivery, type SavedAddress } from "@/components/catalogue/SampleCheckout";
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
  const name = txt(latest.buyer_name, 80);
  if (!name && !address) return null;
  return { name, phone: txt(latest.buyer_phone, 32), address, orderNumber: (same ?? latest).order_number };
}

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

  const [countries, walletRes, addrRes, orgRes, optRes, provRes, lastRes] = await Promise.all([
    rpc(supabase, "get_dropship_countries"),
    rpc(supabase, "my_wallet_summary"),
    supabase.from("addresses").select("id, label, line1, line2, city, region, postal_code, country, is_default").order("is_default", { ascending: false }).returns<SavedAddress[]>(),
    supabase.from("organizations").select("name").limit(1).maybeSingle<{ name: string }>(),
    // "Pay for this order" is offered only when HQ has pay-now switched on for
    // dropship and an online provider enabled; otherwise wallet only.
    supabase.from("payment_option_settings").select("enabled").eq("service", "dropship").eq("option", "pay_now").maybeSingle<{ enabled: boolean }>(),
    supabase.from("payment_provider_settings").select("provider").eq("enabled", true).neq("provider", "mock").limit(1),
    // Memory: the most recent sample orders (cancelled ones excluded) — the
    // latest gives the recipient; the latest to this country gives the address.
    supabase.from("store_orders").select("order_number, buyer_name, buyer_phone, shipping_address, destination_country")
      .eq("kind", "sample").is("cancelled_at", null).order("created_at", { ascending: false }).limit(12)
      .returns<{ order_number: string; buyer_name: string | null; buyer_phone: string | null; shipping_address: unknown; destination_country: string | null }[]>(),
  ]);
  const onlinePayments = optRes.data?.enabled === true && (provRes.data?.length ?? 0) > 0;
  const remembered = rememberDelivery(lastRes.data ?? [], country);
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
          <>
          {user.id === "28b1ad94-2d6a-4f9e-b685-421de5789c32" && orgIds[0] === "cceddf27-e5d9-49a7-b853-f4361fe6cc55" &&
            variant === "5bbf23a0-72ba-45c7-bfcf-ffb6f539b712" && country === "IN" && qty === 1 &&
            process.env.VERCEL_ENV === "production" && (
            <form action="/api/sample-demo/start" method="post" className="mb-4 rounded-xl border border-blue-300 bg-blue-50 p-4 text-sm text-blue-950">
              <strong>Airwallex sandbox · US$5.53 sample test</strong>
              <p className="my-2">Use a test card only. This fixed test ignores form edits, leaves your order unpaid and never books shipping.</p>
              <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 font-semibold text-white">Test US$5.53 in sandbox</button>
            </form>
          )}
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
            remembered={remembered}
          />
          </>
        )}
      </div>
    </Shell>
  );
}
