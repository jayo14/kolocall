import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // No same-origin proxy: REST calls go directly to NEXT_PUBLIC_BACKEND_URL
  // (see lib/api.ts). Rewrites removed to avoid 404s on Vercel where the
  // /backend path isn't routed to the Render backend.
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" }, // allow same-origin iframe (embedded phone)
          { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
