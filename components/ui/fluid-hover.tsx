"use client"

import { AnimatePresence, motion } from "motion/react"
import { useRender } from "@base-ui/react/use-render"
import type { ReactNode } from "react"
import { useFluidHover } from "@/hooks/use-fluid-hover"
import { useMotionDisabled } from "@/components/ui/motion-provider"
import { spring } from "@/lib/springs"

export function FluidHover({
  as: Group = "div",
  render,
  ref,
  selector,
  trackSelection = false,
  children,
  ...props
}: useRender.ComponentProps<"div"> & {
  as?: "div" | "nav"
  selector: string
  trackSelection?: boolean
}) {
  const { root, hover, selected } = useFluidHover(selector, trackSelection)
  const disabled = useMotionDisabled()

  function highlight(rect: NonNullable<typeof hover>, active: boolean): ReactNode {
    return (
      <motion.span
        key={active ? "selection" : "hover"}
        aria-hidden
        className="fluid-highlight"
        data-selected={active || undefined}
        initial={disabled ? false : { ...rect, opacity: active ? 1 : 0 }}
        animate={{ ...rect, opacity: 1 }}
        exit={disabled ? undefined : { opacity: 0, transition: spring.fast.exit }}
        transition={disabled ? { duration: 0 } : active ? spring.moderate : spring.fast}
      />
    )
  }

  return useRender({
    defaultTagName: Group,
    render,
    ref: [root, ref ?? null],
    props: {
      ...props,
      "data-fluid-hover": "",
      "data-fluid-selected": Boolean(selected) || undefined,
      children: (
        <>
          {children}
          <AnimatePresence initial={false}>
            {selected && highlight(selected, true)}
            {hover && highlight(hover, false)}
          </AnimatePresence>
        </>
      ),
    },
  })
}
