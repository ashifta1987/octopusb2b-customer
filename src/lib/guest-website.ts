const stagingHQ = "https://octopus-b2b-git-staging-dropship-6b10-sanford1.vercel.app";
const website = process.env.VERCEL_ENV === "preview" && process.env.NEXT_PUBLIC_MOTHER_URL === stagingHQ
  ? stagingHQ : "https://www.hostoctopus.com";
export const guestHome = website + "/";
const publicPages = new Set([
  "/auth", "/verify-account", "/account/invitations", "/integrations/shopify", "/integrations/shopify/start",
  "/shopify", "/shopify/authorise", "/robots.txt", "/favicon.ico",
]);

// This is a navigation rule. Auth callbacks, signed integrations, static assets,
// server actions and API handlers retain their own access controls.
export function guestWebsite(path: string, params: URLSearchParams, method: string): string | null {
  if (!["GET", "HEAD"].includes(method) || publicPages.has(path) ||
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

// Keep private preview routes in this deployment. Carry only the selected sourcing ID.
export function previewSignIn(path: string, params: URLSearchParams, origin: string) {
  if (!["/dropship/store-builder", "/dropship/new", "/dropship/pushed", "/dropship"].includes(path)) return null;
  const login = new URL("/sign-in", origin);
  const source = params.get("product") ?? "";
  const keep = path === "/dropship/new" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(source);
  login.searchParams.set("from", "website");
  login.searchParams.set("next", keep ? path + "?product=" + source : path);
  return login;
}
