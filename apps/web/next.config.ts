import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    // Ensure Turbopack resolves dependencies from this app directory,
    // not from an inferred workspace root higher up the repo.
    root: __dirname,
  },
  // Avoid bundling these heavyweight Node-only dependencies into Next's server
  // runtime chunks. In dev we've seen missing `vendor-chunks/*` modules.
  serverExternalPackages: [
    "neo4j-driver",
    "neo4j-driver-core",
    "neo4j-driver-bolt-connection",
    "neo4j-driver-bolt-connection-v1",
  ],
  experimental: {
    serverActions: {
      bodySizeLimit: "5000mb",
    },
  },
  webpack(config, { dev, isServer }) {
    // Next's server dev runtime sometimes references `vendor-chunks/<pkg>.js`
    // that are never emitted, causing runtime crashes like:
    //   Cannot find module './vendor-chunks/neo4j-driver-bolt-connection.js'
    // Disabling splitChunks on the server in dev keeps everything in the entry
    // chunks and avoids that failure mode.
    if (dev && isServer) {
      config.optimization = config.optimization ?? {};
      config.optimization.splitChunks = false;
    }

    return config;
  },
};

export default nextConfig;
