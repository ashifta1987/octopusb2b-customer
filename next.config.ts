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
  env: { NEXT_PUBLIC_PORTAL_ENV: env ?? "development" },
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  async headers() {
    return [{
      source: "/shopify/authorise",
      headers: [
        { key: "Content-Security-Policy", value: env !== "production" ? "frame-ancestors 'none'" : "frame-ancestors https://shopify.octopusb2b.com https://admin.shopify.com" },
        { key: "Cache-Control", value: "private, no-store" },
      ],
    }];
  },
  async redirects() {
    return [
      { source: "/", destination: "/octo", permanent: false },
      { source: "/catalogue", destination: "/products", permanent: false },
      { source: "/product/:slug", destination: "/products/:slug", permanent: false },
    ];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "qrawnqpxvtjmgncxmffu.supabase.co" },
      { protocol: "https", hostname: "**" },
    ],
  },
};

export default nextConfig;
