"use client"

import { useTranslator } from "@/lib/i18n/client"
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
  const { t, number } = useTranslator()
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
          setHost(anchor.current?.closest<HTMLElement>(".eq-theme") ?? null)
      }}
    >
      <Dialog.Trigger
        ref={anchor}
        className="eq-action eq-action-secondary"
      >
        <SlidersHorizontalIcon aria-hidden /> {" "}{t("search.searchAndFilters")}
        {activeCount ? " (" + number(activeCount) + ")" : ""}
      </Dialog.Trigger>
      <Dialog.Portal container={host}>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.sheet}>
          <div className={styles.sheetHead}>
            <Dialog.Title className={styles.title}>
              {t("search.searchAndFilters")}
            </Dialog.Title>
            <Dialog.Close className="eq-action eq-action-plain">
              {t("search.close")}
            </Dialog.Close>
          </div>
          <Dialog.Description className="eq-helper">
            {t("search.chooseFiltersThenSearchToApplyThem")}
          </Dialog.Description>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
