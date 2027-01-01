import { redirect } from "next/navigation";
import { publication } from "@/lib/store-selection";
import { consent } from "@/lib/store-mcp-server";
import { McpStorePreview } from "@/components/store-builder/McpStorePreview";
import { parseLinkOptions } from "@/lib/store-mcp-proposal";
import { productId, sku } from "@/lib/store-mcp";
import { cookies } from "next/headers";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { PageHead } from "@/components/detail";
import {
  ButtonLink,
  EmptyState,
  LoadFailed,
  firstParam,
} from "@/components/catalogue/parts";
import { type LiveItem } from "@/components/catalogue/LiveRates";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { productStock } from "@/components/catalogue/HqFacts";
import { imageUrl, unitPriceCents } from "@/lib/dropship";
import type { BrowserProduct } from "@/lib/customer-products";
import { productPage } from "@/lib/catalogue-page";
import { StoreBuilder } from "@/components/store-builder/StoreBuilder";
import {
  POSTCODE_COOKIE,
  scopedPostcode,
} from "@/lib/destination-memory";
import { builderParcel, builderPostcode } from "@/lib/store-builder-parcel";
import { destinations } from "@/lib/shipping-parcel";
import { savedStore, builderRows } from "@/lib/builder-catalogue";
import { readDraft, type StoreProduct } from "@/lib/store-builder";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

