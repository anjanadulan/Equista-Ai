"use client"

import { MotionConfig } from "motion/react"
import { useSyncExternalStore, type ReactNode } from "react"

const reducedMotion = "(prefers-reduced-motion: reduce)"

function subscribe(notify: () => void) {
  const preference = window.matchMedia(reducedMotion)
  preference.addEventListener("change", notify)
  return () => preference.removeEventListener("change", notify)
}

// MotionConfig also disables transform and layout animation. Read the preference
// explicitly where opacity or other non-transform properties would still animate.
export function useMotionDisabled() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(reducedMotion).matches, () => false)
}

export function MotionProvider({ children }: { children: ReactNode }) {
  const disabled = useMotionDisabled()
  return (
    <MotionConfig reducedMotion={disabled ? "always" : "never"}>
      {children}
    </MotionConfig>
  )
}
