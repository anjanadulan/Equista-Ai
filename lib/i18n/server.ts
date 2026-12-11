import "server-only"

import { cookies, headers } from "next/headers"
import { cache } from "react"
import { readViewer } from "@/lib/auth/viewer"
import { LOCALE_COOKIE, resolveLocale } from "./locale"
import { createTranslator } from "./messages"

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
