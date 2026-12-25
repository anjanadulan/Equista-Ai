"use client"

import { useRouter } from "next/navigation"
import { useActionState, useOptimistic, useState } from "react"
import { ArrowRightIcon, CheckCircleIcon } from "@phosphor-icons/react"
import { useToast } from "@/components/ui/toast"
import { useTranslator } from "@/lib/i18n/client"
import { saveMatchFeedback } from "@/lib/matching/feedback-actions"
import { cn } from "@/lib/utils"
import { Action, ActionLink } from "./ui"
import styles from "./match-card.module.css"

type Verdict = "confirmed" | "rejected"

function useVerdict(reportId: string, candidateId: string, saved: Verdict | null) {
  const toast = useToast()
  const router = useRouter()
  const [verdict, setVerdict] = useOptimistic<Verdict | null>(saved)
  const [, submit, pending] = useActionState(async (_: null, form: FormData) => {
    const next = form.get("verdict")
    if (next !== "confirmed" && next !== "rejected") return null
    setVerdict(next)
    const href = await saveMatchFeedback(reportId, candidateId, form, true).catch(() => undefined)
    if (href) {
      // The claim form that opens next is the answer to this press.
      if (!href.startsWith("/workspace/claims/new"))
        toast({ message: next === "confirmed" ? "toast.matchConfirmed" : "toast.matchDismissed" })
      router.push(href)
    } else {
      toast({ message: "toast.matchFailed", tone: "error" })
    }
    return null
  }, null)
  return { verdict, submit, pending }
}

/**
 * What the person thinks of a suggestion. `lost` is true when it is their lost item, so
 * agreeing leads to a claim; the finder can only say that both reports look the same.
 */
export function MatchVerdict({
  reportId,
  candidateId,
  lost,
  confirmed,
  claimHref,
  compareHref,
  note,
  first = false,
}: {
  reportId: string
  candidateId: string
  lost: boolean
  confirmed: boolean
  /** Set when a claim can be started. */
  claimHref?: string
  /** In a list, the main action opens the comparison instead. */
  compareHref?: string
  /** What happens after the main action. */
  note?: string
  first?: boolean
}) {
  const { t } = useTranslator()
  const { verdict, submit, pending } = useVerdict(reportId, candidateId, confirmed ? "confirmed" : null)
  const [rejecting, setRejecting] = useState(false)
  const agreed = verdict === "confirmed"
  const reasons = [
    ["different_item", t("matches.differentItem")],
    ["wrong_colour", t("matches.wrongColour")],
    ["wrong_place", t("matches.wrongPlace")],
    ["other", t("matches.other")],
  ]

  if (rejecting) {
    return (
      <form className={styles.verdict} action={submit} aria-busy={pending}>
        <fieldset className={styles.reasons} disabled={pending}>
          <legend>{t("matches.whyNot")}</legend>
          <div>
            {reasons.map(([value, label]) => (
              <label key={value}>
                <input type="radio" name="reason" value={value} /> {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className={styles.buttons}>
          <Action type="submit" name="verdict" value="rejected" disabled={pending} autoFocus>
            {pending ? t("common.saving") : t("matches.removeSuggestion")}
          </Action>
          <Action variant="secondary" disabled={pending} onClick={() => setRejecting(false)}>
            {t("matches.keepMatch")}
          </Action>
        </div>
      </form>
    )
  }

  const main = compareHref ? (
    <ActionLink href={compareHref} variant={first ? "primary" : "secondary"}>
      {t("matches.compare")} <ArrowRightIcon size={17} weight="bold" aria-hidden />
    </ActionLink>
  ) : agreed && lost ? (
    claimHref && <ActionLink href={claimHref} className={styles.big}>{t("matches.claimAction")}</ActionLink>
  ) : agreed || (lost && !claimHref) ? null : (
    <Action type="submit" name="verdict" value="confirmed" disabled={pending} className={styles.big}>
      {pending ? t("common.saving") : t(lost ? "matches.claimAction" : "matches.sameAction")}
    </Action>
  )

  return (
    <form className={styles.verdict} action={submit} aria-busy={pending}>
      {agreed && (
        <p className={styles.agreed}>
          <CheckCircleIcon size={20} weight="fill" aria-hidden />
          {t(lost ? "matches.markedMine" : "matches.markedSame")}
        </p>
      )}
      <div className={cn(styles.buttons, !compareHref && styles.stacked)}>
        {main}
        <Action variant={compareHref ? "plain" : "secondary"} disabled={pending} onClick={() => setRejecting(true)}>
          {t(lost ? "matches.notMine" : "matches.notSame")}
        </Action>
      </div>
      {note && <p className={styles.note}>{note}</p>}
    </form>
  )
}

/** Brings back a suggestion that was removed by mistake. */
export function RestoreMatch({ reportId, candidateId, lost }: {
  reportId: string
  candidateId: string
  lost: boolean
}) {
  const { t } = useTranslator()
  const { submit, pending } = useVerdict(reportId, candidateId, "rejected")
  return (
    <form action={submit} aria-busy={pending}>
      <Action type="submit" name="verdict" value="confirmed" variant="secondary" disabled={pending}>
        {pending ? t("common.saving") : t(lost ? "matches.restoreMine" : "matches.restoreSame")}
      </Action>
    </form>
  )
}
