import { adminLink } from "@/lib/shopify-links";

export function ShopifyAdminLink({store}:{store:Parameters<typeof adminLink>[0]}) {
  const url = adminLink(store);
  return url ? <a className="my-2 inline-flex rounded-button border border-primary bg-white px-3 py-2 text-sm font-semibold text-primary hover:bg-blue-50"
    href={url} target="_blank" rel="noopener noreferrer">Open Shopify Admin ↗</a> : null;
}
