import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    // Ensure Turbopack resolves dependencies from this app directory,
    // not from an inferred workspace root higher up the repo.
    root: __dirname,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "5000mb",
    },
  },
};

export default nextConfig;
