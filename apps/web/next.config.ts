import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Names the service worker cache, so each build replaces the last one (spec 03).
  env: { NEXT_PUBLIC_BUILD_ID: String(Date.now()) },
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
