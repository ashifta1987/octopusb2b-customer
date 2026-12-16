/**
 * Mother (HQ) customer paths → customer-portal pages.
 *
 * Mother still emits legacy `/account/...` links in RPC payloads, notification copy and e-mails. On Mother itself
 * proxy.ts redirects those to this portal (lib/customer-destination.ts); when the portal renders such a link it must
 * translate it locally instead of pointing back at Mother. Keep this table aligned with Mother's
 * lib/customer-destination.ts (Phase 1 architecture audit, 16 Dec 2026).
 */
const PAGES: Record<string, string> = {
  "": "/dashboard", assistant: "/octo", action: "/dashboard", services: "/dashboard",
  kyc: "/verification", settings: "/settings", "settings/security": "/settings/security", "settings/team": "/settings/team",
  notifications: "/notifications", wallet: "/wallet", ledger: "/wallet", invoices: "/invoices", orders: "/orders",
  support: "/support", warehouse: "/warehouse", shipping: "/shipping", brand: "/brand", pools: "/pools",
  sourcing: "/requests", rfqs: "/requests", requests: "/requests", quotes: "/quotes",
  turnkey: "/turnkey-projects", "turnkey/new": "/turnkey-projects/new",
  dropship: "/dropship", "dropship/catalogue": "/dropship-catalogue", "dropship/orders": "/dropship#orders",
  "dropship/packing": "/shipments", "dropship/reports": "/dashboard", "dropship/import": "/dropship/pushed?tab=import",
  "dropship/settings": "/settings", "dropship/wallet": "/wallet", "dropship/billing": "/plan",
  "dropship/private-stock": "/warehouse", "dropship/stores": "/integrations", "dropship/integrations": "/integrations",
  "dropship/pushed": "/dropship/pushed", "dropship/push": "/dropship/pushed", "dropship/pricing": "/dropship/pushed?tab=pricing",
  "dropship/support": "/support", "dropship/join": "/account/invitations", "dropship/onboarding": "/dropship/new",
};

/** Portal path for a Mother customer path; unchanged for a portal-native path; null for anything unsafe. */
export function portalHref(href: string | null | undefined): string | null {
  if (!href || !href.startsWith("/") || href.startsWith("//") || /[\\\u0000-\u001f]/.test(href)) return null;
  const url = new URL(href, "https://portal.invalid");
  const path = url.pathname;
  const query = url.searchParams.toString();
  const clean = path.replace(/\/+$/, "");
  if (clean !== "/account" && !clean.startsWith("/account/")) {
    if (clean === "/login" || clean === "/signup") return "/sign-in";
    if (clean === "/shop" || clean.startsWith("/shop/")) return "/dashboard";
    return href;
  }
  const key = clean.slice("/account/".length);
  if (key === "dropship/catalogue" && url.searchParams.get("list") === "1") return "/dropship/pushed?tab=import";
  if (key === "dropship/stores/finish") {
    const shop = url.searchParams.get("shop") ?? "";
    const receipt = url.searchParams.get("receipt") ?? "";
    if (!receipt || receipt.length > 1024 || !/^[a-z0-9-]+\.myshopify\.com$/i.test(shop)) return "/integrations";
    return "/integrations/shopify/start?" + new URLSearchParams({ shop, receipt });
  }
  if (key.startsWith("dropship/orders/")) return "/dropship#orders";
  const detail = /^(support|dropship\/catalogue)\/([a-zA-Z0-9_-]+)$/.exec(key);
  if (detail) return (detail[1] === "support" ? "/support/" : "/dropship-catalogue/") + detail[2];
  if (key.startsWith("dropship/integrations/")) return "/integrations";
  if (key.startsWith("dropship/support/")) return "/support";
  const root = key.split("/")[0];
  const target = Object.prototype.hasOwnProperty.call(PAGES, key) ? PAGES[key] : Object.prototype.hasOwnProperty.call(PAGES, root) ? PAGES[root] : "/dashboard";
  if (key === "dropship/pushed" && query) {
    const q = new URLSearchParams(query);
    const tab = q.get("f") === "failed" ? "issues" : q.get("tab");
    return "/dropship/pushed?tab=" + (tab && ["issues", "pricing", "import", "linked"].includes(tab) ? tab : "linked");
  }
  return target;
}
