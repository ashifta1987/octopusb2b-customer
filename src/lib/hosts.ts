/**
 * Application hosts for the customer portal — the single place that knows where the other OctopusB2B apps live.
 *
 * The working website stays on www.hostoctopus.com. Both app.hostoctopus.com
 * and app.octopusb2b.com serve the production customer deployment.
 * Pin production origins because server requests can carry a customer session.
 */
const HOSTS = {
  hq: { production: "hq.octopusb2b.com", staging: "octopus-b2b-git-phase1-closure-verification-sanford1.vercel.app" },
  shopify: { production: "shopify.octopusb2b.com", staging: "shopify-preview.invalid" },
  customer: { production: "app.octopusb2b.com", staging: "octopusb2b-customer-git-phase1-closure-verification-sanford1.vercel.app" },
} as const;
export type AppId = keyof typeof HOSTS;

const deployment = process.env.VERCEL_ENV ?? process.env.NEXT_PUBLIC_PORTAL_ENV;

/** https origin of an application for this environment. */
export function appOrigin(id: AppId, env: string | undefined = deployment): string {
  if (env === "production") return "https://" + HOSTS[id].production;
  return "https://" + HOSTS[id].staging;
}
/** Host name only (for cookie / CSP rules). */
export const appHost = (id: AppId, env?: string | undefined) => appOrigin(id, env).replace("https://", "");
/** Absolute URL of a path on an application. */
export const appUrl = (id: AppId, path: string, env?: string | undefined) => appOrigin(id, env) + (path.startsWith("/") ? path : "/" + path);
