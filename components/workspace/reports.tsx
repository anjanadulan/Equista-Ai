"use client"

import { Input, Textarea } from "@/components/ui/text-controls"
import { ChoiceField } from "@/components/ui/choice-field"
import { ConfirmAction } from "@/components/ui/confirm-action"
import controlStyles from "@/components/ui/workspace-controls.module.css"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CameraIcon,
  PlusIcon,
  StackIcon,
} from "@phosphor-icons/react"
import { useEffect, useRef, useState, type FormEvent } from "react"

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
import {
  Action,
  ActionLink,
  Feedback,
  Field,
  fieldA11y,
  FormFeedback,
  ItemDetails,
  PageHeading,
  Panel,
  RowLink,
  Status,
} from "./ui"

export function ReportsScreen({ reports }: { reports: OwnedReportSummary[] }) {
  const [kind, setKind] = useState("")
  const filtered = reports.filter((report) => !kind || report.kind === kind)

  return (
    <>
      <PageHeading
        title="My reports"
        detail="Track the lost and found items you reported."
        action={
          <ActionLink href="/workspace/reports/new">
            <PlusIcon size={17} aria-hidden /> Report an item
          </ActionLink>
        }
      />
      {reports.length > 0 && (
        <div className="eq-segmented" aria-label="Filter by report type">
          {["", "Lost", "Found"].map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={kind === value}
              onClick={() => setKind(value)}
            >
              {value || "All reports"}
            </button>
          ))}
        </div>
      )}
      {filtered.length === 0 ? (
        <Feedback
          title={
            kind
              ? "No " + kind.toLowerCase() + " reports"
              : "You haven’t reported any items"
          }
          detail="Your lost and found reports will appear here."
          href="/workspace/reports/new"
          linkLabel="Create a report"
        />
      ) : (
        <div className="eq-list">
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
                {report.hidden && <Status>Hidden</Status>}
              </span>
            </RowLink>
          ))}
        </div>
      )}
    </>
  )
}

function taxonomyOptions(items: TaxonomyItem[], previous: string | undefined, label: string) {
  return [{ value: "", label }, ...items.filter((item) => item.active || item.id === previous)
    .map((item) => ({ value: item.id, label: item.name + (item.active ? "" : " (retired)") }))]
}

