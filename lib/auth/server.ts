import "server-only"

import { createNeonAuth } from "@neon/auth/next/server"
import { createAuthServer, extractNeonAuthCookies } from "@neon/auth/server"
import { headers } from "next/headers"

const baseUrl = process.env.NEON_AUTH_BASE_URL
const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET

if (!baseUrl || !cookieSecret) {
  throw new Error(
    "NEON_AUTH_BASE_URL and NEON_AUTH_COOKIE_SECRET are required."
  )
}

export const auth = createNeonAuth({
  baseUrl,
  cookies: { secret: cookieSecret },
})

const sessionReader = createAuthServer({
  baseUrl,
  cookieSecret,
  context: async () => {
    const incoming = await headers()
    return {
      getCookies: () => extractNeonAuthCookies(incoming),
      getHeader: (name) => incoming.get(name),
      getOrigin: () =>
        incoming.get("origin") ??
        incoming.get("referer")?.split("/").slice(0, 3).join("/") ??
        "",
      getFramework: () => "nextjs",
      // The route handler writes cookies. Server Component reads are read-only.
      setCookie: () => {},
    }
  },
})

export async function getVerifiedAuthSession() {
  // A signed-out request needs no upstream session lookup. Requests carrying
  // Neon credentials still go through the uncached provider check below.
  if (!extractNeonAuthCookies(await headers())) {
    return { data: null, error: null }
  }

  return sessionReader.getSession({
    query: { disableCookieCache: "true", disableRefresh: "true" },
  })
}
