import { cookies } from "next/headers";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { PageHead } from "@/components/detail";
import { ButtonLink, EmptyState, LoadFailed, firstParam } from "@/components/catalogue/parts";
import { type LiveItem } from "@/components/catalogue/LiveRates";
import { productStock } from "@/components/catalogue/HqFacts";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { StoreBuilder } from "@/components/store-builder/StoreBuilder";
import { PRODUCT_PAGE, productPage } from "@/lib/catalogue-page";
import { type BrowserProduct } from "@/lib/customer-products";
import { COUNTRY_COOKIE, POSTCODE_COOKIE, resolveDestination, scopedPostcode } from "@/lib/destination-memory";
import { samplePostcode } from "@/lib/sample-postcodes";
import { destinations, needsPostcode, productParcel, validPostcode } from "@/lib/shipping-parcel";
import { readDraft, readyToDropship, selectedOffers, type StoreProduct } from "@/lib/store-builder";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

const MAX_PAGES = 5;
type Result = { rows: BrowserProduct[]; total: number; page: number };
type Saved = { my_products: unknown; draft: unknown; revision: number; can_edit: boolean; published?: unknown };

/** This company's saved store. The database picks the company from the session. */
async function savedStore(supabase: { rpc: unknown }) {
  const client = supabase as { rpc(name: string): Promise<{ data: Saved | null; error: { message: string } | null }> };
  const { data, error } = await client.rpc("ds_store_get");
  return { saved: data, off: /^DROPSHIP_NOT_ENABLED/.test(error?.message ?? "") };
}

/** The dropshipping catalogue, the same feed as /dropshipping. Sourcing products are never read here. */
async function dropshippingRows(supabase: { rpc: unknown }) {
  const client = supabase as { rpc(name: string, args: object): Promise<{ data: Result | null; error: { message: string } | null }> };
  const read = (batch: number) => client.rpc("customer_catalogue_v1", { p_search: "", p_category: "", p_stock: "", p_sort: "name", p_page: batch });
  const rows: BrowserProduct[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await productPage<BrowserProduct>(page, read, p => p.product_id);
    if (error || !data) return null;
    rows.push(...data.rows);
    if (page * PRODUCT_PAGE >= data.total) break;
  }
  return rows;
}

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
  const picks = selectedOffers(store.my_products);
  const catalogue = picks.size ? await dropshippingRows(supabase) : [];
  const rows = catalogue?.filter(r => picks.has(r.product_id));
  if (!rows) return <Shell>{head}<LoadFailed what="The dropshipping catalogue" /></Shell>;
  const stock = await productStock(rows.filter(r => !r.only_for_you).map(r => r.product_id));
  const ready = rows.filter(r => readyToDropship(r, stock.get(r.product_id)));

  const jar = await cookies();
  const country = resolveDestination({ param: firstParam(sp.country), cookie: draft.country || jar.get(COUNTRY_COOKIE)?.value, allowed: destinations }) ?? "GB";
  const memory = orgIds.length === 1 ? user.id + ":" + orgIds[0] : "";
  const saved = scopedPostcode(jar.get(POSTCODE_COOKIE)?.value, memory, country);
  const postcode = saved && validPostcode(country, saved) ? saved : needsPostcode(country) ? samplePostcode(country)?.postcode ?? "" : "";

  const products: StoreProduct[] = [];
  const items: LiveItem[] = [];
  for (const r of ready) {
    const offer = picks.get(r.product_id);
    if (!offer || !r.images?.includes(offer.image) || r.processing_cents == null) continue;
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
      {products.length === 0 && !store.published
        ? <EmptyState title="No selected products are ready." body="Choose dropshipping products in My Products. Only single-unit listings with an approved photo and available warehouse stock appear here." />
        : <StoreBuilder key={user.id + [...orgIds].sort().join(".")} initial={{ draft: { ...draft, country: draft.country || country }, revision: store.revision, canEdit: store.can_edit }}
            memoryScope={memory} products={products} items={items} country={country} countryLabel={countryName(country)} postcode={saved} ratesKey={country + postcode} options={options} />}
    </Shell>
  );
}

