export const destinations = new Map(Object.entries({
  dashboard: "/integrations", products: "/dropship-catalogue?channel=shopify",
  import: "/dropship/pushed?tab=import", linked: "/dropship/pushed?tab=linked",
  pricing: "/dropship/pushed?tab=pricing", issues: "/dropship/pushed?tab=issues",
  orders: "/dropship?view=activity#orders", stock: "/warehouse", shipments: "/shipments",
  wallet: "/wallet", stores: "/integrations", reports: "/dashboard",
  settings: "/settings", support: "/support",
}));

type Store = {platform?:string|null; shop?:string|null; status?:string|null};
export function shopName(domain?:string|null) {
  return domain?.toLowerCase().match(/^([a-z0-9][a-z0-9-]{0,62})\.myshopify\.com$/)?.[1];
}

export function adminLink(store:Store) {
  const name = shopName(store.shop);
  return name && store.status === "active" && store.platform === "shopify"
    ? "https://admin.shopify.com/store/" + name + "/apps/octopus-dropship-2" : null;
}

export function storeDestination(stores:Store[], domain:string, view:string) {
  const name = shopName(domain);
  const active = stores.filter(s => adminLink(s));
  if (!name || !active.some(s => shopName(s.shop) === name)) return null;
  // Company-wide tools must not imply that one specific store has been selected.
  if (active.length > 1 && view !== "stores") return "/integrations?shopify=multiple";
  return destinations.get(view) ?? null;
}
