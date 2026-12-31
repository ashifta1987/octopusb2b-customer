import type { NextConfig } from "next";

// Public project identifiers only. The key is checked for presence, never logged.
const production = "https://qrawnqpxvtjmgncxmffu.supabase.co";
const staging = "https://ydbxqrizjxpduqbgnwxg.supabase.co";
const env = process.env.VERCEL_ENV;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
if (env || process.env.VERCEL || process.env.NODE_ENV === "development") {
  const local = !env && !process.env.VERCEL && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url ?? "");
  const expected = env === "production" ? production : staging;
  if ((!local && url !== expected) || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("Customer portal blocked. Check the Supabase target and publishable key for this environment.");
  }
}

const nextConfig: NextConfig = {
  // The embedded Shopify page needs the same deployment target in the browser as on the server.
  env: {
    NEXT_PUBLIC_PORTAL_ENV: env ?? "development",
    STORE_CATALOGUE_ONLY: process.env.STORE_DOMAIN_ROUTES === undefined ? "off" : "on",
  },
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  poweredByHeader:false,
  async rewrites(){return [{source:"/sourcing/:path*",destination:"/products/:path*"},{source:"/dropshipping/:path*",destination:"/dropship-catalogue/:path*"},{source:"/favicon.ico",destination:"/icon.svg"}]},
  async headers() {
    return [{
      source:"/:path*",
      headers:[
        {key:"Strict-Transport-Security",value:"max-age=31536000"},
        {key:"X-Content-Type-Options",value:"nosniff"},
        {key:"Referrer-Policy",value:"strict-origin-when-cross-origin"},
        ...(process.env.PORTAL_LOCAL_TEST==="1" && !process.env.VERCEL ? [] : [{key:"Content-Security-Policy",value:"upgrade-insecure-requests"}])
      ],
    },{
      source: "/shopify/authorise",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors https://shopify.octopusb2b.com https://admin.shopify.com" },
        { key: "Cache-Control", value: "private, no-store" },
      ],
    }];
  },
  async redirects() {
    // Portal redirects run before the domain allowlist in the request proxy.
    if (process.env.STORE_DOMAIN_ROUTES !== undefined) return [];
    const portalHost = "(?:localhost|127[.]0[.]0[.]1|(?:[a-z0-9-]+[.])*(?:vercel[.]app|octopusb2b[.]com|hostoctopus[.]com)|zayad[.]ygasoap[.]com)";
    return [
      { source: "/", destination: "/octo", permanent: false, has:[{type:"host" as const,value:portalHost}] },
      { source: "/catalogue", destination: "/sourcing", permanent: false },
      { source: "/product/:slug", destination: "/sourcing/:slug", permanent: false },
    ];
  },
  images: {
    formats:["image/webp","image/avif"],
    qualities:[60,75],
    remotePatterns: [
      { protocol: "https", hostname: "qrawnqpxvtjmgncxmffu.supabase.co" },
      { protocol: "https", hostname: "ydbxqrizjxpduqbgnwxg.supabase.co" },
    ],
  },
};

export default nextConfig;
