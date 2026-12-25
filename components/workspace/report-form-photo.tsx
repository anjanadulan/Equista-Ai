"use client"

import {
  ArrowsClockwiseIcon,
  CameraIcon,
  CheckCircleIcon,
  CheckIcon,
  CircleNotchIcon,
  EyeSlashIcon,
  IdentificationCardIcon,
  InfoIcon,
  MapPinIcon,
  TrashIcon,
} from "@phosphor-icons/react"
import { useEffect, useRef, useState } from "react"

import { FileDrop } from "@/components/ui/file-drop"
import { checkPhoto, type PhotoCheck } from "@/components/ui/photo-check"
import { coverStatus, overlap, type CoverStatus } from "@/components/ui/photo-check-model"
import { PhotoRedactor } from "@/components/ui/photo-redactor"
import { coverPhoto } from "@/components/ui/photo-redactor-image"
import {
  changeCovers,
  startCovers,
  type CoverBox,
  type CoverHistory,
} from "@/components/ui/photo-redactor-model"
import { useTranslator } from "@/lib/i18n/client"
import type { MessageKey } from "@/lib/i18n/messages"
import { PHOTO_TYPES, type OwnedReport } from "@/lib/reports/model"
import type { ItemKind } from "@/lib/workspace/model"
import { PrivatePhoto } from "./private-photo"
import { Action, Callout, Field, fieldA11y } from "./ui"
import styles from "./report-form.module.css"

/** The browser makes the photo smaller before it is sent, so the file itself may be large. */
const MAX_ORIGINAL_BYTES = 30 * 1024 * 1024

type ChosenPhoto = {
  /** Kept on this device only, so covers can be changed. */
  original: File
  originalUrl: string
  boxes: CoverBox[]
  /** The version with covers. This is the only one that is sent. */
  file: File
  url: string
}

/** Whether the photo may be sent, needs a look first, or was replaced or left behind. */
type Verdict = "send" | "look" | "gone"

function useRevoked(url: string | undefined) {
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url)
  }, [url])
}

