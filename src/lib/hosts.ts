/**
 * Application hosts for the customer portal — the single place that knows where the other OctopusB2B apps live.
 *
 * Mirrors the application registry in ashifta1987/octopusb2b-platform (registry.json v2) and the Mother module
 * lib/satellites/domains.ts. hostoctopus.com and vercel.app are the working hosts until the public website launch;
 * the permanent hosts are subdomains of octopusb2b.com. Never write a hostname anywhere else in this repo.
 *
 * Environment: production (VERCEL_ENV=production) talks to the production Mother on hq.octopusb2b.com; every other
 * environment talks to the staging Mother (branch `staging`). NEXT_PUBLIC_MOTHER_URL / NEXT_PUBLIC_SHOPIFY_APP_URL
 * override for a specific environment.
 */
const HOSTS = {
  hq: { production: "hq.octopusb2b.com", staging: "octopus-b2b-git-phase1-closure-verification-sanford1.vercel.app" },
  shopify: { production: "shopify.octopusb2b.com", staging: "shopify-preview.invalid" },
  customer: { production: "app.octopusb2b.com", staging: "octopusb2b-customer-git-phase1-closure-verification-sanford1.vercel.app" },
} as const;
export type AppId = keyof typeof HOSTS;

const OVERRIDE: Record<AppId, string | undefined> = {
  hq: process.env.NEXT_PUBLIC_MOTHER_URL,
  shopify: process.env.NEXT_PUBLIC_SHOPIFY_APP_URL,
  customer: process.env.NEXT_PUBLIC_CUSTOMER_PORTAL_URL,
};

export const isProduction = (env: string | undefined = process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV) => env === "production";

/** https origin of an application for this environment. */
export function appOrigin(id: AppId, env: string | undefined = process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV): string {
  const override = OVERRIDE[id]?.replace(/\/+$/, "");
  if (isProduction(env) && override && /^https:\/\/[a-z0-9.-]+$/i.test(override)) return override;
  return "https://" + HOSTS[id][isProduction(env) ? "production" : "staging"];
}
/** Host name only (for cookie / CSP rules). */
export const appHost = (id: AppId, env?: string | undefined) => appOrigin(id, env).replace("https://", "");
/** Absolute URL of a path on an application. */
export const appUrl = (id: AppId, path: string, env?: string | undefined) => appOrigin(id, env) + (path.startsWith("/") ? path : "/" + path);
