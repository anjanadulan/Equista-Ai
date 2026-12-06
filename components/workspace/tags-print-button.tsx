"use client"

import { Action } from "./ui"

export function TagPrintButton() {
  return <Action onClick={() => window.print()}>Print sheet</Action>
}
