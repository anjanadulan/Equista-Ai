"use client"

import { useCallback, useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { CheckCircleIcon, WarningCircleIcon } from "@phosphor-icons/react"
import { useTranslator } from "@/lib/i18n/client"
import type { MessageKey } from "@/lib/i18n/messages"
import type { MatchingState } from "@/lib/matching/model"
import {
  readMatchingProgress,
  type MatchingProgress,
} from "@/lib/matching/progress-actions"
import styles from "./matching-live.module.css"

type Live = {
  state: MatchingState | null
  suggestions: number
  revision: number
}

const STAGES = [
  "matches.stageReading",
  "matches.stageComparing",
  "matches.stageRanking",
] as const satisfies readonly MessageKey[]

const POLL_FIRST_MS = 2000
const POLL_MAX_MS = 8000
const POLL_LIMIT_MS = 3 * 60 * 1000
const STAGE_MS = 2500
const SETTLED_MS = 5000

function isActive(state: MatchingState | null): boolean {
  return state === "queued" || state === "processing"
}

function toLive(progress: MatchingProgress | null, fallback: Live): Live {
  return progress
    ? {
        state: progress.state,
        suggestions: progress.suggestions,
        revision: progress.revision,
      }
    : { state: null, suggestions: fallback.suggestions, revision: fallback.revision }
}

function sameLive(a: Live, b: Live) {
  return (
    a.state === b.state &&
    a.suggestions === b.suggestions &&
    a.revision === b.revision
  )
}

/**
 * Watches a report's matching job and refreshes the server-rendered matches
 * list in place when the job moves on. Mount it with a `key` tied to the
 * report revision so a new save starts a fresh watch.
 */
export function MatchingLive({
  reportId,
  initialState,
  initialSuggestions,
  revision,
}: {
  reportId: string
  initialState: MatchingState | null
  initialSuggestions: number
  revision: number
}) {
  const { t } = useTranslator()
  const router = useRouter()
  const [, startRefresh] = useTransition()
  // The polling loop runs once per mount; a new revision remounts it via `key`.
  const [session] = useState<Live>({
    state: initialState,
    suggestions: initialSuggestions,
    revision,
  })
  const [live, setLive] = useState<Live>({
    state: initialState,
    suggestions: initialSuggestions,
    revision,
  })
  const [settled, setSettled] = useState(false)
  const [timedOut, setTimedOut] = useState(false)
  const [stage, setStage] = useState(0)
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const showSettled = useCallback(() => {
    setSettled(true)
    clearTimeout(settleTimer.current)
    settleTimer.current = setTimeout(() => setSettled(false), SETTLED_MS)
  }, [])

  useEffect(() => {
    return () => clearTimeout(settleTimer.current)
  }, [])

  useEffect(() => {
    if (!isActive(session.state)) return

    let ignore = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let waitingForVisible = false
    let known: Live = session
    const startedAt = Date.now()
    let delay = POLL_FIRST_MS

    function schedule() {
      if (ignore) return
      timer = setTimeout(() => void tick(), delay)
      delay = Math.min(Math.round(delay * 1.5), POLL_MAX_MS)
    }

    async function tick() {
      if (ignore) return
      if (document.visibilityState === "hidden") {
        waitingForVisible = true
        return
      }

      let progress: MatchingProgress | null | undefined
      try {
        progress = await readMatchingProgress(reportId)
      } catch {
        // Transient failure: keep trying until the time limit.
        progress = undefined
      }
      if (ignore) return

      if (progress !== undefined) {
        const next = toLive(progress, known)
        if (!sameLive(next, known)) {
          known = next
          setLive(next)
          startRefresh(() => router.refresh())
          if (next.state === "complete") showSettled()
        }
        if (!isActive(next.state)) return
      }

      if (Date.now() - startedAt > POLL_LIMIT_MS) {
        setTimedOut(true)
        return
      }
      schedule()
    }

    function onVisibility() {
      if (document.visibilityState !== "visible" || !waitingForVisible) return
      waitingForVisible = false
      clearTimeout(timer)
      void tick()
    }

    document.addEventListener("visibilitychange", onVisibility)
    void tick()

    return () => {
      ignore = true
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [reportId, router, session, showSettled, startRefresh])

  const animating = isActive(live.state) && !timedOut

  useEffect(() => {
    if (!animating) return
    const id = setInterval(
      () => setStage((current) => Math.min(current + 1, STAGES.length - 1)),
      STAGE_MS
    )
    return () => clearInterval(id)
  }, [animating])

  if (live.state === "complete") {
    if (!settled) return null
    return (
      <div className={`${styles.banner} ${styles.done}`} role="status" aria-live="polite">
        <CheckCircleIcon aria-hidden size={22} weight="fill" className={styles.icon} />
        <p className={styles.copy}>
          {live.suggestions
            ? t("matches.matchingComplete", { count: live.suggestions })
            : t("matches.noMatchesYetWillNotify")}
        </p>
      </div>
    )
  }

  if (live.state === "failed") {
    return (
      <div className={`${styles.banner} ${styles.failed}`} role="status" aria-live="polite">
        <WarningCircleIcon aria-hidden size={22} className={styles.icon} />
        <p className={styles.copy}>{t("matches.matchingFailed")}</p>
      </div>
    )
  }

  if (isActive(live.state)) {
    if (timedOut) {
      return (
        <div className={styles.banner} role="status" aria-live="polite">
          <p className={styles.copy}>{t("matches.matchingStillRunning")}</p>
        </div>
      )
    }
    return (
      <div className={styles.banner} role="status" aria-live="polite">
        <span className={styles.spinner} aria-hidden="true" />
        <div className={styles.copy}>
          <p className={styles.title}>{t("matches.findingMatches")}</p>
          <ol className={styles.stages}>
            {STAGES.map((key, index) => (
              <li
                key={key}
                className={styles.stage}
                data-state={
                  index < stage ? "done" : index === stage ? "current" : "upcoming"
                }
              >
                {t(key)}
              </li>
            ))}
          </ol>
        </div>
        <span className={styles.bar} aria-hidden="true" />
      </div>
    )
  }

  return null
}
