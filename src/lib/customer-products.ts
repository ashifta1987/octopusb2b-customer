import type { Json } from "@/lib/database.types";
import type { DropshipCatalogueRow } from "@/lib/types";

export type BrowserProduct = DropshipCatalogueRow & {
  goods_cents: number | null;
  processing_cents: number | null;
};

// Shared stock is independent of the country selected for a freight estimate.
export async function customerProducts(client: { rpc: unknown }, params: {
  p_id?: string; p_search?: string; p_page?: number;
}) {
  const db = client as { rpc(name: "customer_product_browser", args: typeof params):
    PromiseLike<{data: (BrowserProduct & Json)[] | null; error: {message:string} | null}> };
  return db.rpc("customer_product_browser", params);
}