export function useReportPhoto({ approved: approvedBefore = false, onReplace }: {
  approved?: boolean
  /** Called when the photo is swapped or removed, not when its covers change. */
  onReplace?: () => void
} = {}) {
  const [photo, setPhoto] = useState<ChosenPhoto>()
  /** Set while the person is placing covers. */
  const [covers, setCovers] = useState<CoverHistory | null>(null)
  const [approved, setApproved] = useState(approvedBefore)
  const [removed, setRemoved] = useState(false)
  const [problem, setProblem] = useState<MessageKey | null>(null)
  const [working, setWorking] = useState(false)
  /** Set while a pressed button waits for the check. */
  const [settling, setSettling] = useState(false)
  /** What the app found in this photo by itself, or "running" while it looks. */
  const [check, setCheck] = useState<PhotoCheck | "running" | null>(null)
  /** Counts how often someone pressed Continue and has to look at new covers first. */
  const [review, setReview] = useState(0)
  const looking = useRef<{ stop: AbortController; done: Promise<Verdict> } | null>(null)
  const turn = useRef(0)
  /** What was set for the photo in the saved report before a new one took its place. */
  const saved = useRef({ approved: approvedBefore, removed: false })
  /** The chosen photo as it is now, for answers that come later. */
  const original = useRef<File>(undefined)
  useRevoked(photo?.originalUrl)
  useRevoked(photo?.url)
  // Nothing may be painted or sent after the page was left.
  useEffect(() => () => {
    turn.current++
    looking.current?.stop.abort()
    looking.current = null
  }, [])

  async function prepare(chosen: File, boxes: CoverBox[], originalUrl?: string) {
    const current = ++turn.current
    setWorking(true)
    setProblem(null)
    try {
      const file = await coverPhoto(chosen, boxes)
      if (turn.current !== current) return null
      const next: ChosenPhoto = {
        original: chosen,
        originalUrl: originalUrl ?? URL.createObjectURL(chosen),
        boxes,
        file,
        url: URL.createObjectURL(file),
      }
      original.current = chosen
      setPhoto(next)
      setCovers(null)
      return next
    } catch {
      if (turn.current === current) setProblem("photoField.unreadable")
      return null
    } finally {
      if (turn.current === current) setWorking(false)
    }
  }

  /** Looks for faces and numbers on this device and covers them. The photo can be used meanwhile. */
  function look({ original: chosen, originalUrl }: ChosenPhoto) {
    const stop = new AbortController()
    const replaced = () => looking.current?.stop !== stop
    setCheck("running")
    const done = checkPhoto(chosen, stop.signal)
      .catch((): PhotoCheck => ({ faces: 0, numbers: 0, covers: [], card: null, complete: false }))
      .then(async (found): Promise<Verdict> => {
        if (replaced()) return "gone"
        const boxes = found.covers.map((area, index) => ({ id: index + 1, ...area }))
        const painted = !boxes.length || (await prepare(chosen, boxes, originalUrl)) !== null
        if (replaced()) return "gone"
        looking.current = null
        setCheck(painted ? found : { ...found, covers: [], complete: false })
        // Whoever pressed Skip already knows that they have to look themselves.
        const skipped = stop.signal.aborted
        return !boxes.length && (found.complete || skipped) ? "send" : "look"
      })
    looking.current = { stop, done }
  }

  function clear() {
    onReplace?.()
    looking.current?.stop.abort()
    looking.current = null
    setCheck(null)
    turn.current++
    original.current = undefined
    // The consent was for this photo. The one in the saved report keeps its own.
    if (photo) {
      setApproved(saved.current.approved)
      setRemoved(saved.current.removed)
    }
    setPhoto(undefined)
    setCovers(null)
    setProblem(null)
    setWorking(false)
  }

  return {
    photo,
    covers,
    approved,
    removed,
    problem,
    working: working || settling,
    settling,
    check,
    review,
    isChosen: (file: File) => original.current === file,
    setApproved,
    setRemoved,
    setCovers,
    clear,
    /** Ends the check early. Covers for what it already found still appear. */
    skipCheck: () => looking.current?.stop.abort(),
    async coverCard() {
      if (!photo || !check || check === "running" || !check.card) return
      const id = Math.max(0, ...photo.boxes.map((box) => box.id)) + 1
      await prepare(photo.original, [...photo.boxes, { id, ...check.card }], photo.originalUrl)
    },
    async choose(file: File | undefined) {
      if (!file) return
      if (!PHOTO_TYPES.some((type) => type === file.type)) {
        setProblem("photoField.unreadable")
        return
      }
      if (file.size > MAX_ORIGINAL_BYTES) {
        setProblem("photoField.tooLarge")
        return
      }
      looking.current?.stop.abort()
      looking.current = null
      setCheck(null)
      const next = await prepare(file, [])
      if (next) {
        if (!photo) saved.current = { approved, removed }
        setApproved(false)
        setRemoved(false)
        onReplace?.()
        look(next)
      }
    },
    /**
     * Waits for the check and paints covers that are still being placed. Returns the file to
     * send, or null when that failed, when the person has to look at the photo first or when
     * they left the page.
     */
    async settle(): Promise<File | undefined | null> {
      if (!photo) return undefined
      if (covers)
        return (await prepare(photo.original, covers.boxes, photo.originalUrl))?.file ?? null
      if (looking.current) {
        setSettling(true)
        const verdict = await looking.current.done
        setSettling(false)
        if (verdict === "look") setReview((count) => count + 1)
        if (verdict !== "send") return null
      }
      return photo.file
    },
  }
}

export type ReportPhoto = ReturnType<typeof useReportPhoto>

