import "server-only";
import type { BrowserProduct } from "@/lib/customer-products";
import { productStock } from "@/components/catalogue/HqFacts";
import { builderStatus, selectedOffers } from "@/lib/store-builder";

type Saved = { original_id?:string; is_archived?:boolean; my_products: unknown; draft: unknown; revision: number; can_edit: boolean; published?: unknown };

/** This company's saved store. The database picks the company from the session. */
export async function savedStore(supabase: { rpc: unknown }) {
  const client = supabase as { rpc(name: string): Promise<{ data: Saved | null; error: { message: string } | null }> };
  const { data, error } = await client.rpc("ds_store_get");
  return { saved: data, off: /^DROPSHIP_NOT_ENABLED/.test(error?.message ?? "") };
}

/** Parcel data is joined to each approved My Products offer in ds_store_get. */
export async function builderRows(supabase: { rpc: unknown }, store: Saved, imports?: Set<string>) {
  if (!Array.isArray(store.my_products)) return null;
  const picks = selectedOffers(store.my_products);
  const rows: BrowserProduct[] = [];
  for (const selected of store.my_products) {
    const row=selected?.builder;
    if (!row || row.product_id!==selected.id || !picks.has(row.product_id) || (imports && !imports.has(row.product_id))) continue;
    rows.push(row);
  }
  const stocks = await productStock(rows.filter(r => !r.only_for_you).map(r => r.product_id));
  return rows.map(row => {
    const offer = picks.get(row.product_id);
    const stock = stocks.get(row.product_id);
    return { row, offer, stock, status: builderStatus(row, stock, offer) };
  });
}
