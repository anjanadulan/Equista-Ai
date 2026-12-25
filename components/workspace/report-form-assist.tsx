"use client"

import { CircleNotchIcon, SparkleIcon } from "@phosphor-icons/react"
import { startTransition, useActionState, useState } from "react"

import { startCovers } from "@/components/ui/photo-redactor-model"
import { suggestFromPhoto } from "@/lib/photo-assist/actions"
import {
  PHOTO_ASSIST_CONSENT,
  type PhotoAssistResult,
  type PhotoSuggestion,
} from "@/lib/photo-assist/model"
import { useTranslator } from "@/lib/i18n/client"
import type { ReportPhoto } from "./report-form-photo"
import { Action, Callout } from "./ui"
import styles from "./report-form.module.css"

/** What OpenAI said, and the exact photo it was about, also as it was before the covers. */
export type AssistAnswer = { file: File; original: File; suggestion: PhotoSuggestion }

/**
 * Optional help for finders. Render it only when the server has an OpenAI key. The photo goes
 * out after a separate consent, with the covers painted on, and the answer only fills the form.
 * Give it a `key` for each photo, because the consent is for one photo.
 */
export function PhotoAssistPanel({ state, answer, categoryName, disabled, onAnswer }: {
  state: ReportPhoto
  answer: AssistAnswer | null
  /** Name of the suggested category, when it still exists. */
  categoryName?: string
  disabled: boolean
  onAnswer: (answer: AssistAnswer) => void
}) {
  const { t } = useTranslator()
  const [agreed, setAgreed] = useState(false)
  const file = state.photo?.file
  const [failure, ask, pending] = useActionState(
    async (_: { file: File; message: string } | null, { file: photo, original }: Pick<AssistAnswer, "file" | "original">) => {
      const data = new FormData()
      data.set("photo", photo)
      data.set("photoAssistConsent", PHOTO_ASSIST_CONSENT)
      let result: PhotoAssistResult
      try {
        result = await suggestFromPhoto(data)
      } catch {
        return { file: photo, message: t("photoAssist.failed") }
      }
      if (result.status === "ok") {
        onAnswer({ file: photo, original, suggestion: result.suggestion })
        return null
      }
      return {
        file: photo,
        message: result.status === "error" ? result.message : t("photoAssist.failed"),
      }
    },
    null
  )
  // The photo is sent only after the covers are on it and were shown.
  if (!state.photo || !file || state.covers || state.check === "running") return null
  const suggestion = answer?.file === file ? answer.suggestion : null
  const { original } = state.photo
  const { title, details, sensitive } = suggestion ?? { title: null, details: [], sensitive: [] }

  return (
    <section className={styles.assist} aria-labelledby="photo-assist-title">
      <header>
        <h3 id="photo-assist-title">
          <SparkleIcon size={20} weight="fill" aria-hidden /> {t("photoAssist.title")}
        </h3>
        <p>{t("photoAssist.text")}</p>
      </header>
      {suggestion ? (
        <>
          {sensitive.length > 0 && (
            <Callout
              tone="warning"
              live
              title={t("photoAssist.warning")}
              action={
                <Action onClick={() => state.setCovers(startCovers(state.photo?.boxes ?? []))} disabled={disabled}>
                  {t("photoAssist.coverNow")}
                </Action>
              }
            >
              {t("photoAssist.warningDetail", {
                things: sensitive.map((item) => t(`photoAssist.${item}`)).join(", "),
              })}
            </Callout>
          )}
          {title || categoryName || details.length ? (
            <Callout tone="success" live title={t("photoAssist.ready")}>
              <p className={styles.assistFound}>
                {[title, categoryName, details.length > 0 && t("photoAssist.questions", { count: details.length })]
                  .filter(Boolean)
                  .map((text) => <span key={String(text)}>{text}</span>)}
              </p>
              {t("photoAssist.readyDetail")}
            </Callout>
          ) : (
            <Callout live title={t("photoAssist.nothing")} />
          )}
        </>
      ) : (
        <>
          <label className={styles.assistConsent}>
            <input
              type="checkbox"
              checked={agreed}
              disabled={disabled || pending}
              onChange={(event) => setAgreed(event.currentTarget.checked)}
            />
            <span>{t("photoAssist.consent")}</span>
          </label>
          <Action
            variant="secondary"
            disabled={disabled || pending || !agreed}
            onClick={() => startTransition(() => ask({ file, original }))}
          >
            {pending ? (
              <><CircleNotchIcon className="eq-spinner" size={18} aria-hidden /> {t("photoAssist.working")}</>
            ) : (
              <><SparkleIcon size={18} aria-hidden /> {t("photoAssist.button")}</>
            )}
          </Action>
          {failure?.file === file && !pending && (
            <p className="eq-form-error" role="alert">{failure.message}</p>
          )}
        </>
      )}
    </section>
  )
}
