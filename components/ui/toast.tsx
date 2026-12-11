"use client"

import { AnimatePresence, motion } from "motion/react"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { useMotionDisabled } from "@/components/ui/motion-provider"
import { useTranslator } from "@/lib/i18n/client"
import type { MessageKey } from "@/lib/i18n/messages"
import { spring } from "@/lib/springs"
import styles from "./toast.module.css"

type Toast = { message: MessageKey; tone?: "success" | "error" }
const ToastContext = createContext<((toast: Toast) => void) | null>(null)

export function useToast() {
  const showToast = useContext(ToastContext)
  if (!showToast) throw new Error("useToast requires ToastProvider")
  return showToast
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslator()
  const motionDisabled = useMotionDisabled()
  const [toasts, setToasts] = useState<(Toast & { id: number })[]>([])
  const nextId = useRef(0)
  const timers = useRef(new Set<number>())

  useEffect(() => {
    const active = timers.current
    return () => active.forEach((timer) => window.clearTimeout(timer))
  }, [])

  const showToast = useCallback((toast: Toast) => {
    const id = nextId.current++
    setToasts((current) => [...current.slice(-2), { ...toast, id }])
    const timer = window.setTimeout(
      () => {
        timers.current.delete(timer)
        setToasts((current) => current.filter((entry) => entry.id !== id))
      },
      toast.tone === "error" ? 9000 : 5000
    )
    timers.current.add(timer)
  }, [])

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      <div className={styles.stack}>
        {(["success", "error"] as const).map((tone) => (
          <div
            key={tone}
            role={tone === "error" ? "alert" : "status"}
            aria-atomic="false"
            className={styles.group}
          >
            <AnimatePresence initial={false}>
              {toasts
                .filter((toast) => (toast.tone ?? "success") === tone)
                .map(({ id, message }) => (
                  <motion.div
                    key={id}
                    className={styles.toast}
                    initial={motionDisabled ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      motionDisabled
                        ? undefined
                        : { opacity: 0, y: 4, transition: spring.moderate.exit }
                    }
                    transition={
                      motionDisabled ? { duration: 0 } : spring.moderate
                    }
                  >
                    {t(message)}
                  </motion.div>
                ))}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
