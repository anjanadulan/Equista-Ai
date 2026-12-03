"use client"

import { Dialog } from "@base-ui/react/dialog"
import { SlidersHorizontalIcon } from "@phosphor-icons/react"
import { useRef, useState, useSyncExternalStore, type ReactNode } from "react"
import styles from "./workspace-controls.module.css"

const query = "(max-width: 48rem)"
function subscribe(notify: () => void) {
  const media = window.matchMedia(query)
  media.addEventListener("change", notify)
  return () => media.removeEventListener("change", notify)
}

/** A single form at each breakpoint. Its search URL also works before hydration. */
export function SearchFilters({
  children,
  activeCount,
}: {
  children: ReactNode
  activeCount: number
}) {
  const mobile = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false
  )
  const anchor = useRef<HTMLButtonElement>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  if (!mobile) return children
  return (
    <Dialog.Root
      onOpenChange={(open) => {
        if (open)
          setHost(anchor.current?.closest<HTMLElement>(".demo-theme") ?? null)
      }}
    >
      <Dialog.Trigger
        ref={anchor}
        className="demo-action demo-action-secondary"
      >
        <SlidersHorizontalIcon aria-hidden /> Search and filters
        {activeCount ? " (" + activeCount + ")" : ""}
      </Dialog.Trigger>
      <Dialog.Portal container={host}>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.sheet}>
          <div className={styles.sheetHead}>
            <Dialog.Title className={styles.title}>
              Search and filters
            </Dialog.Title>
            <Dialog.Close className="demo-action demo-action-plain">
              Close
            </Dialog.Close>
          </div>
          <Dialog.Description className="demo-helper">
            Choose filters, then search to apply them.
          </Dialog.Description>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
