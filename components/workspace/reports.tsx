"use client"

import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  LockSimpleIcon,
} from "@phosphor-icons/react"
import Image from "next/image"
import { useRouter, useSearchParams } from "next/navigation"
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react"

import { saveReport } from "@/app/workspace/(workspace)/(reporter)/reports/actions"
import { useTranslator } from "@/lib/i18n/client"
import { validationFeedback } from "@/lib/i18n/feedback"
import { JINA_EMBEDDING_VERSION } from "@/lib/matching/model"
import type { OwnedReport, ReportError, ReportResult } from "@/lib/reports/model"
import {
  PHOTO_FIRST_CATEGORY,
  PHOTO_FIRST_SUMMARY,
  PHOTO_FIRST_TITLE,
  PHOTO_FIRST_ZONE,
} from "@/lib/reports/photo-first"
import { parseCampusTime, parseReportInput, toCampusInput } from "@/lib/reports/validation"
import type { ItemKind, TaxonomyItem } from "@/lib/workspace/model"
import type { CampusZone } from "./campus-map-data"
import { PhotoAssistPanel, type AssistAnswer } from "./report-form-assist"
import { ReportFormAside } from "./report-form-aside"
import {
  ItemFields,
  PlaceFields,
  PrivateTextField,
  PublicTextField,
  TimeFields,
} from "./report-form-fields"
import { ReportFormFrame } from "./report-form-frame"
import { rememberSuggestions } from "./report-form-suggestions"
import {
  applySuggestion,
  errorsOn,
  formSteps,
  isBlankItem,
  openStep,
  readKind,
  stepHref,
  stepWithError,
  withdrawSuggestion,
  type FormStep,
  type ReportFields,
  type SuggestedFields,
} from "./report-form-model"
import { ReportPhotoField, useReportPhoto, type ReportPhoto } from "./report-form-photo"
import {
  Action,
  ActionLink,
  Callout,
  ChoiceCard,
  ChoiceGroup,
  FormFeedback,
  PageHeading,
} from "./ui"
import styles from "./report-form.module.css"

type Taxonomy = { categories: TaxonomyItem[]; zones: CampusZone[] }

/** Saves a form, keeps it on screen when that fails, and ignores a second press. */
function useSaveReport(onSaved: (result: Extract<ReportResult, { ok: true }>) => void) {
  const { t } = useTranslator()
  const submitting = useRef(false)
  const [error, setProblem] = useState<ReportError | null>(null)
  const [changed, setChanged] = useState<string[]>([])
  const fields = Object.fromEntries(
    Object.entries(error?.fields ?? {}).filter(([name]) => !changed.includes(name))
  ) as NonNullable<ReportError["fields"]>
  function setError(next: ReportError | null) {
    setProblem(next)
    setChanged([])
  }
  const [saved, save, pending] = useActionState(async (_: boolean, data: FormData) => {
    let failure: ReportError
    try {
      const result = await saveReport(data)
      if (result.ok) {
        onSaved(result)
        return true
      }
      failure = result.error
    } catch {
      failure = { message: t("reportForm.failed") }
    }
    submitting.current = false
    setError(failure)
    return false
  }, false)
  return {
    error,
    /** The errors of fields that were not changed since. */
    errors: fields,
    /** The message below the form, until every field with an error was changed. */
    shown: error?.fields && Object.keys(error.fields).length && !Object.keys(fields).length ? null : error,
    /** Someone is correcting these fields, so their errors no longer fit. */
    clearErrors: (names: string[]) => setChanged((current) => [...current, ...names]),
    setError,
    busy: pending || saved,
    submit(data: FormData) {
      if (submitting.current) return
      submitting.current = true
      setError(null)
      startTransition(() => save(data))
    },
  }
}

/** Everything the server action reads, built from what is on screen. */
function reportData(
  id: string,
  kind: ItemKind,
  fields: ReportFields,
  photo: { file?: File; approved: boolean }
) {
  const data = new FormData()
  data.set("id", id)
  data.set("kind", kind)
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  if (photo.file) data.set("photo", photo.file)
  data.set("photoApprovalPresent", "1")
  if (photo.approved) data.set("photoApproval", JINA_EMBEDDING_VERSION)
  return data
}

