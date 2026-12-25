"use client"

import { AnimatePresence, motion } from "motion/react"
import { useRender } from "@base-ui/react/use-render"
import { useFluidHover } from "@/hooks/use-fluid-hover"
import { useMotionDisabled } from "@/components/ui/motion-provider"
import { spring } from "@/lib/springs"

export function FluidHover({
  as: Group = "div",
  render,
  ref,
  selector,
  children,
  ...props
}: useRender.ComponentProps<"div"> & {
  as?: "div" | "nav"
  selector: string
}) {
  const { root, hover } = useFluidHover(selector)
  const disabled = useMotionDisabled()

  return useRender({
    defaultTagName: Group,
    render,
    ref: [root, ref ?? null],
    props: {
      ...props,
      "data-fluid-hover": "",
      children: (
        <>
          {children}
          <AnimatePresence initial={false}>
            {hover && (
              <motion.span
                key="hover"
                aria-hidden
                className="fluid-highlight"
                initial={disabled ? false : { ...hover, opacity: 0 }}
                animate={{ ...hover, opacity: 1 }}
                exit={disabled ? undefined : { opacity: 0, transition: spring.fast.exit }}
                transition={disabled ? { duration: 0 } : spring.fast}
              />
            )}
          </AnimatePresence>
        </>
      ),
    },
  })
}
