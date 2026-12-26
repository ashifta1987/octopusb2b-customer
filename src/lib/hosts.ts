/**
 * Application hosts for the customer portal — the single place that knows where the other OctopusB2B apps live.
 *
 * The working website stays on www.hostoctopus.com. Both app.hostoctopus.com
 * and app.octopusb2b.com serve the production customer deployment.
 * Pin production origins because server requests can carry a customer session.
 */
const HOSTS = {
  hq: { production: "hq.octopusb2b.com", staging: "octopus-b2b-git-staging-sanford1.vercel.app" },
  shopify: { production: "shopify.octopusb2b.com", staging: "shopify.staging.hostoctopus.com" },
  customer: { production: "app.octopusb2b.com", staging: "app.staging.hostoctopus.com" },
} as const;
export type AppId = keyof typeof HOSTS;

const deployment = process.env.VERCEL_ENV ?? process.env.NEXT_PUBLIC_PORTAL_ENV;

/** https origin of an application for this environment. */
export function appOrigin(id: AppId, env: string | undefined = deployment): string {
  if (env === "production") return "https://" + HOSTS[id].production;
  const hq = process.env.NEXT_PUBLIC_MOTHER_URL?.replace(/\/+$/, "");
  const shopify = process.env.NEXT_PUBLIC_SHOPIFY_APP_URL?.replace(/\/+$/, "");
  if (id === "hq" && (hq === "https://staging.hostoctopus.com" || hq === "https://octopus-b2b-git-staging-dropship-6b10-sanford1.vercel.app")) return hq;
  if (id === "shopify" && shopify === "https://octopus-dropship-staging.vercel.app") return shopify;
  return "https://" + HOSTS[id].staging;
}
/** Host name only (for cookie / CSP rules). */
export const appHost = (id: AppId, env?: string | undefined) => appOrigin(id, env).replace("https://", "");
/** Absolute URL of a path on an application. */
export const appUrl = (id: AppId, path: string, env?: string | undefined) => appOrigin(id, env) + (path.startsWith("/") ? path : "/" + path);