export function ReportPhotoField({
  kind,
  state,
  error,
  disabled,
  large,
  report,
  onChange,
}: {
  kind: ItemKind
  state: ReportPhoto
  error?: string
  disabled: boolean
  large?: boolean
  /** The saved report, when it is being edited. */
  report?: OwnedReport
  /** A photo was chosen, removed or allowed, so an earlier error no longer fits. */
  onChange: () => void
}) {
  const { t } = useTranslator()
  const camera = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const { photo, covers, working } = state
  /** What gets the keyboard focus once the photo card is on the page again. */
  const focusNext = useRef<"card" | "covers" | null>(null)
  useEffect(() => {
    if (!photo || covers || !focusNext.current) return
    const card = panel.current
    const target = focusNext.current === "covers"
      ? card?.querySelector<HTMLElement>("[data-cover-photo]")
      : card
    target?.focus({ preventScroll: true })
    focusNext.current = null
  }, [photo, covers])
  const busy = disabled || working
  const message = state.problem ? t(state.problem) : error
  const kept = !photo && report?.hasPhoto && !state.removed
  const replacing = useRef<HTMLInputElement>(null)

  const choose = (file: File | undefined) => {
    onChange()
    focusNext.current = "card"
    void state.choose(file)
  }
  const hiddenPicker = (
    <input
      ref={replacing}
      type="file"
      accept={PHOTO_TYPES.join(",")}
      hidden
      disabled={busy}
      onChange={(event) => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ""
        choose(file)
      }}
    />
  )

  return (
    <div className={styles.photo}>
      {!photo && !kept && (
        <Field id="report-photo" label={t("photoField.label")} error={message} optional={!large}>
          {/* No `name`: the chosen file itself is never part of the form. */}
          <FileDrop
            {...fieldA11y("report-photo", message)}
            key={working ? "working" : "ready"}
            accept={PHOTO_TYPES.join(",")}
            disabled={busy}
            large={large}
            onFileChange={choose}
          />
        </Field>
      )}
      {!photo && !kept && (
        <div className={styles.photoTools}>
          <input
            ref={camera}
            type="file"
            accept={PHOTO_TYPES.join(",")}
            capture="environment"
            hidden
            disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ""
              choose(file)
            }}
          />
          <Action variant="secondary" className={styles.camera} disabled={busy} onClick={() => camera.current?.click()}>
            <CameraIcon size={19} aria-hidden /> {t("photoField.take")}
          </Action>
          {report?.hasPhoto && state.removed && (
            <>
              <p>{t("photoField.willRemove")}</p>
              <Action variant="plain" disabled={busy} onClick={() => state.setRemoved(false)}>
                {t("photoField.keep")}
              </Action>
            </>
          )}
        </div>
      )}
      {working && state.check !== "running" && (
        <p className={styles.working} role="status">
          <CircleNotchIcon className="eq-spinner" size={20} aria-hidden /> {t("photoField.preparing")}
        </p>
      )}

      {kept && report && (
        <div className={styles.chosen}>
          <div className={styles.photoFrame}><PrivatePhoto report={report} /></div>
          <div className={styles.photoSide}>
            <strong>{t("photoField.saved")}</strong>
            <div className={styles.photoTools}>
              {hiddenPicker}
              <Action variant="secondary" disabled={busy} onClick={() => replacing.current?.click()}>
                <ArrowsClockwiseIcon size={18} aria-hidden /> {t("photoField.another")}
              </Action>
              <Action variant="plain" disabled={busy} onClick={() => state.setRemoved(true)}>
                <TrashIcon size={18} aria-hidden /> {t("photoField.remove")}
              </Action>
            </div>
            {message && <p className="eq-form-error" role="alert">{message}</p>}
          </div>
        </div>
      )}

      {photo && covers && (
        <PhotoCovering
          state={state}
          disabled={busy}
          onDone={() => {
            focusNext.current = "covers"
          }}
        />
      )}

      {photo && !covers && (
        <div ref={panel} tabIndex={-1} className={styles.photoPanel}>
          <div className={styles.chosen}>
            <div className={styles.photoFrame}>
              {/* A local object URL of the exact file that is sent. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt={t("photoField.preview")} />
            </div>
            <div className={styles.photoSide}>
              <strong>{t("photoField.preview")}</strong>
              <ul className={styles.checks}>
                <li><MapPinIcon size={18} aria-hidden /> {t("photoField.locationRemoved")}</li>
              </ul>
              <div className={styles.photoTools}>
                {hiddenPicker}
                <Action variant="secondary" disabled={busy} onClick={() => replacing.current?.click()}>
                  <ArrowsClockwiseIcon size={18} aria-hidden /> {t("photoField.another")}
                </Action>
                <Action variant="plain" disabled={busy} onClick={state.clear}>
                  <TrashIcon size={18} aria-hidden /> {t("photoField.remove")}
                </Action>
              </div>
              {message && <p className="eq-form-error" role="alert">{message}</p>}
            </div>
          </div>
          <CoverPrompt state={state} disabled={busy} />
        </div>
      )}

      {(photo || kept) && !covers && (
        <label className={styles.consent}>
          <input
            type="checkbox"
            checked={state.approved}
            disabled={busy}
            aria-invalid={photo && !state.approved && error ? true : undefined}
            aria-describedby="report-photo-consent"
            onChange={(event) => {
              onChange()
              state.setApproved(event.currentTarget.checked)
            }}
          />
          <span>
            <strong>{t(kind === "Lost" ? "photoField.consentTitleLost" : "photoField.consentTitle")}</strong>
            <small id="report-photo-consent">{t("photoField.consentText")}</small>
          </span>
        </label>
      )}
      {large && photo && !covers && !state.approved && (
        <p className={styles.consentNote}>
          <InfoIcon size={18} aria-hidden /> {t("photoField.withoutConsent")}
        </p>
      )}
    </div>
  )
}

/** The tool for placing covers. Show it while `state.covers` is set. */
export function PhotoCovering({ state, disabled, onDone }: {
  state: ReportPhoto
  disabled: boolean
  onDone?: () => void
}) {
  const { t } = useTranslator()
  const { photo, covers } = state
  if (!photo || !covers) return null
  return (
    <div className={styles.covering}>
      <PhotoRedactor
        src={photo.originalUrl}
        alt={t("photoField.label")}
        covers={covers}
        disabled={disabled}
        onChange={(change) =>
          state.setCovers((current) => current && changeCovers(current, change))
        }
      />
      <Action
        className={styles.doneCovering}
        disabled={disabled}
        onClick={() => {
          onDone?.()
          void state.settle()
        }}
      >
        <CheckIcon size={18} weight="bold" aria-hidden /> {t("photoField.doneCovering")}
      </Action>
    </div>
  )
}

const statusTexts = {
  automatic: "photoCheck.coveredText",
  own: "photoField.coversPainted",
  uncovered: "photoCheck.uncoveredText",
  clear: "photoCheck.clearText",
  unchecked: "photoField.coverText",
} as const satisfies Record<CoverStatus, MessageKey>

/** Says what the app looked for and covered, and leaves the last word to the person. */
export function CoverPrompt({ state, disabled }: { state: ReportPhoto; disabled: boolean }) {
  const { t } = useTranslator()
  const { check, review } = state
  const boxes = state.photo?.boxes ?? []
  const root = useRef<HTMLDivElement>(null)
  const reviewed = useRef(review)
  useEffect(() => {
    if (reviewed.current === review) return
    reviewed.current = review
    root.current?.querySelector<HTMLElement>("[data-cover-photo]")?.focus()
  }, [review])
  if (check === "running")
    return (
      <div className={styles.coverPrompt}>
        <Callout
          live
          icon={<CircleNotchIcon className="eq-spinner" size={22} />}
          title={t("photoCheck.looking")}
          action={<Action variant="plain" onClick={state.skipCheck}>{t("photoCheck.skip")}</Action>}
        >
          {t("photoCheck.lookingText")}
        </Callout>
      </div>
    )

  const covered = boxes.length > 0
  const status = coverStatus(check, boxes)
  const automatic = status === "automatic"
  const card = check?.card
  return (
    <div ref={root} className={styles.coverPrompt}>
      <Callout
        key={covered ? "covered" : "open"}
        live
        tone={covered ? "success" : "info"}
        icon={covered ? <CheckCircleIcon size={24} weight="fill" /> : <EyeSlashIcon size={24} weight="fill" />}
        title={
          covered
            ? t(automatic ? "photoCheck.covered" : "cover.count", { count: boxes.length })
            : t(status === "clear" ? "photoCheck.clear" : "photoField.coverTitle")
        }
        action={
          <Action variant="secondary" data-cover-photo disabled={disabled} onClick={() => state.setCovers(startCovers(boxes))}>
            {t(automatic ? "photoCheck.review" : covered ? "photoField.changeCovers" : "photoField.cover")}
          </Action>
        }
      >
        {t(statusTexts[status])}
        {status !== "unchecked" && check && !check.complete && " " + t("photoCheck.unfinished")}
      </Callout>
      {card && !boxes.some((box) => box.w * box.h >= card.w * card.h * 0.9 && overlap(box, card) > 0.9) && (
        <Callout
          tone="warning"
          icon={<IdentificationCardIcon size={24} weight="fill" />}
          title={t("photoCheck.card")}
          action={
            <Action variant="secondary" disabled={disabled} onClick={() => void state.coverCard()}>
              {t("photoCheck.coverCard")}
            </Action>
          }
        >
          {t("photoCheck.cardText")}
        </Callout>
      )}
    </div>
  )
}
