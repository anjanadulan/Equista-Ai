"use client"

import type { ReactNode } from "react"
import { Action } from "@/components/workspace/ui"

export function ReloadButton({ children }: { children: ReactNode }) {
  return <Action onClick={() => window.location.reload()}>{children}</Action>
}
