"use client"

import { useRouter } from "next/navigation"
import { useActionState, useOptimistic } from "react"
import { useToast } from "@/components/ui/toast"
import { useTranslator } from "@/lib/i18n/client"
import { saveMatchFeedback } from "@/lib/matching/feedback-actions"
import { Action, Status } from "./ui"
import styles from "./reporter-browsing.module.css"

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

  const reasons = [
    ["different_item", t("matches.differentItem")],
    ["wrong_colour", t("matches.wrongColour")],
    ["wrong_place", t("matches.wrongPlace")],
    ["other", t("matches.other")],
  ]

  return (
    <form className={styles.matchFeedback} action={submit} aria-busy={pending}>
      {verdict === "confirmed" && (
        <Status>{t("matches.markedAsYourItem")}</Status>
      )}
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
      {!dismissed && (
        <>
          <fieldset className="eq-reason-options" disabled={pending}>
            <legend>{t("matches.reasonOptional")}</legend>
            {reasons.map(([value, label]) => (
              <label key={value}>
                <input type="radio" name="reason" value={value} /> {label}
              </label>
            ))}
          </fieldset>
          <Action
            type="submit"
            name="verdict"
            value="rejected"
            disabled={pending || verdict === "rejected"}
            variant="plain"
          >
            {verdict === "rejected"
              ? t("toast.matchDismissed")
              : t("matches.notMyItem")}
          </Action>
        </>
      )}
    </form>
  )
}
