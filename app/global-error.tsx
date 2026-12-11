"use client"

import { useSyncExternalStore } from "react"
import { ThemeProvider } from "@/components/theme-provider"
import { TranslationProvider } from "@/lib/i18n/client"
import { DEFAULT_LOCALE, LOCALE_COOKIE, resolveLocale } from "@/lib/i18n/locale"
import AppError from "./error"
import "./globals.css"

// The root layout and its translator are unavailable when this boundary renders.
function browserLocale() {
  const cookie = document.cookie
    .split("; ")
    .find((value) => value.startsWith(LOCALE_COOKIE + "="))
  return resolveLocale(
    null,
    cookie?.slice(LOCALE_COOKIE.length + 1),
    navigator.languages.join(",")
  )
}

const subscribe = () => () => {}

export default function GlobalError({ retry }: { retry: () => void }) {
  const locale = useSyncExternalStore(
    subscribe,
    browserLocale,
    () => DEFAULT_LOCALE
  )
  return (
    <html
      lang={locale}
      className="font-sans antialiased"
      suppressHydrationWarning
    >
      <body>
        <TranslationProvider locale={locale}>
          <ThemeProvider>
            <AppError retry={retry} />
          </ThemeProvider>
        </TranslationProvider>
      </body>
    </html>
  )
}
