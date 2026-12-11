"use client"

import { useTranslator } from "@/lib/i18n/client"
import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import styles from "./rewards.module.css"

export type ParticipationResult = { ok: boolean; message: string } | null
export type ParticipationAction = (
  previous: ParticipationResult,
  data: FormData
) => Promise<ParticipationResult>

export function ParticipationForm({
  optedIn,
  alias = null,
  paused = false,
  changeParticipation,
}: {
  optedIn?: boolean
  alias?: string | null
  paused?: boolean
  changeParticipation: ParticipationAction
}) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(changeParticipation, null)
  const leaving = paused || optedIn
  const heading = paused
    ? t("rewards.leaderboardPrivacy")
    : optedIn
      ? t("rewards.leaderboardSharingIsOn")
      : t("rewards.youReNotOnTheBoard")
  const button = paused
    ? t("rewards.clearMyParticipation")
    : optedIn
      ? t("rewards.leaveTheBoard")
      : t("rewards.joinWithAnAlias")
  return (
    <form
      action={action}
      aria-label={t("rewards.leaderboardParticipation")}
      className={`eq-private ${styles.participation}`}
    >
      <h3>{heading}</h3>
      <p id="board-privacy">
        {paused ? (
          t("rewards.rankingsAreNotVisibleIfYouJoined")
        ) : optedIn ? (
          <>
            {t("rewards.aliasMessage", { alias: alias ?? "" })}
          </>
        ) : (
          t("rewards.joinToShareAGeneratedAliasBadge")
        )}
      </p>
      <input
        type="hidden"
        name="participation"
        value={leaving ? "leave" : "join"}
      />
      <Button
        type="submit"
        variant={leaving ? "outline" : "default"}
        size="lg"
        className={
          "eq-action w-fit " +
          (leaving ? "eq-action-secondary" : "eq-action-primary")
        }
        aria-describedby="board-privacy"
        disabled={pending}
      >
        {pending ? t("rewards.saving") : button}
      </Button>
      <span
        role="status"
        aria-live="polite"
        className={result && !result.ok ? "eq-form-error" : undefined}
      >
        {pending ? "" : result?.message}
      </span>
    </form>
  )
}
