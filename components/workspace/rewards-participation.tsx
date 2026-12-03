"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"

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
  const [result, action, pending] = useActionState(changeParticipation, null)
  const leaving = paused || optedIn
  const heading = paused
    ? "Leaderboard privacy"
    : optedIn
      ? "Leaderboard sharing is on"
      : "You're not on the board"
  const button = paused
    ? "Clear my participation"
    : optedIn
      ? "Leave the board"
      : "Join with an alias"
  return (
    <form
      action={action}
      aria-label="Leaderboard participation"
      className="demo-private"
    >
      <h3>{heading}</h3>
      <p id="board-privacy">
        {paused ? (
          "Rankings are not visible. If you joined before, you can clear your participation now so your alias won't return when rewards reopen."
        ) : optedIn ? (
          <>
            Your campus alias is <strong>{alias}</strong>. Leaving removes your
            entry without changing your points.
          </>
        ) : (
          "Join to share a generated alias, badge and monthly points with campus members. Your name is never listed."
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
          "demo-action w-fit " +
          (leaving ? "demo-action-secondary" : "demo-action-primary")
        }
        aria-describedby="board-privacy"
        disabled={pending}
      >
        {pending ? "Saving..." : button}
      </Button>
      <span
        role="status"
        aria-live="polite"
        className={result && !result.ok ? "demo-form-error" : undefined}
      >
        {pending ? "" : result?.message}
      </span>
    </form>
  )
}