/** The description is optional, so an empty one is written from the name and the place. */
function useDescription(zones: CampusZone[]) {
  const { t } = useTranslator()
  return (kind: ItemKind, fields: ReportFields): ReportFields => {
    const title = fields.title.trim()
    const place = zones.find(({ id }) => id === fields.zoneId)?.name
    return fields.summary.trim() || !title || !place
      ? fields
      : {
          ...fields,
          summary: t(kind === "Lost" ? "reportForm.lostSummary" : "reportForm.foundSummary", { title, place }),
        }
  }
}

/** The start of /workspace/reports/new: asks which kind when the address does not say. */
export function NewReportScreen({
  id: newId,
  now,
  photoFirstEnabled,
  photoAssist,
  ...taxonomy
}: Taxonomy & {
  id: string
  /** Campus time on the server, like "2026-12-25T18:04". */
  now: string
  /** Found reports can be saved with only a photo. */
  photoFirstEnabled: boolean
  /** The server has an OpenAI key. */
  photoAssist: boolean
}) {
  const kind = readKind(useSearchParams().get("kind"))
  // Everything typed lives here, so it survives steps, Back and switching between lost and found.
  const [id] = useState(newId)
  const [answer, setAnswer] = useState<AssistAnswer | null>(null)
  const [{ fields, suggested }, setDraft] = useState<{ fields: ReportFields; suggested: SuggestedFields }>({
    fields: { title: "", categoryId: "", zoneId: "", eventAt: now, summary: "", details: "" },
    suggested: {},
  })
  // Suggestions describe one photo. Without it, the ones nobody changed are taken back.
  const photo = useReportPhoto({
    onReplace: () => {
      setDraft((current) => ({ fields: withdrawSuggestion(current.fields, current.suggested), suggested: {} }))
      setAnswer(null)
    },
  })
  /** The answer can take a while: the photo may be another one by then, and fields filled in. */
  function use(next: AssistAnswer) {
    if (!photo.isChosen(next.original)) return
    const { categoryId } = next.suggestion
    const known = taxonomy.categories.some(({ id, active }) => active && id === categoryId)
    setDraft((current) =>
      applySuggestion(withdrawSuggestion(current.fields, current.suggested), {
        ...next.suggestion,
        categoryId: known ? categoryId : null,
      })
    )
    setAnswer(next)
  }

  if (!kind) return <ChooseKind />
  return (
    <NewReport
      key={kind}
      id={id}
      kind={kind}
      now={now}
      draft={{
        fields,
        change: (values) =>
          setDraft((current) => ({ ...current, fields: { ...current.fields, ...values } })),
        photo,
        answer,
        suggested,
        use,
      }}
      photoFirstEnabled={photoFirstEnabled}
      photoAssist={photoAssist}
      {...taxonomy}
    />
  )
}

type Draft = {
  fields: ReportFields
  change: (values: Partial<ReportFields>) => void
  photo: ReportPhoto
  answer: AssistAnswer | null
  suggested: SuggestedFields
  use: (answer: AssistAnswer) => void
}

function ChooseKind() {
  const { t } = useTranslator()
  const [kind, setKind] = useState<ItemKind>("Lost")
  return (
    <div className={styles.choose}>
      <PageHeading title={t("reportForm.chooseTitle")} detail={t("reportForm.chooseHint")} />
      <form
        onSubmit={(event) => {
          event.preventDefault()
          window.history.pushState(null, "", stepHref(kind, 0))
        }}
      >
        <ChoiceGroup legend={t("reports.reportType")}>
          <ChoiceCard
            name="kind"
            value="Lost"
            title={t("reports.iLostSomething")}
            detail={t("reportForm.lostDetail")}
            icon={<Image src="/art/backpack.webp" alt="" width={180} height={180} loading="eager" unoptimized />}
            checked={kind === "Lost"}
            onChange={() => setKind("Lost")}
          />
          <ChoiceCard
            name="kind"
            value="Found"
            tone="mint"
            title={t("reports.iFoundSomething")}
            detail={t("reportForm.foundDetail")}
            icon={<Image src="/art/pip.webp" alt="" width={180} height={180} loading="eager" unoptimized />}
            checked={kind === "Found"}
            onChange={() => setKind("Found")}
          />
        </ChoiceGroup>
        <Action type="submit">
          {t("reportForm.continue")} <ArrowRightIcon size={18} weight="bold" aria-hidden />
        </Action>
      </form>
    </div>
  )
}

