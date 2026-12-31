import {defaults,themes,readDesign} from "./store-design";
import { searchUrls, snippet, storeRoot, cleanSnippet } from "./store-seo";
import { cache } from "react";
import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import { readHostedStore, validHandle } from "./hosted-store";

/** Always anonymous: a customer portal cookie must never broaden a public site's projection. */
export const readPublicStore = cache(async function readPublicStore(
  handle: string,
) {
  if (!validHandle(handle)) return null;
  const sb = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
      },
    },
  );
  const { data, error } = await sb.rpc("ds_hosted_store_public", {
    p_handle: handle,
  });
  if (error) return null;
  if (data) return readHostedStore(data);
  const site = await sb.rpc("ds_website_public", {p_handle:handle});
  if (site.error || !site.data || site.data.checkoutEnabled !== false) return null;
  const preset = themes.find(t=>t.id===site.data.preset);
  if (!preset) return null;
  const catalogue=readHostedStore({...site.data,design:readDesign(site.data.design)??defaults(preset)},true);
  return catalogue?.design ? catalogue : null;
});
export async function storefrontMeta(
  handle: string,
  index?: string,
  slug?: string,
): Promise<Metadata> {
  const shop = await readPublicStore(handle);
  const p =
    index && shop
      ? shop.products.find((x) => String(x.index) === index)
      : undefined;
  const page =
    slug && shop?.design
      ? shop.studio?.pages?.find((p) => p.enabled && p.slug === slug)
      : undefined;
  if (!shop || (index && !p) || (slug && !page))
    return {
      title: "Store unavailable",
      description: "",
      robots: { index: false, follow: false },
    };
  const content = shop.studio;
  const shared = snippet(shop.name, shop.headline, content, p);
  const title = page ? page.label + " · " + shop.name : shared.title;
  const description = page ? cleanSnippet(page.body, 160) : shared.description;
  const canonical =
    storeRoot(handle) +
    (page ? "/pages/" + page.slug : p ? "/p/" + p.index : "");
  const visible = searchUrls(handle, shop).includes(canonical);
  const image = p?.image || shop.products[0]?.image;
  return {
    title: { absolute: title },
    description,
    ...(visible ? { alternates: { canonical } } : {}),
    robots: { index: visible, follow: visible },
    openGraph: {
      ...(visible ? { url: canonical } : {}),
      type: "website",
      siteName: shop.name,
      title,
      description,
      ...(image
        ? { images: [{ url: image, alt: p?.title || shop.name }] }
        : {}),
    },
  };
}

