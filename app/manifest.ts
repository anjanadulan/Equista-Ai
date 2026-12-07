import type { MetadataRoute } from "next"

// Colours match the workspace tokens in app/workspace/workspace.css:
// --eq-canvas (#f8f6f0) for the background and --eq-dark (#201e24) for the theme.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/workspace",
    name: "EquistaAI",
    short_name: "EquistaAI",
    description: "Campus lost and found: report, search and return items.",
    start_url: "/workspace",
    scope: "/",
    display: "standalone",
    background_color: "#f8f6f0",
    theme_color: "#201e24",
    lang: "en",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  }
}
