"use client"

import { displayValue } from "@/lib/i18n/labels"
import { validationMessage } from "@/lib/i18n/feedback"
import { useTranslator } from "@/lib/i18n/client"
import { Input, Textarea } from "@/components/ui/text-controls"
import { ChoiceField } from "@/components/ui/choice-field"
import { ConfirmAction } from "@/components/ui/confirm-action"
import { FluidHover } from "@/components/ui/fluid-hover"
import { MotionList } from "@/components/ui/motion-list"
import { Tabs } from "@base-ui/react/tabs"
import { FileDrop } from "@/components/ui/file-drop"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CameraIcon,
  PlusIcon,
  ClipboardTextIcon,
  WarningCircleIcon,
  StackIcon,
} from "@phosphor-icons/react"
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react"

import {
  changeReportStatus,
  saveReport,
} from "@/app/workspace/(workspace)/(reporter)/reports/actions"
import { recordAutofillOutcome, suggestReportDetails } from "@/lib/autofill/actions"
import {
  autofillSaveOutcome,
  discardAutofill,
  mergeAutofill,
  type AppliedSuggestion,
} from "@/lib/autofill/model"
import type { ItemKind, TaxonomyItem } from "@/lib/workspace/model"
import { JINA_EMBEDDING_VERSION, matchingLabels } from "@/lib/matching/model"
import { PHOTO_TYPES } from "@/lib/reports/model"
import type {
  OwnedReport,
  OwnedReportSummary,
  ReportError,
} from "@/lib/reports/model"
import { photoInputError, toCampusInput } from "@/lib/reports/validation"
import type { CampusZone } from "./campus-map-data"
import { CampusMap, type MapChoice } from "./campus-map"
import { FormPageLayout } from "./form-page-layout"
import { ReportFormAside } from "./report-form-aside"
import {
  Action,
  ActionLink,
  Feedback,
  Field,
  fieldA11y,
  FormActions,
  FormFeedback,
  FormHeader,
  FormSection,
  ItemDetails,
  PageHeading,
  Panel,
  RowLink,
  Status,
} from "./ui"

export function ReportsScreen({ reports }: { reports: OwnedReportSummary[] }) {
  const translator = useTranslator()
  const { t } = translator
  const [kind, setKind] = useState("")
  const filtered = reports.filter((report) => !kind || report.kind === kind)

  return (
    <>
      <PageHeading
        title={t("reports.myReports")}
        detail={t("reports.trackTheLostAndFoundItemsYou")}
        action={
          <ActionLink href="/workspace/reports/new">
            <PlusIcon size={17} aria-hidden /> {" "}{t("reports.reportAnItem")}
          </ActionLink>
        }
      />
      {reports.length > 0 ? (
        <Tabs.Root className="eq-report-tabs" value={kind} onValueChange={setKind}>
          <FluidHover
            render={<Tabs.List aria-label={t("reports.filterByReportType")} />}
            className="eq-segmented"
            selector="[role=tab]"
            trackSelection
          >
            {["", "Lost", "Found"].map((value) => (
              <Tabs.Tab key={value} value={value}>
                {value ? displayValue(translator, value) : t("reports.allReports")}
              </Tabs.Tab>
            ))}
          </FluidHover>
          <Tabs.Panel value={kind}>
            <MotionList
              empty={
                <Feedback
                  title={kind === "Lost" ? t("reports.noLostReports") : t("reports.noFoundReports")}
                  detail={t("reports.yourLostAndFoundReportsWillAppear")}
                  href="/workspace/reports/new"
                  linkLabel={t("reports.createAReport")}
                />
              }
            >
              {filtered.map((report) => (
                <RowLink key={report.id} href={"/workspace/reports/" + report.id}>
                  <span
                    className={
                      "eq-row-icon tone-" +
                      (report.kind === "Lost" ? "pink" : "green")
                    }
                  >
                    <StackIcon size={22} weight="duotone" aria-hidden />
                  </span>
                  <span className="eq-row-text">
                    <strong>{report.title}</strong>
                    <small>
                      {report.categoryName} · {report.zoneName}
                    </small>
                  </span>
                  <span className="eq-tags">
                    <Status>{report.kind}</Status>
                    <Status>{report.status}</Status>
                    {report.hidden && <Status>{t("reports.hidden")}</Status>}
                  </span>
                </RowLink>
              ))}
            </MotionList>
          </Tabs.Panel>
        </Tabs.Root>
      ) : (
        <Feedback
          title={t("reports.youHavenTReportedAnyItems")}
          detail={t("reports.yourLostAndFoundReportsWillAppear")}
          href="/workspace/reports/new"
          linkLabel={t("reports.createAReport")}
        />
      )}
    </>
  )
}

