const website = "https://www.hostoctopus.com";
export const guestHome = website + "/";
const publicPages = new Set([
  "/auth", "/verify-account", "/account/invitations", "/integrations/shopify", "/integrations/shopify/start",
  "/shopify", "/shopify/authorise", "/robots.txt", "/favicon.ico",
]);

// This is a navigation rule. Auth callbacks, signed integrations, static assets,
// server actions and API handlers retain their own access controls.
export function guestWebsite(path: string, params: URLSearchParams, method: string): string | null {
  if (!["GET", "HEAD"].includes(method) || publicPages.has(path) ||
      ["/.well-known/oauth-authorization-server", "/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/api/store-mcp",
       "/.well-known/oauth-protected-resource/api/storefront/assistant",
       "/.well-known/oauth-authorization-server/api/storefront/assistant"].includes(path) ||
      /^\/(api|auth|_next)(\/|$)/.test(path)) return null;
  if (path === "/sign-in") {
    // Permit explicit website entry, existing account invitations and failed OAuth retries.
    const next = params.get("next") ?? "";
    if (params.get("from") === "website" || params.has("error") ||
        /^\/(shopify|integrations\/shopify|account\/invitations|verify-account)(?:[/?]|$)/.test(next)) return null;
    return guestHome;
  }
  if (path === "/terms") return website + "/legal/terms";
  if (path === "/help") return website + "/help";
  if (path === "/shipping") return website + "/shipping";
  if (path === "/wallet") return website + "/wallet";
  const page = path === "/search" ? "/sourcing" : path;
  const catalogue = /^\/(sourcing|turnkey|dropshipping)(?:\/([^/]+))?(?:\/sample(?:\/checkout)?)?$/.exec(page);
  if (!catalogue) return guestHome;
  const [,kind,key] = catalogue;
  if (key && (!/^[\w%-][\w.%-]{0,255}$/.test(key) || /%(?:2f|5c|2e|25)/i.test(key))) return guestHome;
  const url = new URL("/catalogue/" + kind + (key ? "/" + key : ""), website);
  if (!key) {
    for (const field of ["q","category","page","moq","lead","ready"]) {
      const value = params.get(field)?.trim();
      if (value && value.length <= 160 && !/[\x00-\x1f]/.test(value)) url.searchParams.set(field, value);
    }
  }
  if (kind === "dropshipping" && key) {
    const country = params.get("country")?.toUpperCase() ?? "";
    const qty = params.get("qty") ?? "";
    const variant = params.get("variant") ?? "";
    if (/^[A-Z]{2}$/.test(country)) url.searchParams.set("country",country);
    if (/^[123]$/.test(qty)) url.searchParams.set("qty",qty);
    if (/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(variant)) url.searchParams.set("variant",variant);
  }
  return url.href;
}

// Carry only the selected store and an optional review through sign-in.
// The destination still checks ownership before displaying either.
export function connectedSiteReturn(path: string, query: URLSearchParams, method: string) {
  if (path !== "/dropship/connected-sites" || !["GET", "HEAD"].includes(method)) return null;
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const site = query.get("site") ?? "";
  if (!uuid.test(site)) return path;
  const review = query.get("review") ?? "";
  return path + "?site=" + site + (uuid.test(review) ? "&review=" + review : "");
}
