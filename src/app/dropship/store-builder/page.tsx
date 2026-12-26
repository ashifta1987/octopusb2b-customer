import { consent } from "@/lib/store-mcp-server";
import { productId, sku } from "@/lib/store-mcp";
import { cookies } from "next/headers";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { PageHead } from "@/components/detail";
import { ButtonLink, EmptyState, LoadFailed, firstParam } from "@/components/catalogue/parts";
import { type LiveItem } from "@/components/catalogue/LiveRates";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { StoreBuilder } from "@/components/store-builder/StoreBuilder";
import { COUNTRY_COOKIE, POSTCODE_COOKIE, resolveDestination, scopedPostcode } from "@/lib/destination-memory";
import { samplePostcode } from "@/lib/sample-postcodes";
import { destinations, needsPostcode, productParcel, validPostcode } from "@/lib/shipping-parcel";
import { savedStore, builderRows } from "@/lib/builder-catalogue";
import { readDraft, type StoreProduct } from "@/lib/store-builder";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

function countryName(code: string) {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code; } catch { return code; }
}

export default async function StoreBuilderPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  preloadShell();
  const sp = await searchParams;
  const { supabase, user, orgIds } = await getViewer();
  const head = <PageHead title="Build my store with AI" actions={<ButtonLink href="/dropship/pushed?tab=import">My Products</ButtonLink>} />;
  if (!user || !orgIds.length) return <Shell>{head}{user ? <DropshipNoCompanyState /> : <SignInState what="your store" />}</Shell>;

  const { saved: store, off } = await savedStore(supabase);
  if (off) return <Shell>{head}<EmptyState title="Dropshipping is not switched on for your company." body="Contact support to switch it on, then build your store here." /></Shell>;
  if (!store) return <Shell>{head}<LoadFailed what="Your store" /></Shell>;
  const draft = readDraft(store.draft);

  if (!Array.isArray(store.my_products)) return <Shell>{head}<LoadFailed what="My Products" /></Shell>;
  const privatePreview = sp.mcp !== undefined;
  if (privatePreview && (sp.mcp !== sku || process.env.VERCEL_ENV !== "production" ||
      !store.can_edit || draft.country !== "GB" || (await consent("review"))?.product?.sku !== sku)) {
    return <Shell>{head}<EmptyState title="Preview unavailable" body="Check your account, My Products and available stock." /></Shell>;
  }
  const rows = await builderRows(supabase,store,privatePreview ? new Set([productId]) : undefined);
  if (!rows) return <Shell>{head}<LoadFailed what="The dropshipping catalogue" /></Shell>;

  const jar = await cookies();
  const country = resolveDestination({ param: privatePreview ? "GB" : firstParam(sp.country), cookie: draft.country || jar.get(COUNTRY_COOKIE)?.value, allowed: destinations }) ?? "GB";
  const memory = orgIds.length === 1 ? user.id + ":" + orgIds[0] : "";
  const saved = scopedPostcode(jar.get(POSTCODE_COOKIE)?.value, memory, country);
  const postcode = saved && validPostcode(country, saved) ? saved : needsPostcode(country) ? samplePostcode(country)?.postcode ?? "" : "";

  const products: StoreProduct[] = [];
  const items: LiveItem[] = [];
  for (const {row: r,offer,status} of rows) {
    if (!status.eligible || !offer || r.processing_cents == null) continue;
    products.push({
      id: r.product_id, title: offer.title, description: offer.description, category: r.category ?? "", image: offer.image,
      minQty: offer.minQty, goodsCents: offer.goods, handlingCents: r.processing_cents,
    });
    const flags = (r.restricted_flags && typeof r.restricted_flags === "object" && !Array.isArray(r.restricted_flags) ? r.restricted_flags : {}) as Record<string, unknown>;
    const trial = productParcel({
      weightG: r.weight_g ?? null, billedWeightG: null, hasBattery: r.has_battery ?? flags.battery === true,
      hasLiquid: flags.liquid === true, hasMagnet: flags.magnet === true, hasPowder: flags.powder === true,
    }, r.dimensions_cm, country)?.trial;
    items.push({ id: r.product_id, parcel: trial && (postcode || !needsPostcode(country)) ? { ...trial, ...(postcode ? { postcode } : {}) } : null });
  }
  const options = destinations.map(c => ({ country: c, label: countryName(c), hasRoutes: false })).sort((a, b) => a.label.localeCompare(b.label, "en"));

  return (
    <Shell>
      {head}
      {products.length === 0 && (!store.published || privatePreview)
        ? <EmptyState title="No selected products are ready." body="Choose dropshipping products in My Products. Only single-unit listings with an approved photo and available warehouse stock appear here." />
        : <StoreBuilder privatePreview={privatePreview} key={String(privatePreview) + user.id + [...orgIds].sort().join(".")} initial={{ draft: privatePreview ? { ...draft, productIds: [productId], prices: { [productId]: draft.prices[productId] }, email: "", returns: "" } : { ...draft, country: draft.country || country }, revision: store.revision, canEdit: store.can_edit }}
            memoryScope={memory} products={products} items={items} country={country} countryLabel={countryName(country)} postcode={saved} ratesKey={country + postcode} options={options} />}
    </Shell>
  );
}