function taxonomyOptions(items: TaxonomyItem[], previous: string | undefined, label: string, retired: string) {
  return [{ value: "", label }, ...items.filter((item) => item.active || item.id === previous)
    .map((item) => ({ value: item.id, label: item.name + (item.active ? "" : retired) }))]
}

function PrivatePhoto({
  report,
  small = false,
}: {
  report: OwnedReport
  small?: boolean
}) {
  const translator = useTranslator()
  const { t } = translator
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const src =
    "/api/reports/" +
    report.id +
    "/photo?revision=" +
    report.revision +
    "&attempt=" +
    attempt

  if (failed) {
    return (
      <div className="eq-photo-preview">
        <span role="status">{t("reports.couldnTLoadThePrivatePhoto")}</span>
        <Action
          variant="plain"
          onClick={() => {
            setFailed(false)
            setAttempt(attempt + 1)
          }}
        >
          {t("reports.retryPhoto")}
        </Action>
      </div>
    )
  }
  return (
    <Image
      src={src}
      alt={t("reports.privateReportPhoto")}
      width={small ? 96 : 320}
      height={small ? 74 : 240}
      className={small ? undefined : "eq-private-image"}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      unoptimized
    />
  )
}

export function ReportFormScreen({
  id,
  report,
  categories,
  zones,
  latestEventAt,
  mapZones,
  photoAutofill = false,
}: {
  id: string
  report?: OwnedReport
  categories: TaxonomyItem[]
  zones: TaxonomyItem[]
  latestEventAt: string
  mapZones?: CampusZone[]
  photoAutofill?: boolean
}) {
  const translator = useTranslator()
  const { t } = translator
  const router = useRouter()
  const submitting = useRef(false)
  const suggesting = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const [suggestionMessage, setSuggestionMessage] = useState("")
  const [suggestion, setSuggestion] = useState<{
    applied: AppliedSuggestion
    receipt: string | null
  }>()
  const [publicFields, setPublicFields] = useState({
    title: report?.title ?? "",
    categoryId: report?.categoryId ?? "",
    summary: report?.summary ?? "",
  })
  const [zoneId, setZoneId] = useState(report?.zoneId ?? "")
  const [error, setError] = useState<ReportError | null>(null)
  const [kind, setKind] = useState<ItemKind>(report?.kind ?? "Lost")
  const [file, setFile] = useState<File>()
  const [fileError, setFileError] = useState("")
  const [preview, setPreview] = useState("")
  const [removed, setRemoved] = useState(false)
  const [approveNewPhoto, setApproveNewPhoto] = useState(false)
  const [approveRetainedPhoto, setApproveRetainedPhoto] = useState(
    report?.photoMatchingApproved ?? false
  )

  const errors = error?.fields ?? {}
  const photoError = fileError || errors.photo
  const back = report ? "/workspace/reports/" + report.id : "/workspace/reports"
  const mapChoices: MapChoice[] = (mapZones ?? [])
    .filter((zone) => zone.active || zone.id === report?.zoneId)
    .sort((a, b) => Number(b.id === zoneId) - Number(a.id === zoneId) ||
      Number(b.active) - Number(a.active))
    .flatMap((zone) => zone.mapShapeId ? [{
      shapeId: zone.mapShapeId,
      value: zone.id,
      label: zone.name + (zone.active ? "" : t("reports.retired")),
    }] : [])

  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview)
  }, [preview])

  function chooseFile(chosen?: File) {
    setError(null)
    setSuggestionMessage("")
    setApproveNewPhoto(false)
    const validationError = chosen && photoInputError(chosen)
    setFileError(validationError ? validationMessage(translator, validationError) : "")
    if (validationError && photoInput.current) photoInput.current.value = ""
    setFile(validationError ? undefined : chosen)
    setPreview(chosen && !validationError ? URL.createObjectURL(chosen) : "")
    if (chosen && !validationError) setRemoved(false)
  }

  function clearPhoto(removeExisting: boolean) {
    setRemoved(removeExisting)
    chooseFile()
    if (photoInput.current) photoInput.current.value = ""
    if (cameraInput.current) cameraInput.current.value = ""
  }

  const [, suggest, suggestionBusy] = useActionState(async () => {
    if (!file || suggestion) {
      suggesting.current = false
      return
    }
    setSuggestionMessage("")
    const request = new FormData()
    request.set("photo", file, "item-photo")
    request.set("itemOnlyConsent", "yes")
    try {
      const result = await suggestReportDetails(request)
      if (!result.ok) {
        setSuggestionMessage(result.message)
        return
      }
      if (!form.current) return
      const now = new FormData(form.current)
      const canSelectCategory = categories.some(
        (category) => category.active && category.id === result.suggestion.categoryId
      )
      const { fields, applied } = mergeAutofill({
        title: String(now.get("title") ?? ""),
        summary: String(now.get("summary") ?? ""),
        categoryId: String(now.get("categoryId") ?? ""),
      }, {
        ...result.suggestion,
        categoryId: canSelectCategory ? result.suggestion.categoryId : "",
      })
      if (!Object.keys(applied).length) {
        if (result.receipt) await recordAutofillOutcome(result.receipt, "rejected").catch(() => {})
        setSuggestionMessage(t("reports.thereAreNoEmptyFieldsToFill"))
        return
      }
      setPublicFields(fields)
      setSuggestion({ applied, receipt: result.receipt })
    } catch {
      setSuggestionMessage(t("reports.photoSuggestionsAreUnavailableRightNowYou"))
    } finally {
      suggesting.current = false
    }
  }, undefined)

  function suggestDetails() {
    if (!file || suggesting.current || submitting.current || suggestion) return
    suggesting.current = true
    startTransition(suggest)
  }

  function rejectSuggestion() {
    if (!suggestion) return
    setPublicFields((current) => discardAutofill(current, suggestion.applied))
    setSuggestion(undefined)
    setSuggestionMessage(t("reports.suggestionDismissed"))
    if (suggestion.receipt)
      void recordAutofillOutcome(suggestion.receipt, "rejected").catch(() => {})
  }

  const [saved, save, pending] = useActionState(async (_: boolean, data: FormData) => {
    setError(null)
    try {
      const result = await saveReport(data)
      if (result.ok) {
        if (suggestion?.receipt && !result.alreadySaved) {
          const outcome = autofillSaveOutcome({
            title: String(data.get("title") ?? ""),
            summary: String(data.get("summary") ?? ""),
            categoryId: String(data.get("categoryId") ?? ""),
          }, suggestion.applied)
          await recordAutofillOutcome(suggestion.receipt, outcome).catch(() => {})
        }
        router.replace(
          "/workspace/reports/" +
            result.id +
            (result.alreadySaved ? "?saved=existing" : "?saved=1")
        )
        return true
      }
      setError(result.error)
    } catch {
      setError({
        message: t("reports.unableToSaveCheckYourConnectionAnd"),
      })
    }
    submitting.current = false
    return false
  }, false)
  const busy = pending || saved

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || suggesting.current) return
    if (fileError) {
      photoInput.current?.focus()
      return
    }
    const data = new FormData(event.currentTarget)
    data.set("kind", kind)
    if (file) data.set("photo", file)
    if (removed) data.set("removePhoto", "1")
    submitting.current = true
    startTransition(() => save(data))
  }

  const photoField = (
    <Field
      id="report-photo"
      label={t("reports.privateReportPhoto")}
      optional
      hint={t("reports.jpegPngOrWebpUpTo4")}
      error={photoError}
      wide
    >
      <FileDrop
        {...fieldA11y("report-photo", photoError, true)}
        onInputRef={(node) => { photoInput.current = node }}
        name="photo"
        accept={PHOTO_TYPES.join(",")}
        disabled={busy || suggestionBusy}
        onFileChange={chooseFile}
      />
      {photoAutofill && (
        <>
          <input
            ref={cameraInput}
            type="file"
            accept={PHOTO_TYPES.join(",")}
            capture="environment"
            hidden
            disabled={busy || suggestionBusy}
            onChange={(event) => {
              const chosen = event.currentTarget.files?.[0]
              event.currentTarget.value = ""
              if (!chosen) return
              if (photoInput.current) photoInput.current.value = ""
              chooseFile(chosen)
            }}
          />
          <Action
            variant="secondary"
            disabled={busy || suggestionBusy}
            onClick={() => cameraInput.current?.click()}
          >
            <CameraIcon size={18} aria-hidden /> {" "}{t("reports.takePhoto")}
          </Action>
        </>
      )}
      {file && (
        <div className="eq-photo-preview">
          {preview && (
            <Image
              src={preview}
              alt={t("reports.newPrivatePhotoPreview")}
              width={96}
              height={74}
              unoptimized
            />
          )}
          <span>
            <CameraIcon size={18} aria-hidden /> {file.name}
          </span>
          <Action
            variant="plain"
            disabled={busy || suggestionBusy}
            onClick={() => clearPhoto(false)}
          >
            {t("reports.discardNewPhoto")}
          </Action>
        </div>
      )}
      {!file && report?.hasPhoto && !removed && (
        <div className="eq-photo-preview">
          <PrivatePhoto report={report} small />
          <Action
            variant="plain"
            disabled={busy}
            onClick={() => clearPhoto(true)}
          >
            {t("reports.removePhoto")}
          </Action>
        </div>
      )}
      {!file && report?.hasPhoto && removed && (
        <Action
          variant="plain"
          disabled={busy}
          onClick={() => clearPhoto(false)}
        >
          {t("reports.keepExistingPhoto")}
        </Action>
      )}
      {(file || (report?.hasPhoto && !removed)) && (
        <label className="eq-photo-approval">
          <input type="hidden" name="photoApprovalPresent" value="1" />
          <input
            type="checkbox"
            name="photoApproval"
            value={JINA_EMBEDDING_VERSION}
            checked={file ? approveNewPhoto : approveRetainedPhoto}
            disabled={busy}
            onChange={(event) => {
              if (file) setApproveNewPhoto(event.currentTarget.checked)
              else setApproveRetainedPhoto(event.currentTarget.checked)
            }}
          />
          <span>
            {t("reports.thisPhotoShowsOnlyTheItemI")}
          </span>
        </label>
      )}
      {photoAutofill && file && !suggestion && (
        <>
          <small>
            {t("reports.onlySendItemPhotosBySelectingSuggest")}
          </small>
          <Action
            variant="secondary"
            disabled={busy || suggestionBusy || Object.values(publicFields).every((value) => value.trim())}
            onClick={suggestDetails}
          >
            {suggestionBusy ? t("reports.suggestingDetails") : t("reports.suggestDetails")}
          </Action>
        </>
      )}
      {photoAutofill && (
        <div role="status" aria-live="polite">
          {suggestion ? (
            <p>{t("reports.suggestedByAiPleaseCheck")}</p>
          ) : suggestionMessage ? <p>{suggestionMessage}</p> : null}
        </div>
      )}
      {suggestion && (
        <Action variant="plain" disabled={busy} onClick={rejectSuggestion}>
          {t("reports.dismissSuggestion")}
        </Action>
      )}
    </Field>
  )

  return (
    <FormPageLayout aside={report ? undefined : <ReportFormAside />}>
      <Link className="eq-back" href={back}>
        <ArrowLeftIcon size={16} aria-hidden />{" "}
        {report ? t("reports.backToReport") : t("reports.myReports")}
      </Link>
      <PageHeading
        title={report ? t("reports.editReport") : t("reports.reportAnItem")}
      />
      <Panel className="eq-form-panel">
        <FormHeader title={t("reports.reportDetails")} description={t("reports.shareEnoughToHelpSomeoneRecognizeThe")} icon={<ClipboardTextIcon size={22} />} />
        <form
          ref={form}
          className="eq-form"
          method="post"
          encType="multipart/form-data"
          noValidate
          onSubmit={handleSubmit}
        >
          <input type="hidden" name="id" value={id} />
          {report && (
            <input type="hidden" name="revision" value={report.revision} />
          )}
          <fieldset className="eq-kind-choice" aria-invalid={Boolean(errors.kind) || undefined} aria-describedby={errors.kind ? "report-kind-error" : undefined}>
            <legend>{t("reports.reportType")}</legend>
            {(["Lost", "Found"] as const).map((value) => (
              <label
                className={"tone-" + (value === "Lost" ? "pink" : "green")}
                key={value}
              >
                <input
                  name="kind"
                  type="radio"
                  value={value}
                  checked={kind === value}
                  disabled={Boolean(report) || busy}
                  onChange={() => setKind(value)}
                />
                {value === "Lost" ? t("reports.iLostSomething") : t("reports.iFoundSomething")}
              </label>
            ))}
            {errors.kind && (
              <small id="report-kind-error" className="eq-form-error"><WarningCircleIcon size={16} aria-hidden /> {errors.kind}</small>
            )}
          </fieldset>
          {photoAutofill && photoField}
          <FormSection title={t("desk.itemDetails")}>
            <Field id="report-title" label={t("reports.itemName")} error={errors.title}>
              <Input
                {...fieldA11y("report-title", errors.title)}
                name="title"
                value={publicFields.title}
                onChange={(event) => setPublicFields({ ...publicFields, title: event.currentTarget.value })}
                placeholder={t("reports.blueWaterBottle")}
                required
                maxLength={90}
              />
            </Field>
            <Field
              id="report-category"
              label={t("reports.category")}
              error={errors.categoryId}
            >
              <ChoiceField
                {...fieldA11y("report-category", errors.categoryId)} name="categoryId"
                value={publicFields.categoryId}
                onValueChange={(categoryId) => setPublicFields({ ...publicFields, categoryId })}
                required
                options={taxonomyOptions(categories, report?.categoryId, t("reports.chooseACategory"), t("reports.retired"))}
              />
            </Field>
          </FormSection>
          <FormSection title={t("forms.whenAndWhere")}>
            <Field
              id="report-zone"
              label={t("reports.approximateCampusZone")}
              error={errors.zoneId}
            >
              <ChoiceField
                {...fieldA11y("report-zone", errors.zoneId)} name="zoneId"
                value={zoneId}
                onValueChange={setZoneId}
                required
                options={taxonomyOptions(zones, report?.zoneId, t("reports.chooseAZone"), t("reports.retired"))}
              />
            </Field>
            <Field
              id="report-date"
              label={t("reports.whenDidItHappen")}
              hint={t("reports.useSriLankaTime")}
              error={errors.eventAt}
            >
              <Input
                {...fieldA11y("report-date", errors.eventAt, true)}
                name="eventAt"
                type="datetime-local"
                defaultValue={report ? toCampusInput(report.eventAt) : undefined}
                max={latestEventAt}
                required
              />
            </Field>
            {mapChoices.length > 0 && (
              <div className="eq-field-wide">
                <CampusMap choices={mapChoices} value={zoneId} onChange={setZoneId} disabled={busy} />
              </div>
            )}
          </FormSection>
          <FormSection title={t("forms.description")}>
            <Field
              id="report-summary"
              label={t("reports.publicSummary")}
              hint={t("reports.describeTheItemInGeneralTermsKeep")}
              error={errors.summary}
              wide
            >
              <Textarea
                {...fieldA11y("report-summary", errors.summary, true)}
                name="summary"
                value={publicFields.summary}
                onChange={(event) => setPublicFields({ ...publicFields, summary: event.currentTarget.value })}
                maxLength={240}
                rows={3}
                required
              />
            </Field>
            <Field
              id="report-details"
              label={t("reports.privateDetailsOptional")}
              hint={t("reports.addIdentifyingMarksThatCouldHelpVerify")}
              error={errors.details}
              wide
            >
              <Textarea
                {...fieldA11y("report-details", errors.details, true)}
                name="details"
                defaultValue={report?.details}
                maxLength={1200}
                rows={3}
              />
            </Field>
            {!photoAutofill && photoField}
          </FormSection>
          <FormFeedback error={error} />
          <FormActions>
            <Action type="submit" disabled={busy || suggestionBusy}>
              {busy ? t("reports.saving") : report ? t("reports.saveChanges") : t("reports.publishReport")}
              <ArrowRightIcon size={17} aria-hidden />
            </Action>
            <ActionLink href={back} variant="plain">
              {t("reports.back")}
            </ActionLink>
          </FormActions>
        </form>
      </Panel>
    </FormPageLayout>
  )
}

