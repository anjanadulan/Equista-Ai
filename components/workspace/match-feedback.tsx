"use client"

import { useRouter } from "next/navigation"
import { useActionState, useOptimistic, useState } from "react"
import { useToast } from "@/components/ui/toast"
import { useTranslator } from "@/lib/i18n/client"
import { saveMatchFeedback } from "@/lib/matching/feedback-actions"
import { Action, Status } from "./ui"
import styles from "./reporter-browsing.module.css"
import card from "./match-card.module.css"

export function MatchFeedbackForm({
  reportId,
  candidateId,
  confirmed = false,
  dismissed = false,
}: {
  reportId: string
  candidateId: string
  confirmed?: boolean
  dismissed?: boolean
}) {
  const { t } = useTranslator()
  const toast = useToast()
  const router = useRouter()
  const [verdict, setVerdict] = useOptimistic<"confirmed" | "rejected" | null>(
    confirmed ? "confirmed" : dismissed ? "rejected" : null
  )
  const [, submit, pending] = useActionState(
    async (_: null, form: FormData) => {
      const next = form.get("verdict")
      if (next !== "confirmed" && next !== "rejected") return null
      setVerdict(next)
      let href
      try {
        href = await saveMatchFeedback(reportId, candidateId, form, true)
      } catch {
        href = undefined
      }
      if (href) {
        toast({
          message:
            next === "confirmed"
              ? "toast.matchConfirmed"
              : "toast.matchDismissed",
        })
        router.push(href)
      } else {
        toast({ message: "toast.matchFailed", tone: "error" })
      }
      return null
    },
    null
  )

  const [rejecting, setRejecting] = useState(false)
  const reasons = [
    ["different_item", t("matches.differentItem")],
    ["wrong_colour", t("matches.wrongColour")],
    ["wrong_place", t("matches.wrongPlace")],
    ["other", t("matches.other")],
  ]

  const confirmButton = (
    <Action
      type="submit"
      name="verdict"
      value="confirmed"
      disabled={pending}
      variant="primary"
    >
      {pending && verdict === "confirmed"
        ? t("common.saving")
        : t("matches.thisIsIt")}
    </Action>
  )

  // Dismissed list: only offer to restore the match.
  if (dismissed) {
    return (
      <form className={styles.matchFeedback} action={submit} aria-busy={pending}>
        {confirmButton}
      </form>
    )
  }

  return (
    <form className={card.verdict} action={submit} aria-busy={pending}>
      {verdict === "confirmed" && (
        <Status>{t("matches.markedAsYourItem")}</Status>
      )}
      {rejecting && (
        <fieldset className={card.reasons} disabled={pending}>
          <legend>{t("matches.reasonOptional")}</legend>
          <div className={card.reasonChips}>
            {reasons.map(([value, label]) => (
              <label key={value}>
                <input type="radio" name="reason" value={value} /> {label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className={card.buttons}>
        {rejecting ? (
          <>
            <Action
              type="submit"
              name="verdict"
              value="rejected"
              disabled={pending || verdict === "rejected"}
              variant="secondary"
            >
              {verdict === "rejected"
                ? t("toast.matchDismissed")
                : t("matches.dismissMatch")}
            </Action>
            <Action
              variant="plain"
              disabled={pending}
              onClick={() => setRejecting(false)}
            >
              {t("matches.keepMatch")}
            </Action>
          </>
        ) : (
          <>
            {confirmButton}
            <Action
              variant="secondary"
              disabled={pending}
              onClick={() => setRejecting(true)}
            >
              {t("matches.notMyItem")}
            </Action>
          </>
        )}
      </div>
    </form>
  )
}
