import {
  Noto_Sans_Sinhala,
  Noto_Sans_Tamil,
  Poppins,
} from "next/font/google"
import type { Metadata, Viewport } from "next"

import "./globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { MotionProvider } from "@/components/ui/motion-provider"
import { ToastProvider } from "@/components/ui/toast"
import { RegisterServiceWorker } from "@/components/pwa/register-sw"
import { TranslationProvider } from "@/lib/i18n/client"
import { getLocale } from "@/lib/i18n/server"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: { template: "%s · EquistaAI", default: "EquistaAI" },
  applicationName: "EquistaAI",
  appleWebApp: { capable: true, title: "EquistaAI", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#cbc5f4" },
    { media: "(prefers-color-scheme: dark)", color: "#15132a" },
  ],
  width: "device-width",
  initialScale: 1,
}

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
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
        poppins.variable,
        sinhala.variable,
        tamil.variable
      )}
    >
      <body>
        <TranslationProvider locale={locale}>
          <ThemeProvider>
            <MotionProvider>
              <ToastProvider>{children}</ToastProvider>
            </MotionProvider>
          </ThemeProvider>
        </TranslationProvider>
        <RegisterServiceWorker />
      </body>
    </html>
  )
}