export function ReportScreen({
  report,
  notice,
}: {
  report: OwnedReport
  notice?: "saved" | "existing"
}) {
  const translator = useTranslator()
  const { t } = translator
  const router = useRouter()
  const editable = report.status === "Open" && !report.locked
  const matchingState =
    report.status !== "Open" ? "superseded" :
      report.hidden ? "paused" : report.matchingState

  const [statusResult, changeStatus, busy] = useActionState(async (
    _: { complete?: boolean; error?: ReportError },
    status: "Closed" | "Cancelled"
  ): Promise<{ complete?: boolean; error?: ReportError }> => {
    try {
      const result = await changeReportStatus(
        report.id,
        String(report.revision),
        status
      )
      if (result.ok) {
        router.refresh()
        return { complete: true }
      }
      return { error: result.error }
    } catch {
      return { error: { message: t("reports.unableToChangeTheReportStatusReload") } }
    }
  }, {})
  const { complete, error } = statusResult

  return (
    <>
      <Link className="eq-back" href="/workspace/reports">
        <ArrowLeftIcon size={16} aria-hidden /> {" "}{t("reports.myReports")}
      </Link>
      <PageHeading
        title={t("reports.reportDetails")}
        action={
          editable && (
            <ActionLink
              href={"/workspace/reports/" + report.id + "/edit"}
              variant="secondary"
            >
              {t("reports.editReport")}
            </ActionLink>
          )
        }
      />
      {notice && !complete && (
        <p className="eq-form-success" role="status">
          {notice === "existing"
            ? t("reports.thisReportWasAlreadySavedReviewThe")
            : t("reports.reportSaved")}
        </p>
      )}
      <ItemDetails listing={report} />
      <Panel className="eq-detail-panel">
        <div className="eq-section-title">
          <h2>{t("reports.reportStatus")}</h2>
          <div className="eq-tags">
            <Status>{report.status}</Status>
            {report.hidden && <Status>{t("reports.hidden")}</Status>}
          </div>
        </div>
        {matchingState && (
          <p className="eq-helper">
            {t("reports.aiProcessing")}{" "} <Status>{displayValue(translator, matchingLabels[matchingState])}</Status>
          </p>
        )}
        {report.locked && (
          <p className="eq-helper">
            {t("reports.anApprovedClaimIsUnderReviewReport")}
          </p>
        )}
        {(report.details || report.hasPhoto) && (
          <div className="eq-private">
            <h3>{t("reports.privateReportDetails")}</h3>
            {report.details && <p>{report.details}</p>}
            {report.hasPhoto && (
              <PrivatePhoto key={report.revision} report={report} />
            )}
          </div>
        )}
        <FormFeedback
          error={busy ? null : error ?? null}
          complete={complete}
          message={t("reports.reportStatusUpdated")}
        />
        {editable && !complete && (
          <div className="eq-form-actions">
            {(["Closed", "Cancelled"] as const).map((status) => (
              <ConfirmAction key={status} className={"eq-action eq-action-" + (status === "Closed" ? "secondary" : "danger")} disabled={busy}
                confirmation={{ title: status === "Closed" ? t("reports.closeThisReport") : t("reports.cancelThisReport"), description: t("reports.itWillLeaveCampusSearchAndStop"), confirmLabel: status === "Closed" ? t("reports.closeReport") : t("reports.cancelReport"), destructive: status === "Cancelled" }}
                onConfirm={() => startTransition(() => changeStatus(status))}>
                {busy ? t("common.saving") : status === "Closed" ? t("reports.closeReport") : t("reports.cancelReport")}
              </ConfirmAction>
            ))}
          </div>
        )}
      </Panel>
    </>
  )
}
