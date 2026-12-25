"use client"

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react"
import {
  CaretDownIcon,
  HandshakeIcon,
  LockKeyIcon,
  TimerIcon,
} from "@phosphor-icons/react"
import { recordHandover, regenerateHandoverCode } from "@/app/workspace/(workspace)/claim-actions"
import { ConfirmForm } from "@/components/ui/confirm-action"
import { Input, Textarea } from "@/components/ui/text-controls"
import { CLAIM_TEXT_LIMIT } from "@/lib/claims/model"
import { useTranslator } from "@/lib/i18n/client"
import { cn } from "@/lib/utils"
import type { HandoverCodeState } from "./claims-data"
import { QuickPhrases } from "./claim-forms"
import { Action, Callout, Field, fieldA11y, FormFeedback } from "./ui"
import styles from "./desk-handover.module.css"

const blocked = {
  locked: { title: "handing.lockedTitle", detail: "handing.lockedDetail", icon: LockKeyIcon },
  expired: { title: "handing.expiredTitle", detail: "handing.expiredDetail", icon: TimerIcon },
} as const

/** Type in the PIN, or make a new one, or say why the item was not handed over. */
export function HandoverForm({
  id,
  name,
  attempt,
  initialAt,
  initialPin = "",
  codeState,
  answers,
}: {
  id: string
  name: string
  attempt: string
  initialAt: string
  initialPin?: string
  codeState: HandoverCodeState
  /** Only for a claim that rules approved: what to compare with the item before the PIN. */
  answers?: ReactNode
}) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(recordHandover, {})
  const [renewal, renew, renewing] = useActionState(regenerateHandoverCode, {})
  const [mode, setMode] = useState<"Completed" | "Incomplete">("Completed")
  const [state, setState] = useState(codeState)
  const [seen, setSeen] = useState({ result, renewal })
  const [at, setAt] = useState(initialAt)
  const [note, setNote] = useState("")
  const [pin, setPin] = useState(initialPin)
  const [renewed, setRenewed] = useState(false)
  const [compared, setCompared] = useState(false)
  const errors = result.error?.fields
  const pinInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (result.error?.fields?.pin) pinInput.current?.focus()
  }, [result])

  if (seen.result !== result || seen.renewal !== renewal) {
    setSeen({ result, renewal })
    if (seen.renewal !== renewal && renewal.saved) {
      setState("ready")
      setRenewed(true)
      setPin("")
    } else if (seen.result !== result && result.pin) {
      setRenewed(false)
      setState(result.pin === "wrong" ? "ready" : result.pin)
    }
  }

  const newPin = (
    <ConfirmForm
      className={styles.renew}
      action={renew}
      confirmation={{
        title: t("handing.newPinTitle"),
        description: t("handing.newPinConfirm"),
        confirmLabel: t("handing.newPin"),
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Action type="submit" variant={state === "ready" ? "secondary" : "primary"} disabled={renewing}>
        {t("handing.newPin")}
      </Action>
      <FormFeedback error={renewal.error ?? null} />
    </ConfirmForm>
  )
  const timeField = (
    <Field id="handover-at" label={t("claims.dateAndTimeSriLanka")} error={errors?.at}>
      <Input
        {...fieldA11y("handover-at", errors?.at)}
        type="datetime-local"
        name="at"
        value={at}
        onChange={(event) => setAt(event.target.value)}
        required
      />
    </Field>
  )
  const hidden = (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="attempt" value={attempt} />
      <input type="hidden" name="outcome" value={mode} />
    </>
  )

  if (mode === "Incomplete") {
    const phrases = [t("handing.phraseNoShow"), t("handing.phraseNoId"), t("handing.phraseNotTheirs")]
    return (
      <section className={styles.panel} aria-labelledby="handover-title">
        <header>
          <h2 id="handover-title">{t("handing.notTodayTitle")}</h2>
          <p>{t("handing.notTodayDetail")}</p>
        </header>
        <form action={action} className={styles.form} noValidate>
          {hidden}
          <QuickPhrases
            label={t("reviewing.quickRevoke")}
            phrases={phrases}
            known={phrases}
            value={note}
            onPick={setNote}
          />
          <Field
            id="handover-note"
            label={t("claims.reason")}
            hint={t("handing.noteHint", { name })}
            error={errors?.note}
          >
            <Textarea
              {...fieldA11y("handover-note", errors?.note, true)}
              name="note"
              rows={3}
              maxLength={CLAIM_TEXT_LIMIT}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              required
            />
          </Field>
          {timeField}
          <FormFeedback error={result.error ?? null} />
          <div className={styles.actions}>
            <Action type="submit" disabled={pending}>
              {pending ? t("claims.recording") : t("handing.saveNotToday")}
            </Action>
            <Action variant="secondary" onClick={() => setMode("Completed")}>{t("handing.backToPin")}</Action>
          </div>
        </form>
      </section>
    )
  }

  const stop = state === "ready" ? null : blocked[state]
  const wrong = result.pin === "wrong" && !renewed
  return (
    <section className={styles.panel} aria-labelledby="handover-title">
      {stop ? (
        <div className={styles.stopped} role="alert">
          <stop.icon size={36} weight="duotone" aria-hidden />
          <h2 id="handover-title">{t(stop.title)}</h2>
          <p>{t(stop.detail)}</p>
          {newPin}
        </div>
      ) : (
        <>
          <header>
            <h2 id="handover-title">{t("handing.stepPin")}</h2>
            <p>{initialPin ? t("handing.pinScanned") : t("handing.detail", { name })}</p>
          </header>
          {renewed && (
            <Callout tone="success" live title={t("handing.newPinDone")}>
              {t("handing.newPinDoneDetail", { name })}
            </Callout>
          )}
          <ConfirmForm
            action={action}
            className={styles.form}
            noValidate
            confirmation={() => /^\d{6}$/.test(pin) && at && (!answers || compared) ? {
              title: t("claims.completeThisHandover"),
              description: t("claims.thisRecordsThatTheItemWasReturned"),
              confirmLabel: t("claims.completeHandover"),
            } : null}
          >
            {hidden}
            {answers && (
              <>
                {answers}
                <label className={styles.compared}>
                  <input type="checkbox" name="compared" value="yes" defaultChecked={compared}
                    aria-invalid={errors?.compared ? true : undefined}
                    aria-describedby={errors?.compared && "handover-compared-error"}
                    onChange={(event) => setCompared(event.target.checked)} />
                  {t("handing.compared")}
                </label>
                {errors?.compared && !compared && (
                  <div id="handover-compared-error"><Callout tone="warning" live title={errors.compared} /></div>
                )}
              </>
            )}
            <div className={styles.pin}>
              <label htmlFor="handover-pin">{t("handing.pinLabel")}</label>
              <Input
                ref={pinInput}
                id="handover-pin"
                name="pin"
                type="text"
                autoComplete="off"
                inputMode="numeric"
                maxLength={6}
                required
                aria-invalid={wrong || errors?.pin ? true : undefined}
                aria-describedby={cn("handover-pin-hint", errors?.pin && "handover-pin-error")}
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
              />
              {errors?.pin && !renewed && (
                <div id="handover-pin-error">
                  <Callout tone="warning" live title={wrong ? t("handing.wrongTitle") : errors.pin}>
                    {wrong ? t("handing.wrongDetail") : undefined}
                  </Callout>
                </div>
              )}
              <p id="handover-pin-hint">{t("handing.pinHint")}</p>
            </div>
            <details className={styles.more} open={Boolean(errors?.at || errors?.note) || undefined}>
              <summary>{t("handing.moreOptions")}<CaretDownIcon size={16} aria-hidden /></summary>
              <div>
                {timeField}
                <Field
                  id="handover-note"
                  label={t("handing.note")}
                  hint={t("handing.noteHint", { name })}
                  error={errors?.note}
                  optional
                >
                  <Textarea
                    {...fieldA11y("handover-note", errors?.note, true)}
                    name="note"
                    rows={2}
                    maxLength={CLAIM_TEXT_LIMIT}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </Field>
              </div>
            </details>
            {result.error && !result.pin && !errors?.pin && !errors?.compared && <FormFeedback error={result.error} />}
            <Action type="submit" className={styles.confirm} disabled={pending}>
              <HandshakeIcon size={22} weight="fill" aria-hidden />
              {pending ? t("claims.recording") : t("handing.confirm")}
            </Action>
          </ConfirmForm>
        </>
      )}
      <footer className={styles.other}>
        {!stop && (
          <details className={styles.more}>
            <summary>{t("handing.problem")}<CaretDownIcon size={16} aria-hidden /></summary>
            <div>
              <p>{t("handing.expiredDetail")}</p>
              {newPin}
            </div>
          </details>
        )}
        <button type="button" onClick={() => setMode("Incomplete")}>{t("handing.notToday")}</button>
      </footer>
    </section>
  )
}
