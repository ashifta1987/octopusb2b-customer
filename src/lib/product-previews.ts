import type { getViewer } from "./viewer";
import { customerProducts } from "./customer-products";
import { isObj } from "./untyped";
import { readDropshipProduct } from "./dropship";

type Client = Awaited<ReturnType<typeof getViewer>>["supabase"];
type Preview = { title: string; image: string | null; description: string | null };

export async function requestPreview(db: Client, id?: string): Promise<Preview | null> {
  if (!id || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) return null;
  const { data } = await db.from("products").select("title,image_url,description").eq("id", id)
    .maybeSingle<{title: string; image_url: string | null; description: string | null}>();
  if (data) return { title: data.title, image: data.image_url, description: data.description };
  const row = (await customerProducts(db, {p_id: id})).data?.[0];
  const product = isObj(row) && row.product_id === id ? readDropshipProduct(row) : null;
  return product ? { title: product.title ?? "Product", image: product.images.find(url => url.startsWith("https://")) ?? null, description: product.description } : null;
}

// History retains the recorded title. Resolve only photos, under the viewer's permissions.
export async function historyPhotos(db: Client, ids: (string | null | undefined)[], dropship = false) {
  const keys = [...new Set(ids.filter((id): id is string => !!id))];
  const photos = new Map<string, string>();
  if (dropship) {
    // Use the same viewer-scoped catalogue as checkout. Repeated orders
    // share one lookup per product, with bounded concurrency for long lists.
    for (let i = 0; i < keys.length; i += 5) {
      await Promise.all(keys.slice(i, i + 5).map(async id => {
        const row = (await customerProducts(db, { p_id: id })).data?.[0];
        if (!isObj(row) || row.product_id !== id) return;
        const url = readDropshipProduct(row)?.images.find(u => u.startsWith("https://"));
        if (url) photos.set(id, url);
      }));
    }
    return photos;
  }
  for (let n = 0; n < keys.length; n += 80) {
    const batch = keys.slice(n, n + 80);
    const { data } = await db.from("products").select("id,image_url").in("id", batch)
      .returns<{ id: string; image_url: string | null }[]>();
    for (const p of data ?? []) if (p.image_url) photos.set(p.id, p.image_url);
  }
  return photos;
}

export async function orderPreview(db: Client, orderId: string) {
  const { data } = await db.from("orders").select("rfq_id,pool_id").eq("id", orderId)
    .maybeSingle<{rfq_id: string | null; pool_id: string | null}>();
  const ref = data?.rfq_id ?? data?.pool_id;
  if (!ref) return null;
  const row = await db.from(data?.rfq_id ? "rfqs" : "pools").select("product_id").eq("id", ref)
    .maybeSingle<{product_id: string | null}>();
  return requestPreview(db, row.data?.product_id ?? undefined);
}