function countryName(code: string) {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

// Browse through the same authenticated catalogue as /dropshipping.
// Only the saved offers below can enter pricing, AI, previews or publishing.
async function discover(client: { rpc: unknown }, ready: Set<string>) {
  type Batch = { rows: BrowserProduct[]; total: number };
  const db = client as { rpc(name: string, args: object): PromiseLike<{
    data: Batch | null; error: { message: string } | null;
  }> };
  try {
    const { data, error } = await productPage<BrowserProduct>(1, batch =>
      db.rpc("customer_catalogue_v1", {
        p_search: "", p_category: "", p_stock: "", p_sort: "", p_page: batch,
      }), row => row.product_id);
    if (error || !data) return null;
    const remaining = data.rows.filter(row => !ready.has(row.product_id));
    const imports = client as { rpc(name: string): PromiseLike<{data: {rows?: {product_id:string}[]} | null}> };
    const [stock, list] = await Promise.all([
      productStock(remaining.filter(r => !r.only_for_you).map(r => r.product_id)),
      Promise.resolve(imports.rpc("ds_import_list")).catch(() => ({ data: null })),
    ]);
    const held = new Set(list.data?.rows?.map(r => r.product_id) ?? []);
    return {
      total: data.total,
      rows: remaining.map(row => ({
        stock: stock.get(row.product_id), held: held.has(row.product_id),
        id: row.product_id, title: row.title, category: row.category ?? "", image: imageUrl(row),
        cents: row.goods_cents ?? unitPriceCents(row),
        unavailable: held.has(row.product_id) || stock.get(row.product_id)?.qc_passed === false ||
          stock.get(row.product_id)?.ready_to_ship === false || stock.get(row.product_id)?.own_units === 0 ||
          ["out", "out_of_stock"].includes(row.stock_status ?? "") || (row.min_order_qty ?? 1) > 1,
      })),
    };
  } catch {
    return null;
  }
}

export default async function StoreBuilderPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  preloadShell();
  const sp = await searchParams;
  if ((process.env.VERCEL_ENV === "preview" || process.env.VERCEL_ENV === "production") && sp.mcp === undefined && sp.workspace !== "original") {
    redirect("/dropship/stores?start=1");
  }
  const { supabase, user, orgIds } = await getViewer();
  const head = (
    <PageHead
      title="Build my store with AI"
      actions={
        <ButtonLink href="/dropship/pushed?tab=import">My Products</ButtonLink>
      }
    />
  );
  if (!user || !orgIds.length)
    return (
      <Shell>
        {head}
        {user ? <DropshipNoCompanyState /> : <SignInState what="your store" />}
      </Shell>
    );

  const { saved: store, off } = await savedStore(supabase);
  if (off)
    return (
      <Shell>
        {head}
        <EmptyState
          title="Dropshipping is not switched on for your company."
          body="Contact support to switch it on, then build your store here."
        />
      </Shell>
    );
  if (!store)
    return (
      <Shell>
        {head}
        <LoadFailed what="Your store" />
      </Shell>
    );
  const draft = readDraft(store.draft);

  if (!Array.isArray(store.my_products))
    return (
      <Shell>
        {head}
        <LoadFailed what="My Products" />
      </Shell>
    );
  const privatePreview = sp.mcp !== undefined;
  const { mcp, ...params } = sp;
  const optionsFromChat = privatePreview ? parseLinkOptions(params) : undefined;
  const selection =
    privatePreview &&
    mcp === sku &&
    optionsFromChat &&
    process.env.VERCEL_ENV === "production"
      ? (await consent("review"))?.product
      : null;
  if (
    privatePreview &&
    (!optionsFromChat ||
      orgIds.length !== 1 ||
      !selection ||
      !Number.isFinite(Date.parse(selection.checked_at)) ||
      !Number.isSafeInteger(selection.sellable) ||
      selection.sellable <= 0 ||
      selection.currency !== "USD" ||
      selection.market !== "GB" ||
      !draft.productIds.includes(productId) ||
      selection.retail_cents !== draft.prices[productId] ||
      sp.mcp !== sku ||
      process.env.VERCEL_ENV !== "production" ||
      !store.can_edit ||
      draft.country !== "GB" ||
      selection.sku !== sku)
  ) {
    return (
      <Shell>
        {head}
        <EmptyState
          title="Preview unavailable"
          body="Check your account, My Products and available stock."
        />
      </Shell>
    );
  }
  const only = privatePreview ? new Set([productId]) : undefined;
  const rows = await builderRows(supabase, store, only);
  if (!rows)
    return (
      <Shell>
        {head}
        <LoadFailed what="The dropshipping catalogue" />
      </Shell>
    );

  const jar = await cookies();
  const requested = firstParam(sp.country)?.toUpperCase() ?? "";
  const country = draft.country || (destinations.includes(requested) ? requested : "");
  if (!country) return <Shell studio><section className="mx-auto my-10 max-w-xl rounded-2xl bg-white p-6">
    <h1 className="text-2xl font-bold">Where will you sell?</h1>
    <p className="my-4">Confirm your selling country before choosing products. Prices are in USD and include delivery.</p>
    <form><input type="hidden" name="workspace" value="original"/><label>Selling country
    <select required name="country" defaultValue="" className="my-3 block min-h-12 w-full rounded-lg border p-2">
      <option value="" disabled>Choose a country</option>
      {[...destinations].sort((a,b)=>countryName(a).localeCompare(countryName(b))).map(c=><option key={c} value={c}>{countryName(c)}</option>)}
    </select></label><button className="rounded-lg bg-navy px-5 py-3 text-white">Confirm country</button></form>
  </section></Shell>;
  const memory = orgIds.length === 1 ? user.id + ":" + orgIds[0] : "";
  const saved = scopedPostcode(
    jar.get(POSTCODE_COOKIE)?.value,
    memory,
    country,
  );
  const postcode = builderPostcode(country, saved);

  const products: StoreProduct[] = [];
  const items: LiveItem[] = [];
  for (const { row: r, offer, status } of rows) {
    if (!status.eligible || !offer || r.processing_cents == null) continue;
    products.push({
      id: r.product_id,
      title: offer.title,
      description: offer.description,
      category: r.category ?? "",
      image: offer.image,
      minQty: offer.minQty,
      goodsCents: offer.goods,
      handlingCents: r.processing_cents,
    });
    items.push(builderParcel(r, country, postcode));
  }
  if (privatePreview) {
    const item = products[0];
    if (
      !selection ||
      !optionsFromChat ||
      products.length !== 1 ||
      item.id !== productId ||
      item.title !== selection.title ||
      item.image !== selection.image ||
      item.description !== selection.description
    )
      return (
        <Shell>
          {head}
          <EmptyState
            title="Preview unavailable"
            body="Refresh My Products and check stock and the approved photo."
          />
        </Shell>
      );
    const isolated = readDraft({
      name: draft.name,
      headline: draft.headline,
      theme: draft.theme,
      productIds: [productId],
      prices: { [productId]: selection.retail_cents },
      country: "GB",
      feeBp: draft.feeBp,
    });
    return (
      <Shell>
        {head}
        <McpStorePreview
          key={JSON.stringify(optionsFromChat) + selection.checked_at}
          draft={isolated}
          item={item}
          parcels={items}
          options={optionsFromChat}
          revision={store.revision}
          stock={selection.sellable}
          checked={selection.checked_at}
        />
      </Shell>
    );
  }
  const catalogue = await discover(supabase, new Set(products.map(p => p.id)));
  const options = destinations
    .map((c) => ({ country: c, label: countryName(c), hasRoutes: false }))
    .sort((a, b) => a.label.localeCompare(b.label, "en"));

  return (
    <Shell studio>
        <StoreBuilder
          published={publication(store.published)}
          warehouse={Object.fromEntries(rows.map(({row,stock}) => [row.product_id,stock]))}
          catalogue={catalogue}
          key={user.id + [...orgIds].sort().join(".")}
          initial={{
            draft: { ...draft, country: draft.country || country },
            revision: store.revision,
            canEdit: store.can_edit,
          }}
          memoryScope={memory}
          products={products}
          items={items}
          country={country}
          countryLabel={countryName(country)}
          postcode={saved}
          ratesKey={country + postcode}
          options={options.filter(o=>o.country===country)}
        />
    </Shell>
  );
}