function PrivatePhoto({
  report,
  small = false,
}: {
  report: OwnedReport
  small?: boolean
}) {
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
        <span role="status">Couldn’t load the private photo.</span>
        <Action
          variant="plain"
          onClick={() => {
            setFailed(false)
            setAttempt(attempt + 1)
          }}
        >
          Retry photo
        </Action>
      </div>
    )
  }
  return (
    <Image
      src={src}
      alt="Private report photo"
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
  const router = useRouter()
  const submitting = useRef(false)
  const suggesting = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [suggestionBusy, setSuggestionBusy] = useState(false)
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
      label: zone.name + (zone.active ? "" : " (retired)"),
    }] : [])

  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview)
  }, [preview])

  function chooseFile(chosen?: File) {
    setError(null)
    setSuggestionMessage("")
    setApproveNewPhoto(false)
    const validationError = chosen && photoInputError(chosen)
    setFileError(validationError ?? "")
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

  async function suggestDetails() {
    if (!file || suggesting.current || submitting.current || suggestion) return
    suggesting.current = true
    setSuggestionBusy(true)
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
        setSuggestionMessage("There are no empty fields to fill.")
        return
      }
      setPublicFields(fields)
      setSuggestion({ applied, receipt: result.receipt })
    } catch {
      setSuggestionMessage("Photo suggestions are unavailable right now. You can still fill in the report.")
    } finally {
      suggesting.current = false
      setSuggestionBusy(false)
    }
  }

  function rejectSuggestion() {
    if (!suggestion) return
    setPublicFields((current) => discardAutofill(current, suggestion.applied))
    setSuggestion(undefined)
    setSuggestionMessage("Suggestion dismissed.")
    if (suggestion.receipt)
      void recordAutofillOutcome(suggestion.receipt, "rejected").catch(() => {})
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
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
    setBusy(true)
    setError(null)
    let saved = false
    try {
      const result = await saveReport(data)
      if (result.ok) {
        saved = true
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
      } else {
        setError(result.error)
      }
    } catch {
      setError({
        message: "Unable to save. Check your connection and try again.",
      })
    } finally {
      if (!saved) {
        submitting.current = false
        setBusy(false)
      }
    }
  }

  const photoField = (
    <Field
      id="report-photo"
      label="Private photo (optional)"
      hint="JPEG, PNG, or WebP up to 4 MiB and 20 megapixels."
      error={photoError}
      wide
    >
      <input
        {...fieldA11y("report-photo", photoError, true)}
        ref={photoInput}
        className={controlStyles.file}
        name="photo"
        type="file"
        accept={PHOTO_TYPES.join(",")}
        disabled={busy || suggestionBusy}
        onChange={(event) => chooseFile(event.currentTarget.files?.[0])}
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
            <CameraIcon size={18} aria-hidden /> Take photo
          </Action>
        </>
      )}
      {file && (
        <div className="eq-photo-preview">
          {preview && (
            <Image
              src={preview}
              alt="New private photo preview"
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
            Discard new photo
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
            Remove photo
          </Action>
        </div>
      )}
      {!file && report?.hasPhoto && removed && (
        <Action
          variant="plain"
          disabled={busy}
          onClick={() => clearPhoto(false)}
        >
          Keep existing photo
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
            This photo shows only the item. I agree to send it to Jina AI for matching.
          </span>
        </label>
      )}
      {photoAutofill && file && !suggestion && (
        <>
          <small>
            Only send item photos. By selecting Suggest details, you agree to send this photo to OpenAI.
          </small>
          <Action
            variant="secondary"
            disabled={busy || suggestionBusy || Object.values(publicFields).every((value) => value.trim())}
            onClick={suggestDetails}
          >
            {suggestionBusy ? "Suggesting details…" : "Suggest details"}
          </Action>
        </>
      )}
      {photoAutofill && (
        <div role="status" aria-live="polite">
          {suggestion ? (
            <p>Suggested by AI, please check.</p>
          ) : suggestionMessage ? <p>{suggestionMessage}</p> : null}
        </div>
      )}
      {suggestion && (
        <Action variant="plain" disabled={busy} onClick={rejectSuggestion}>
          Dismiss suggestion
        </Action>
      )}
    </Field>
  )

  return (
    <>
      <Link className="eq-back" href={back}>
        <ArrowLeftIcon size={16} aria-hidden />{" "}
        {report ? "Back to report" : "My reports"}
      </Link>
      <PageHeading
        title={report ? "Edit report" : "Report an item"}
        detail="Share enough to help someone recognize the item."
      />
      <Panel className="eq-form-panel">
        <form
          ref={form}
          className="eq-form eq-form-grid"
          method="post"
          encType="multipart/form-data"
          noValidate
          onSubmit={handleSubmit}
        >
          <input type="hidden" name="id" value={id} />
          {report && (
            <input type="hidden" name="revision" value={report.revision} />
          )}
          <fieldset className="eq-field-wide eq-kind-choice">
            <legend>Report type</legend>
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
                {value === "Lost" ? "I lost something" : "I found something"}
              </label>
            ))}
            {errors.kind && (
              <small className="eq-form-error">{errors.kind}</small>
            )}
          </fieldset>
          {photoAutofill && photoField}
          <Field id="report-title" label="Item name" error={errors.title} wide>
            <Input
              {...fieldA11y("report-title", errors.title)}
              name="title"
              value={publicFields.title}
              onChange={(event) => setPublicFields({ ...publicFields, title: event.currentTarget.value })}
              placeholder="Blue water bottle"
              required
              maxLength={90}
            />
          </Field>
          <Field
            id="report-category"
            label="Category"
            error={errors.categoryId}
          >
            <ChoiceField
              {...fieldA11y("report-category", errors.categoryId)} name="categoryId"
              value={publicFields.categoryId}
              onValueChange={(categoryId) => setPublicFields({ ...publicFields, categoryId })}
              required
              options={taxonomyOptions(categories, report?.categoryId, "Choose a category")}
            />
          </Field>
          <Field
            id="report-zone"
            label="Approximate campus zone"
            error={errors.zoneId}
          >
            <ChoiceField
              {...fieldA11y("report-zone", errors.zoneId)} name="zoneId"
              value={zoneId}
              onValueChange={setZoneId}
              required
              options={taxonomyOptions(zones, report?.zoneId, "Choose a zone")}
            />
          </Field>
          {mapChoices.length > 0 && (
            <div className="eq-field-wide">
              <CampusMap choices={mapChoices} value={zoneId} onChange={setZoneId} disabled={busy} />
            </div>
          )}
          <Field
            id="report-date"
            label="When did it happen?"
            hint="Use Sri Lanka time."
            error={errors.eventAt}
            wide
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
          <Field
            id="report-summary"
            label="Public summary"
            hint="Describe the item in general terms. Keep names, contact details, and identifying marks out of the item name and summary."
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
            label="Private details (optional)"
            hint="Add identifying marks that could help verify a claim."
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
          <div className="eq-field-wide">
            <FormFeedback error={error} />
          </div>
          <div className="eq-form-actions eq-field-wide">
            <Action type="submit" disabled={busy || suggestionBusy}>
              {busy ? "Saving…" : report ? "Save changes" : "Publish report"}
              <ArrowRightIcon size={17} aria-hidden />
            </Action>
            <ActionLink href={back} variant="plain">
              Back
            </ActionLink>
          </div>
        </form>
      </Panel>
    </>
  )
}

