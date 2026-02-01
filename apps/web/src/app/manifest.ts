import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Codeza",
    short_name: "Codeza",
    description: "Portfolio Network",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0b1220",
    theme_color: "#0b1220",
    icons: [
      {
        // Served by Next.js via src/app/icon.tsx
        src: "/icon",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
