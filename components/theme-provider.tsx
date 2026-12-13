"use client"

import * as React from "react"
import { MoonIcon, SunIcon } from "@phosphor-icons/react"
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes"
import { useTranslator } from "@/lib/i18n/client"

function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      {...props}
    >
      {children}
    </NextThemesProvider>
  )
}

/** Both icons render on the server; CSS shows the one for the active theme, so nothing flashes. */
function ThemeToggle() {
  const { t } = useTranslator()
  const { resolvedTheme, setTheme } = useTheme()
  return (
    <button
      type="button"
      className="eq-icon-link eq-theme-toggle"
      aria-label={t("nav.toggleTheme")}
      title={t("nav.toggleTheme")}
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <MoonIcon className="eq-theme-moon" size={20} weight="duotone" aria-hidden />
      <SunIcon className="eq-theme-sun" size={20} weight="duotone" aria-hidden />
    </button>
  )
}

export { ThemeProvider, ThemeToggle }
