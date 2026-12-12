import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/", destination: "/dashboard", permanent: false },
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
