import { getTranslator } from "@/lib/i18n/server"
import type { MetadataRoute } from "next"

// Colours match the light tokens in app/globals.css (--background and --canvas)
// and the theme colour in app/layout.tsx.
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
    background_color: "#f4f4fa",
    theme_color: "#cbc5f4",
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
