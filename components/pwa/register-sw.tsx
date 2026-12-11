"use client"

import { useEffect } from "react"

// The service worker runs in production builds. Set NEXT_PUBLIC_PWA_DEV=true to test it
// under `next dev`. Development builds stay uncached by default.
export function RegisterServiceWorker() {
  useEffect(() => {
    const enabled =
      process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_PWA_DEV === "true"
    if (!enabled || !("serviceWorker" in navigator)) return

    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Registration is an enhancement. The app works without it.
    })
  }, [])

  return null
}
