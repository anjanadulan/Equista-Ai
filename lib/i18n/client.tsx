"use client"

import { createContext, useContext, useMemo, type ReactNode } from "react"
import { DEFAULT_LOCALE, type Locale } from "./locale"
import { createTranslator } from "./messages"

const TranslationContext = createContext(createTranslator(DEFAULT_LOCALE))

export function TranslationProvider({
  locale,
  children,
}: {
  locale: Locale
  children: ReactNode
}) {
  const translator = useMemo(() => createTranslator(locale), [locale])
  return (
    <TranslationContext.Provider value={translator}>
      {children}
    </TranslationContext.Provider>
  )
}

export function useTranslator() {
  return useContext(TranslationContext)
}
