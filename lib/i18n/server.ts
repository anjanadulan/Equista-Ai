import "server-only"

import type { Metadata } from "next"
import { cookies, headers } from "next/headers"
import { cache } from "react"
import { readViewer } from "@/lib/auth/viewer"
import { LOCALE_COOKIE, resolveLocale } from "./locale"
import { createTranslator, type MessageKey } from "./messages"

export const getLocale = cache(async () => {
  const [cookieStore, requestHeaders, session] = await Promise.all([
    cookies(),
    headers(),
    // Protected pages still enforce their own session checks. Public pages can
    // render with the browser preference when the identity service is down.
    readViewer().catch(() => null),
  ])
  return resolveLocale(
    session?.viewer?.locale,
    cookieStore.get(LOCALE_COOKIE)?.value,
    requestHeaders.get("accept-language")
  )
})

export const getTranslator = cache(async () =>
  createTranslator(await getLocale())
)

/** `generateMetadata` for a page whose tab title is one message; the root layout adds the app name. */
export function titled(key: MessageKey) {
  return async (): Promise<Metadata> => ({ title: (await getTranslator()).t(key) })
}
