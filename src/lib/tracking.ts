/**
 * The buyer-facing tracking page for a shipment.
 *
 * The admin app serves a white-label page at /t/<tracking_token>: our name,
 * our reference, no carrier branding, and the scan-by-scan events behind it.
 * It is the same page the admin app is built to send to Shopify as the
 * fulfilment's tracking URL (lib/connectors/shopify-tracking.ts there), so a
 * merchant who shares it shows their buyer exactly what Shopify will.
 *
 * Merchants can read `shipments.tracking_token` for their own shipments (RLS
 * scopes the rows); the token is the page's only key, so it is treated as a
 * link to share, not as a secret to hide from its owner.
 */
const BASE = (process.env.NEXT_PUBLIC_TRACKING_BASE_URL || "https://www.hostoctopus.com").replace(/\/+$/, "");

export function trackingPageUrl(token: string | null | undefined): string | null {
  const t = (token ?? "").trim();
  return t ? `${BASE}/t/${encodeURIComponent(t)}` : null;
}
