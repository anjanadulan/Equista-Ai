import { getTranslator } from "@/lib/i18n/server"
import type { MetadataRoute } from "next"

// Colours match the workspace tokens in app/workspace/workspace.css:
// --eq-canvas (#f8f6f0) for the background and --eq-dark (#201e24) for the theme.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { locale, t } = await getTranslator()
  return {
    id: "/workspace",
    name: "EquistaAI",
    short_name: "EquistaAI",
    description: t("home.campusLostAndFoundReportSearchAnd"),
    start_url: "/workspace",
    scope: "/",
    display: "standalone",
    background_color: "#f8f6f0",
    theme_color: "#201e24",
    lang: locale,
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  }
}
