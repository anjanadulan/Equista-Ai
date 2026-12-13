"use client"

import { ConfirmForm } from "@/components/ui/confirm-action"
import { Action } from "@/components/workspace/ui"
import { useTranslator } from "@/lib/i18n/client"
import { isRewardDecision, rewardDecisionsFor, type RewardStatus } from "@/lib/rewards/admin-model"
import { useActionState } from "react"
import { reviewReturnReward } from "./actions"

export function RewardReviewForm({ handover, status }: { handover: string; status: RewardStatus }) {
  const { t } = useTranslator()
  const [result, submit, pending] = useActionState(reviewReturnReward, {})
  const decisions = rewardDecisionsFor(status)
  return <ConfirmForm className="eq-form" action={submit} confirmation={(button) => {
    const value = button instanceof HTMLButtonElement ? button.value : null
    if (!isRewardDecision(value) || !decisions.includes(value)) return null
    return {
      title: t(`rewardAdmin.decision.${value}`),
      description: t(`rewardAdmin.confirm.${value}`),
      confirmLabel: t(`rewardAdmin.decision.${value}`),
      destructive: value === "reverse",
    }
  }}>
    <input type="hidden" name="handover" value={handover} />
    <div className="eq-form-actions">
      {decisions.map((value) => <Action key={value} type="submit" name="decision" value={value}
        variant={value === "reverse" ? "danger" : "secondary"} disabled={pending}>
        {t(`rewardAdmin.decision.${value}`)}
      </Action>)}
      {pending && <span role="status">{t("admin.saving")}</span>}
    </div>
    {result.message && <p role={result.saved ? "status" : "alert"}
      className={result.saved ? "eq-form-success" : "eq-form-error"}>{result.message}</p>}
  </ConfirmForm>
}
