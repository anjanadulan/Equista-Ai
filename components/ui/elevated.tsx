"use client"

import { useRender } from "@base-ui/react/use-render"

export function Elevated({
  offset,
  render,
  ...props
}: useRender.ComponentProps<"div"> & { offset: 2 | 4 }) {
  return useRender({
    defaultTagName: "div",
    render,
    props,
    state: { elevation: offset },
    stateAttributesMapping: { elevation: (level) => ({ "data-elevation": String(level) }) },
  })
}
