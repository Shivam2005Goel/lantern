import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Names the service worker cache, so each build replaces the last one (spec 03).
  env: { NEXT_PUBLIC_BUILD_ID: String(Date.now()) },
  // Spec 12: plain files on Amplify Hosting. Headers and page rewrites live in services/api/template.yaml.
  output: "export",
  // Keeps the dev badge out of screenshots and demo recordings.
  devIndicators: false,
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
