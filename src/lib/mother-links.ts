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
  shipments: "/shipments", documents: "/documents", payments: "/pay", refund: "/refund", samples:"/sample", "orders/approvals":"/orders/approvals",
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
  if (!href || !href.startsWith("/") || href.startsWith("//") || /[\\\x00-\x1f\x7f]/.test(href)) return null;
  const [path, query = ""] = href.split("#", 1)[0].split("?", 2);
  const clean = path.replace(/\/+$/, "");
  if (clean === "/account/invitations") return href;
  if (clean !== "/account" && !clean.startsWith("/account/")) {
    if (clean === "/login" || clean === "/signup") return "/sign-in";
    if (clean === "/shop/products") return "/sourcing";
    const product = /^\/shop\/products\/([a-zA-Z0-9_-][\w.-]*)$/.exec(clean);
    if (product) return "/sourcing/" + product[1];
    const pool = /^\/shop\/pools\/([a-zA-Z0-9_-]+)$/.exec(clean);
    if (pool) return "/pools/" + pool[1];
    if (clean === "/shop/pools") return "/pools";
    if (clean === "/shop/turnkey" || clean.startsWith("/shop/turnkey/")) return "/turnkey";
    if (clean === "/shop/quote-list") return "/cart";
    if (clean === "/shop" || clean.startsWith("/shop/")) return "/dashboard";
    return href;
  }
  const key = clean.slice("/account/".length);
  if (key === "turnkey/new") {
    const params = new URLSearchParams(query);
    const project = params.get("project_id") || params.get("project") || "";
    return "/turnkey-projects/new" + (/^[\w-]{1,128}$/.test(project) ? "?project_id=" + project : "");
  }
  if (key === "brand") {
    const project = new URLSearchParams(query).get("project");
    return project ? "/brand?project=" + encodeURIComponent(project) : "/brand";
  }
  if (/^(orders|quotes|pools|shipments|documents|dropship\/orders)\/[a-zA-Z0-9_-]+$/.test(key)) return "/" + key;
  const request = /^(?:sourcing|rfqs|requests)\/([a-zA-Z0-9_-]+)$/.exec(key);
  if (request) return "/requests/" + request[1];
  const project = /^turnkey\/(TKP-\d+)$/.exec(key);
  if (project) return "/turnkey-projects?project=" + project[1];
  if (key.startsWith("dropship/orders/")) return "/dropship#orders";
  const detail = /^(support|dropship\/catalogue)\/([a-zA-Z0-9_-]+)$/.exec(key);
  if (detail) return (detail[1] === "support" ? "/support/" : "/dropship-catalogue/") + detail[2];
  if (key.startsWith("dropship/integrations/")) return "/integrations";
  if (key.startsWith("dropship/support/")) return "/support";
  if ((key === "dropship/pushed" || key === "dropship/push") && query) {
    const q = new URLSearchParams(query);
    const tab = q.get("f") === "failed" ? "issues" : q.get("tab");
    if (tab && ["issues", "pricing", "import", "linked"].includes(tab)) return "/dropship/pushed?tab=" + tab;
  }
  const section = key.split("/")[0];
  if (Object.hasOwn(PAGES, key)) return PAGES[key];
  return Object.hasOwn(PAGES, section) ? PAGES[section] : "/dashboard";
}

/** Only redirect legacy browser navigations. Leave form posts and native portal routes alone. */
export function legacyRedirect(method: string, path: string, search: string): string | null {
  if (method !== "GET" && method !== "HEAD") return null;
  if (!/^\/(?:(?:account|shop)(?:\/|$)|(?:login|signup)\/?$)/.test(path)) return null;
  const href = path + search;
  const target = portalHref(href);
  return target === href ? null : target;
}

// The retired alias still receives old bookmarks. Keep callbacks, uploads,
// API requests and server actions on the origin where they started.
export function customerBookmark(method: string, host: string, path: string, search: string) {
  if (host !== "app.hostoctopus.com" || (method !== "GET" && method !== "HEAD")) return null;
  if (path !== "/" && !/^\/(octo|dashboard|sourcing|turnkey|turnkey-projects|dropshipping|products|dropship-catalogue|dropship|orders|quotes|requests|warehouse|shipping|wallet|invoices|notifications|support|settings|pools|brand|documents|shipments|account|shop|login|signup|sign-in)(\/|$)/.test(path)) return null;
  const destination = new URL("https://app.octopusb2b.com");
  destination.pathname = path === "/" ? "/octo" : path;
  destination.search = search;
  return destination;
}