export function ReportScreen({
  report,
  notice,
}: {
  report: OwnedReport
  notice?: "saved" | "existing"
}) {
  const router = useRouter()
  const submitting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [complete, setComplete] = useState(false)
  const [error, setError] = useState<ReportError | null>(null)
  const editable = report.status === "Open" && !report.locked
  const matchingState =
    report.status !== "Open" ? "superseded" :
      report.hidden ? "paused" : report.matchingState

  async function changeStatus(status: "Closed" | "Cancelled") {
    if (submitting.current) return

    submitting.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await changeReportStatus(
        report.id,
        String(report.revision),
        status
      )
      if (result.ok) {
        setComplete(true)
        router.refresh()
      } else {
        setError(result.error)
      }
    } catch {
      setError({
        message: "Unable to change the report status. Reload and try again.",
      })
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <>
      <Link className="eq-back" href="/workspace/reports">
        <ArrowLeftIcon size={16} aria-hidden /> My reports
      </Link>
      <PageHeading
        title="Report details"
        action={
          editable && (
            <ActionLink
              href={"/workspace/reports/" + report.id + "/edit"}
              variant="secondary"
            >
              Edit report
            </ActionLink>
          )
        }
      />
      {notice && !complete && (
        <p className="eq-form-success" role="status">
          {notice === "existing"
            ? "This report was already saved. Review the saved details below."
            : "Report saved."}
        </p>
      )}
      <ItemDetails listing={report} />
      <Panel className="eq-detail-panel">
        <div className="eq-section-title">
          <h2>Report status</h2>
          <div className="eq-tags">
            <Status>{report.status}</Status>
            {report.hidden && <Status>Hidden</Status>}
          </div>
        </div>
        {matchingState && (
          <p className="eq-helper">
            AI processing <Status>{matchingLabels[matchingState]}</Status>
          </p>
        )}
        {report.locked && (
          <p className="eq-helper">
            An approved claim is under review. Report changes are paused.
          </p>
        )}
        {(report.details || report.hasPhoto) && (
          <div className="eq-private">
            <h3>Private report details</h3>
            {report.details && <p>{report.details}</p>}
            {report.hasPhoto && (
              <PrivatePhoto key={report.revision} report={report} />
            )}
          </div>
        )}
        <FormFeedback
          error={error}
          complete={complete}
          message="Report status updated."
        />
        {editable && !complete && (
          <div className="eq-form-actions">
            {(["Closed", "Cancelled"] as const).map((status) => (
              <ConfirmAction key={status} className={"eq-action eq-action-" + (status === "Closed" ? "secondary" : "danger")} disabled={busy}
                confirmation={{ title: status === "Closed" ? "Close this report?" : "Cancel this report?", description: "It will leave campus search and stop receiving new match suggestions.", confirmLabel: status === "Closed" ? "Close report" : "Cancel report", destructive: status === "Cancelled" }}
                onConfirm={() => void changeStatus(status)}>
                {status === "Closed" ? "Close report" : "Cancel report"}
              </ConfirmAction>
            ))}
          </div>
        )}
      </Panel>
    </>
  )
}
