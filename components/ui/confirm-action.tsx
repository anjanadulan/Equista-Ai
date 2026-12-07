"use client"

import { useTranslator } from "@/lib/i18n/client"
import { AlertDialog } from "@base-ui/react/alert-dialog"
import { useRef, useState, type ComponentProps, type ReactNode } from "react"
import styles from "./workspace-controls.module.css"

export type Confirmation = {
  title: string
  description: string
  confirmLabel: string
  destructive?: boolean
}

function Prompt({
  prompt,
  trigger,
  onClose,
  onConfirm,
}: {
  prompt: Confirmation | null
  trigger: HTMLElement | null
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useTranslator()
  const cancel = useRef<HTMLButtonElement>(null)
  return (
    <AlertDialog.Root
      open={Boolean(prompt)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <AlertDialog.Portal
        container={trigger?.closest<HTMLElement>(".eq-theme")}
      >
        <AlertDialog.Backdrop className={styles.backdrop} />
        <AlertDialog.Popup
          className={styles.dialog}
          initialFocus={cancel}
          finalFocus={() => (trigger?.isConnected ? trigger : true)}
        >
          <AlertDialog.Title className={styles.title}>
            {prompt?.title}
          </AlertDialog.Title>
          <AlertDialog.Description className={styles.description}>
            {prompt?.description}
          </AlertDialog.Description>
          <div className={styles.actions}>
            <AlertDialog.Close
              ref={cancel}
              className="eq-action eq-action-secondary"
            >
              {t("common.goBack")}
            </AlertDialog.Close>
            <button
              type="button"
              className={
                "eq-action eq-action-" +
                (prompt?.destructive ? "danger" : "primary")
              }
              onClick={onConfirm}
            >
              {prompt?.confirmLabel}
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

/** Intercept every submission, including Enter. Replay the original submitter so its name/value and validation survive. */
export function ConfirmForm({
  confirmation,
  children,
  ...props
}: Omit<ComponentProps<"form">, "onSubmit"> & {
  confirmation:
    Confirmation | ((submitter: HTMLElement | null) => Confirmation | null)
}) {
  const form = useRef<HTMLFormElement>(null)
  const submitter = useRef<HTMLButtonElement | HTMLInputElement | null>(null)
  const [focus, setFocus] = useState<HTMLElement | null>(null)
  const allowOnce = useRef(false)
  const [prompt, setPrompt] = useState<Confirmation | null>(null)
  return (
    <>
      <form
        {...props}
        ref={form}
        onSubmit={(event) => {
          if (allowOnce.current) return
          const button = (event.nativeEvent as SubmitEvent).submitter
          const next =
            typeof confirmation === "function"
              ? confirmation(button)
              : confirmation
          if (!next) return
          event.preventDefault()
          submitter.current =
            button instanceof HTMLButtonElement ||
            button instanceof HTMLInputElement
              ? button
              : null
          setFocus(
            button ??
              (document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null)
          )
          setPrompt(next)
        }}
      >
        {children}
      </form>
      <Prompt
        prompt={prompt}
        trigger={focus}
        onClose={() => setPrompt(null)}
        onConfirm={() => {
          const button = submitter.current
          setPrompt(null)
          if (
            !form.current ||
            (button && (button.disabled || button.form !== form.current))
          )
            return
          allowOnce.current = true
          try {
            form.current.requestSubmit(button ?? undefined)
          } finally {
            allowOnce.current = false
          }
        }}
      />
    </>
  )
}

export function ConfirmAction({
  confirmation,
  onConfirm,
  children,
  ...props
}: Omit<ComponentProps<"button">, "onClick" | "type"> & {
  confirmation: Confirmation
  onConfirm: () => void
  children: ReactNode
}) {
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        {...props}
        type="button"
        aria-haspopup="dialog"
        onClick={(event) => {
          setTrigger(event.currentTarget)
          setOpen(true)
        }}
      >
        {children}
      </button>
      <Prompt
        prompt={open ? confirmation : null}
        trigger={trigger}
        onClose={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false)
          onConfirm()
        }}
      />
    </>
  )
}
