"use client"

import { AnimatePresence, motion, useIsPresent } from "motion/react"
import { type ReactElement, type ReactNode, type Ref } from "react"
import { spring } from "@/lib/springs"
import { FluidHover } from "./fluid-hover"
import { useMotionDisabled } from "./motion-provider"

function MotionListItem({ children, disabled, role, ref }: {
  children: ReactNode
  disabled: boolean
  role?: "listitem"
  ref?: Ref<HTMLDivElement>
}) {
  const present = useIsPresent()
  return (
    <motion.div
      ref={ref}
      role={role}
      className="motion-list-item"
      inert={!present}
      layout={disabled ? false : "position"}
      initial={disabled ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={disabled ? undefined : { opacity: 0, y: -4, transition: spring.moderate.exit }}
      transition={disabled ? { duration: 0 } : spring.moderate}
    >
      {children}
    </motion.div>
  )
}

export function MotionList({
  role,
  children,
  className = "eq-list",
  empty,
}: {
  role?: "list"
  children: ReactElement[]
  className?: string
  empty?: ReactNode
}) {
  const disabled = useMotionDisabled()
  return (
    <FluidHover role={role} className={className} selector=".motion-list-item">
      <AnimatePresence initial={false} mode={disabled ? "sync" : "popLayout"}>
        {children.map((item, index) => (
          // Rows streamed from the server can arrive without a readable key.
          <MotionListItem key={item.key ?? index} role={role && "listitem"} disabled={disabled}>
            {item}
          </MotionListItem>
        ))}
      </AnimatePresence>
      {children.length === 0 && empty}
    </FluidHover>
  )
}
