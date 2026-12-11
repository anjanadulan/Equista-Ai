import {
  Geist_Mono,
  IBM_Plex_Sans,
  Noto_Sans_Sinhala,
  Noto_Sans_Tamil,
  Source_Sans_3,
} from "next/font/google"
import type { Metadata, Viewport } from "next"

import "./globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { RegisterServiceWorker } from "@/components/pwa/register-sw"
import { TranslationProvider } from "@/lib/i18n/client"
import { getLocale } from "@/lib/i18n/server"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  applicationName: "EquistaAI",
  appleWebApp: { capable: true, title: "EquistaAI", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
}

export const viewport: Viewport = {
  themeColor: "#201e24",
  width: "device-width",
  initialScale: 1,
}

const sourceSans3Heading = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-source-heading",
})

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  variable: "--font-ibm-sans",
})

const sinhala = Noto_Sans_Sinhala({
  subsets: ["sinhala"],
  variable: "--font-sinhala",
  preload: false,
})
const tamil = Noto_Sans_Tamil({
  subsets: ["tamil"],
  variable: "--font-tamil",
  preload: false,
})

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const locale = await getLocale()
  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={cn(
        "font-sans antialiased",
        fontMono.variable,
        ibmPlexSans.variable,
        sourceSans3Heading.variable,
        sinhala.variable,
        tamil.variable
      )}
    >
      <body>
        <TranslationProvider locale={locale}>
          <ThemeProvider>{children}</ThemeProvider>
        </TranslationProvider>
        <RegisterServiceWorker />
      </body>
    </html>
  )
}