const headings = {
  item: { title: "reportForm.itemHeading", text: null },
  place: { title: "reportForm.placeHeading", text: "reportForm.placeText" },
  details: { title: "reportForm.detailsHeading", text: "reportForm.detailsText" },
  photo: { title: "reportForm.photoHeading", text: "reportForm.photoText" },
  foundItem: { title: "reportForm.foundItemHeading", text: "reportForm.foundItemText" },
} as const satisfies Record<FormStep, unknown>

function NewReport({
  id, kind, now, draft, categories, zones, photoFirstEnabled, photoAssist,
}: Taxonomy & {
  id: string
  kind: ItemKind
  now: string
  draft: Draft
  photoFirstEnabled: boolean
  photoAssist: boolean
}) {
  const translator = useTranslator()
  const { t } = translator
  const router = useRouter()
  const requested = useSearchParams().get("step")
  const { fields, photo, answer, suggested } = draft
  const describe = useDescription(zones)
  const [withoutPhoto, setWithoutPhoto] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const { error, errors, shown, clearErrors, setError, busy, submit } = useSaveReport((result) => {
    if (kind === "Found") {
      rememberSuggestions(id, answer?.suggestion.details ?? [])
      router.replace("/workspace/reports/new/" + result.id)
    } else
      router.replace(
        "/workspace/reports/" + result.id + (result.alreadySaved ? "?saved=existing" : "?saved=1")
      )
  })

  const steps = formSteps[kind]
  // The next step cannot show the covers, so it stays closed until they are ready.
  const photoSettled = photo.photo ? photo.check !== "running" && !photo.covers : withoutPhoto
  const index = openStep(kind, requested, fields, photoSettled)
  const step = steps[index]
  const last = index === steps.length - 1
  /** Continue on the other steps has nothing to do with the photo. */
  const usesPhoto = last || step === "photo"
  const waiting = busy || photo.working
  const photoOnly =
    step === "foundItem" && photoFirstEnabled && Boolean(photo.photo) &&
    isBlankItem(fields) && !fields.details.trim()

  const shownStep = useRef(index)
  useEffect(() => {
    if (shownStep.current === index) return
    shownStep.current = index
    heading.current?.focus({ preventScroll: true })
    heading.current?.closest("section")?.scrollIntoView({ block: "start" })
  }, [index])

  // The form would jump ahead to a step in the address as soon as this one is filled in.
  const ahead = Number(requested) > index + 1
  useEffect(() => {
    if (ahead) window.history.replaceState(null, "", stepHref(kind, index))
  }, [ahead, index, kind])

  const go = (next: number) =>
    window.history.pushState(null, "", stepHref(kind, next))

  function change(values: Partial<ReportFields>) {
    draft.change(values)
    clearErrors(Object.keys(values))
  }

  /** The photo to send, or null when it needs a look first or the person left this step. */
  async function settled() {
    const here = window.location.href
    const file = await photo.settle()
    return window.location.href === here ? file : null
  }

  /** The same checks as the server, limited to what is on this step. */
  function problemsHere(): ReportError | null {
    const sent = describe(kind, fields)
    // A device clock that runs behind must not refuse the time the server gave us.
    const serverNow = new Date(parseCampusTime(now, new Date(8.64e15)) ?? 0)
    const result = parseReportInput(
      reportData(id, kind, sent, { approved: photo.approved }),
      new Date(Math.max(Date.now(), serverNow.getTime()))
    )
    if (result.ok) return null
    const checked = validationFeedback(translator, result.error)
    const found = errorsOn<string>(step, checked.fields ?? {})
    return Object.keys(found).length ? { message: checked.message, fields: found } : null
  }

  async function next(event: FormEvent) {
    event.preventDefault()
    if (waiting) return
    setError(null)
    const file = usesPhoto ? await settled() : undefined
    if (file === null) return
    if (step === "photo" && !file && !withoutPhoto) {
      setError({
        message: t("errors.validation.checkTheHighlightedFieldAndTryAgain"),
        fields: { photo: t("errors.validation.addFoundMatchingPhoto") },
      })
      return
    }
    const problem = problemsHere()
    if (problem) {
      setError(problem)
      return
    }
    if (last) publish(file, false)
    else go(index + 1)
  }

  function publish(file: File | undefined, onlyPhoto: boolean) {
    const data = reportData(id, kind, describe(kind, fields), { file, approved: photo.approved })
    if (onlyPhoto) data.set("photoFirst", "1")
    submit(data)
  }

  // A server answer can be about an earlier step, so open that step.
  const failedStep = error?.fields ? stepWithError(kind, error.fields) : -1
  const movedFor = useRef<ReportError | null>(null)
  useEffect(() => {
    if (!error || movedFor.current === error) return
    movedFor.current = error
    if (failedStep >= 0 && failedStep !== index)
      window.history.pushState(null, "", stepHref(kind, failedStep))
  }, [error, failedStep, index, kind])

  const shared = { kind, fields, errors, disabled: busy || photo.settling, onChange: change }
  const text =
    step === "foundItem" && !photo.photo
      ? "reportForm.foundItemTextNoPhoto"
      // It says that this step can be skipped, which needs the consent.
      : step === "foundItem" && !photo.approved ? null : headings[step].text
  const categoryName = categories.find(
    ({ id: category }) => category === answer?.suggestion.categoryId
  )?.name

  return (
    <ReportFormFrame
      kind={kind}
      title={t(kind === "Lost" ? "reportForm.lostTitle" : "reportForm.foundTitle")}
      lead={t(kind === "Lost" ? "reportForm.lostLead" : "reportForm.foundLead")}
      back={{ href: "/workspace/dashboard", label: t("nav.dashboard") }}
      compact={index > 0}
      extra={index === 0 && (
        <button
          type="button"
          className={styles.switch}
          disabled={waiting}
          onClick={() => window.history.pushState(null, "", stepHref(kind === "Lost" ? "Found" : "Lost", 0))}
        >
          {t(kind === "Lost" ? "reportForm.switchToFound" : "reportForm.switchToLost")}
          <ArrowRightIcon size={15} weight="bold" aria-hidden />
        </button>
      )}
      step={index}
      aside={<ReportFormAside step={step} />}
    >
      <form className={styles.form} noValidate onSubmit={next} key={step}>
        <header className={styles.heading}>
          <h2 ref={heading} tabIndex={-1}>{t(headings[step].title)}</h2>
          {text && <p>{t(text)}</p>}
        </header>

        {step === "item" && <ItemFields {...shared} categories={categories} suggested={suggested} />}
        {step === "place" && (
          <>
            <TimeFields {...shared} now={now} />
            <PlaceFields {...shared} zones={zones} />
          </>
        )}
        {step === "details" && (
          <>
            <PrivateTextField {...shared} />
            <PublicTextField {...shared} />
            <ReportPhotoField kind={kind} state={photo} error={errors.photo} disabled={busy} onChange={() => setError(null)} />
          </>
        )}
        {step === "photo" && (
          <>
            <ReportPhotoField kind={kind} state={photo} error={errors.photo} disabled={busy} large onChange={() => setError(null)} />
            {photoAssist && (
              <PhotoAssistPanel
                key={photo.photo?.originalUrl}
                state={photo}
                answer={answer}
                categoryName={categoryName}
                disabled={busy}
                onAnswer={draft.use}
              />
            )}
          </>
        )}
        {step === "foundItem" && (
          <>
            <ItemFields {...shared} categories={categories} suggested={suggested} />
            <PlaceFields {...shared} zones={zones} />
            <TimeFields {...shared} now={now} />
            {/* An error about a name or number says to use the private box, so it has to be in sight. */}
            <details className={styles.more} open={fields.summary || fields.details || errors.title || errors.summary || errors.details ? true : undefined}>
              <summary>{t("reportForm.addText")}</summary>
              <PublicTextField {...shared} />
              <PrivateTextField {...shared} />
            </details>
          </>
        )}

        {photoOnly && !photo.approved && <p className={styles.partNote}>{t("reportForm.skipNeedsConsent")}</p>}
        <FormFeedback error={shown} />
        {!(photo.covers && usesPhoto) && <div className={styles.footer}>
          {index > 0 && (
            <Action variant="secondary" disabled={waiting} onClick={() => { setError(null); go(index - 1) }}>
              <ArrowLeftIcon size={18} aria-hidden /> {t("reportForm.back")}
            </Action>
          )}
          {step === "photo" && !photo.photo && (
            <Action
              variant="plain"
              disabled={waiting}
              onClick={() => {
                setError(null)
                setWithoutPhoto(true)
                go(index + 1)
              }}
            >
              {t("reportForm.noPhoto")}
            </Action>
          )}
          {photoOnly && photo.approved && (
            <Action variant="plain" disabled={waiting} onClick={async () => {
              const file = await settled()
              if (file) publish(file, true)
            }}>
              {t("reportForm.skip")}
            </Action>
          )}
          <Action type="submit" disabled={waiting}>
            {busy ? t("reportForm.saving") : t(last ? "reportForm.publish" : "reportForm.continue")}
            {last
              ? <CheckIcon size={18} weight="bold" aria-hidden />
              : <ArrowRightIcon size={18} weight="bold" aria-hidden />}
          </Action>
        </div>}
      </form>
    </ReportFormFrame>
  )
}

