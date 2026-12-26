import "server-only";
import { PRODUCT_PAGE, productPage } from "@/lib/catalogue-page";
import type { BrowserProduct } from "@/lib/customer-products";
import { productStock } from "@/components/catalogue/HqFacts";
import { builderStatus, selectedOffers } from "@/lib/store-builder";

const MAX_PAGES = 5;
type Result = { rows: BrowserProduct[]; total: number; page: number };
type Saved = { my_products: unknown; draft: unknown; revision: number; can_edit: boolean; published?: unknown };

/** This company's saved store. The database picks the company from the session. */
export async function savedStore(supabase: { rpc: unknown }) {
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


// Pass selected IDs from the authenticated import list only. Including a held
// item here explains its absence without granting it an offer.
export async function builderRows(supabase: { rpc: unknown }, store: Saved, imports?: Set<string>) {
  if (!Array.isArray(store.my_products)) return null;
  const picks = selectedOffers(store.my_products);
  const catalogue = (imports?.size ?? picks.size) ? await dropshippingRows(supabase) : [];
  const rows = catalogue?.filter(r => imports ? imports.has(r.product_id) : picks.has(r.product_id));
  if (!rows) return null;
  const stocks = await productStock(rows.filter(r => !r.only_for_you).map(r => r.product_id));
  return rows.map(row => {
    const offer = picks.get(row.product_id);
    const stock = stocks.get(row.product_id);
    return { row, offer, stock, status: builderStatus(row, stock, offer) };
  });
}
