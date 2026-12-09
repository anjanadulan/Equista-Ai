"use client"

import { useTranslator } from "@/lib/i18n/client"
import { AlertDialog } from "@base-ui/react/alert-dialog"
import { useRef, useState, type ComponentProps, type ReactNode } from "react"
import { Elevated } from "./elevated"
import styles from "./workspace-controls.module.css"

export type Confirmation = {
  title: string
  description: string
  confirmLabel: string
  destructive?: boolean
}

function Prompt({
  open,
  prompt,
  trigger,
  onClose,
  onConfirm,
}: {
  open: boolean
  prompt: Confirmation | null
  trigger: HTMLElement | null
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useTranslator()
  const cancel = useRef<HTMLButtonElement>(null)
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <AlertDialog.Portal
        container={trigger?.closest<HTMLElement>(".eq-theme")}
      >
        <AlertDialog.Backdrop className={styles.backdrop} />
        <Elevated
          offset={4}
          render={
            <AlertDialog.Popup
              className={styles.dialog}
              initialFocus={cancel}
              finalFocus={() => (trigger?.isConnected ? trigger : true)}
            />
          }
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
        </Elevated>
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
  const [open, setOpen] = useState(false)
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
          setOpen(true)
        }}
      >
        {children}
      </form>
      <Prompt
        open={open}
        prompt={prompt}
        trigger={focus}
        onClose={() => setOpen(false)}
        onConfirm={() => {
          const button = submitter.current
          setOpen(false)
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
        open={open}
        prompt={confirmation}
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