export function EditReportScreen({ report, now, categories, zones }: Taxonomy & {
  report: OwnedReport
  now: string
}) {
  const { t } = useTranslator()
  const router = useRouter()
  const back = "/workspace/reports/" + report.id
  const describe = useDescription(zones)
  const photo = useReportPhoto({ approved: report.photoMatchingApproved })
  // A photo-only report stores fixed placeholder texts. They are not something to edit.
  const photoOnly =
    report.title === PHOTO_FIRST_TITLE && report.summary === PHOTO_FIRST_SUMMARY
  const [fields, setFields] = useState<ReportFields>(() => {
    const saved = {
      title: photoOnly ? "" : report.title,
      categoryId: report.categoryId === PHOTO_FIRST_CATEGORY ? "" : report.categoryId,
      zoneId: report.zoneId === PHOTO_FIRST_ZONE ? "" : report.zoneId,
      eventAt: toCampusInput(report.eventAt),
      summary: "",
      details: report.details,
    }
    // A description we wrote ourselves stays empty here, so it follows a new name or place.
    const written = photoOnly || describe(report.kind, saved).summary === report.summary
    return written ? saved : { ...saved, summary: report.summary }
  })
  const { errors, shown, clearErrors, setError, busy, submit } = useSaveReport((result) =>
    router.replace(back + (result.alreadySaved ? "?saved=existing" : "?saved=1"))
  )
  const waiting = busy || photo.working
  const shared = {
    kind: report.kind,
    fields,
    errors,
    disabled: busy || photo.settling,
    onChange(values: Partial<ReportFields>) {
      setFields((current) => ({ ...current, ...values }))
      clearErrors(Object.keys(values))
    },
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (waiting) return
    setError(null)
    const file = await photo.settle()
    if (file === null) return
    const sent =
      photoOnly && isBlankItem(fields)
        ? {
            ...fields,
            title: report.title,
            summary: report.summary,
            categoryId: report.categoryId,
            zoneId: report.zoneId,
          }
        : describe(report.kind, fields)
    const data = reportData(report.id, report.kind, sent, { file, approved: photo.approved })
    data.set("revision", String(report.revision))
    if (!file && photo.removed) data.set("removePhoto", "1")
    submit(data)
  }

  return (
    <ReportFormFrame
      kind={report.kind}
      title={t("reportForm.editTitle")}
      lead={photoOnly ? t("reports.photoOnlyTitle") : report.title}
      back={{ href: back, label: t("reports.backToReport") }}
      aside={<ReportFormAside />}
    >
      <form className={styles.form} noValidate onSubmit={save}>
        {photoOnly && (
          <Callout title={t("reportForm.editPhotoOnly")}>{t("reportForm.editPhotoOnlyText")}</Callout>
        )}
        <section className={styles.part}>
          <h2>{t("reportForm.editItem")}</h2>
          <ItemFields {...shared} categories={categories} previous={report.categoryId} />
          <PublicTextField {...shared} />
          <PrivateTextField {...shared} editing />
        </section>
        <section className={styles.part}>
          <h2>{t("reportForm.stepPlace")}</h2>
          <TimeFields {...shared} now={now} picks={false} />
          <PlaceFields {...shared} zones={zones} previous={report.zoneId} />
        </section>
        <section className={styles.part}>
          <h2>{t("reportForm.stepPhoto")}</h2>
          <p className={styles.partNote}>
            <LockSimpleIcon size={18} aria-hidden /> {t("reportForm.privacyPhoto")}
          </p>
          <ReportPhotoField kind={report.kind} state={photo} error={errors.photo} disabled={busy} report={report} onChange={() => setError(null)} />
        </section>
        <FormFeedback error={shown} />
        {!photo.covers && <div className={styles.footer}>
          <ActionLink href={back} variant="secondary">{t("reportForm.cancel")}</ActionLink>
          <Action type="submit" disabled={waiting}>
            {t(busy ? "reportForm.saving" : "reportForm.saveChanges")}
            <CheckIcon size={18} weight="bold" aria-hidden />
          </Action>
        </div>}
      </form>
    </ReportFormFrame>
  )
}
