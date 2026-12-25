"use client"

import { useTranslator } from "@/lib/i18n/client"
import { validationFeedback } from "@/lib/i18n/feedback"
import { useRouter } from "next/navigation"
import { startTransition, useActionState, useRef, useState, type FormEvent } from "react"
import { logDeskItem, manageDeskLocation, recordDeskEvent } from "@/app/workspace/(workspace)/(custodian)/desk/actions"
import { ArchiveBoxIcon, CaretDownIcon, PencilSimpleIcon } from "@phosphor-icons/react"
import { ChoiceField } from "@/components/ui/choice-field"
import { ConfirmForm } from "@/components/ui/confirm-action"
import { Input, Textarea } from "@/components/ui/text-controls"
import type { WorkflowResult } from "@/lib/claims/model"
import type { DeskLocation } from "@/lib/desk/repository"
import { JINA_EMBEDDING_VERSION } from "@/lib/matching/model"
import type { ReportError } from "@/lib/reports/model"
import { parseReportInput } from "@/lib/reports/validation"
import type { TaxonomyItem } from "@/lib/workspace/model"
import { ReportPhotoField, useReportPhoto } from "./report-form-photo"
import { Action, ChoiceCard, ChoiceGroup, Field, fieldA11y, FormFeedback, Status } from "./ui"
import styles from "./work.module.css"

/** More storage places than this are easier to pick from a searchable list. */
const PLACE_CARDS = 6

function options(items: { id: string; name: string; active: boolean }[], placeholder: string) {
  return [
    { value: "", label: placeholder },
    ...items.filter((item) => item.active).map(({ id, name }) => ({ value: id, label: name })),
  ]
}

export function DeskIntakeForm({
  id, categories, zones, locations, latest, place,
}: {
  id: string
  categories: TaxonomyItem[]
  zones: TaxonomyItem[]
  locations: DeskLocation[]
  /** Now, in campus time. The usual answer, because items arrive soon after they are found. */
  latest: string
  /** Storage place of the item before this one. */
  place?: string
}) {
  const translator = useTranslator()
  const { t } = translator
  const router = useRouter()
  const submitting = useRef(false)
  const photo = useReportPhoto()
  const [error, setError] = useState<{ message: string; fields?: ReportError["fields"] & { locationId?: string } } | null>(null)
  /** Fields changed since the last error. FormFeedback moves the focus for every new error, so `error` itself stays. */
  const [changed, setChanged] = useState<string[]>([])
  const [saved, logItem, pending] = useActionState(async (_: boolean, data: FormData) => {
    try {
      const result = await logDeskItem(data)
      if (result.ok) {
        router.replace("/workspace/desk/items/" + result.id + "?added=1")
        return true
      }
      fail(result.error)
    } catch {
      fail({ message: t("desk.theIntakeCouldNotBeConfirmedCheck") })
    } finally {
      submitting.current = false
    }
    return false
  }, false)
  const errors = error?.fields && Object.fromEntries(
    Object.entries(error.fields).filter(([field]) => !changed.includes(field))
  ) as typeof error.fields
  const busy = pending || saved
  const places = locations.filter((location) => location.active)
  const firstPlace = places.find((location) => location.id === place)?.id ?? (places.length === 1 ? places[0].id : "")

  function fail(next: typeof error) {
    setError(next)
    setChanged([])
  }
  const clearError = (field: string) => setChanged((current) => [...current, field])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || photo.working || submitting.current) return
    const data = new FormData(event.currentTarget)
    submitting.current = true
    const file = await photo.settle()
    if (file) data.set("photo", file)
    if (photo.approved) data.set("photoApproval", JINA_EMBEDDING_VERSION)
    const parsed = parseReportInput(data)
    const noPlace = !data.get("locationId")
    if (file === null || !parsed.ok || noPlace) {
      submitting.current = false
      if (file !== null) fail(validationFeedback(translator, {
        message: "Check the highlighted fields and try again.",
        fields: {
          ...(parsed.ok ? {} : parsed.error.fields),
          ...(noPlace && { locationId: t("errors.validation.chooseAnActiveDeskStorageLocation") }),
        },
      }))
      return
    }
    fail(null)
    startTransition(() => logItem(data))
  }

  return (
    <form className={styles.steps} noValidate onSubmit={submit}
      onChange={(event) => clearError(event.target.name)}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value="Found" />

      <section className={styles.step} aria-labelledby="intake-what">
        <header className={styles.stepHead}><span aria-hidden>{1}</span><h2 id="intake-what">{t("desk.stepWhat")}</h2></header>
        <ReportPhotoField kind="Found" state={photo} error={errors?.photo} disabled={busy} onChange={() => clearError("photo")} />
        {/* The form was read when the button was pressed, so later changes would be lost. */}
        <div className="eq-form-grid" inert={photo.settling}>
          <Field id="desk-title" label={t("desk.itemName")} error={errors?.title} required>
            <Input {...fieldA11y("desk-title", errors?.title)} name="title" required maxLength={90} placeholder={t("desk.itemNameExample")} />
          </Field>
          <Field id="desk-category" label={t("desk.category")} error={errors?.categoryId} required>
            <ChoiceField {...fieldA11y("desk-category", errors?.categoryId)} name="categoryId" required
              onValueChange={() => clearError("categoryId")}
              options={options(categories, t("desk.chooseACategory"))} />
          </Field>
          <Field id="desk-summary" label={t("desk.publicSummary")} error={errors?.summary} required wide
            hint={t("desk.publicSummaryHint")}>
            <Textarea {...fieldA11y("desk-summary", errors?.summary, true)} name="summary" required rows={2} maxLength={240} />
          </Field>
        </div>
      </section>

      <section className={styles.step} aria-labelledby="intake-where" inert={photo.settling}>
        <header className={styles.stepHead}><span aria-hidden>{2}</span><h2 id="intake-where">{t("desk.stepWhere")}</h2></header>
        <div className="eq-form-grid">
          <Field id="desk-zone" label={t("desk.zoneFound")} error={errors?.zoneId} required>
            <ChoiceField {...fieldA11y("desk-zone", errors?.zoneId)} name="zoneId" required
              onValueChange={() => clearError("zoneId")}
              options={options(zones, t("desk.chooseAZone"))} />
          </Field>
          <Field id="desk-event" label={t("desk.whenFound")} hint={t("desk.whenFoundHint")} error={errors?.eventAt} required>
            <Input {...fieldA11y("desk-event", errors?.eventAt, true)} type="datetime-local" name="eventAt" max={latest} defaultValue={latest} required />
          </Field>
        </div>
      </section>

      <section className={styles.step} aria-labelledby="intake-keep" inert={photo.settling}>
        <header className={styles.stepHead}><span aria-hidden>{3}</span><h2 id="intake-keep">{t("desk.stepKeep")}</h2></header>
        {places.length <= PLACE_CARDS ? (
          <ChoiceGroup legend={t("desk.storageLocation")} error={errors?.locationId}>
            {places.map((location) => (
              <ChoiceCard key={location.id} name="locationId" value={location.id} title={location.name} required
                defaultChecked={location.id === firstPlace} />
            ))}
          </ChoiceGroup>
        ) : (
          <Field id="desk-location" label={t("desk.storageLocation")} error={errors?.locationId} required>
            <ChoiceField {...fieldA11y("desk-location", errors?.locationId)} name="locationId" required defaultValue={firstPlace}
              onValueChange={() => clearError("locationId")}
              options={options(places, t("desk.chooseStorage"))} />
          </Field>
        )}
        <details className={styles.more} open={errors?.title || errors?.summary || errors?.details ? true : undefined}>
          <summary>{t("desk.moreForStaff")}<CaretDownIcon className={styles.caret} size={16} aria-hidden /></summary>
          <div className="eq-form-grid">
            <Field id="desk-handed-in" label={t("desk.handedInBy")} hint={t("desk.enterANameOrRoleCustodiansCan")} optional>
              <Input {...fieldA11y("desk-handed-in", undefined, true)} name="handedInBy" maxLength={160} />
            </Field>
            <Field id="desk-details" label={t("desk.staffNote")} hint={t("desk.staffNoteHint")} error={errors?.details} optional>
              <Textarea {...fieldA11y("desk-details", errors?.details, true)} name="details" rows={2} maxLength={1200} />
            </Field>
          </div>
        </details>
      </section>

      <FormFeedback error={errors && !Object.keys(errors).length ? null : error} />
      <div className={styles.submit}>
        <Action type="submit" disabled={busy || photo.settling}>{busy ? t("desk.logging") : t("desk.saveItem")}</Action>
        <p className={styles.note}>{t("desk.saveItemNext")}</p>
      </div>
    </form>
  )
}

export function DeskMoveForm({ id, locations }: { id: string; locations: DeskLocation[] }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(recordDeskEvent, {})
  const [note, setNote] = useState("")
  const errors = result.error?.fields
  return (
    <form className="eq-form" action={action} noValidate>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="event" value="moved" />
      <Field id="desk-destination" label={t("desk.newLocation")} error={errors?.locationId} required>
        <ChoiceField {...fieldA11y("desk-destination", errors?.locationId)} name="locationId"
          required options={options(locations, t("desk.chooseStorage"))} />
      </Field>
      <Field id="desk-move-note" label={t("desk.moveNote")} error={errors?.note} optional>
        <Input {...fieldA11y("desk-move-note", errors?.note)} name="note" maxLength={1200}
          value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>
      <FormFeedback error={result.error ?? null} complete={result.saved} message={t("desk.storageLocationUpdated")} />
      <div className={styles.actions}><Action type="submit" variant="secondary" disabled={pending}>{t("desk.recordMove")}</Action></div>
    </form>
  )
}

export function DeskDisposalForm({ id }: { id: string }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(recordDeskEvent, {})
  const [event, setEvent] = useState("")
  const [note, setNote] = useState("")
  const error = result.error?.fields?.note
  return (
    // An empty reason goes straight to the server, which answers with the translated error.
    <ConfirmForm className="eq-form" action={action} noValidate confirmation={() => note.trim() ? {
      title: event === "donated" ? t("desk.recordDonation") : t("desk.recordDisposal"),
      description: t("desk.thisClosesTheFoundReportAndEnds"),
      confirmLabel: event === "donated" ? t("desk.recordDonation2") : t("desk.recordDisposal2"),
      destructive: true,
    } : null}>
      <input type="hidden" name="id" value={id} />
      <ChoiceGroup legend={t("desk.outcome")} columns={1}>
        {(["donated", "disposed"] as const).map((value) => (
          <ChoiceCard key={value} name="event" value={value} required
            title={t(value === "donated" ? "desk.chooseDonate" : "desk.chooseDispose")}
            checked={event === value} onChange={() => setEvent(value)} />
        ))}
      </ChoiceGroup>
      <Field id="desk-disposal-note" label={t("desk.reason")} error={error}>
        <Textarea {...fieldA11y("desk-disposal-note", error)} name="note" required rows={3} maxLength={1200}
          value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <FormFeedback error={result.error ?? null} />
      <div className={styles.actions}><Action type="submit" variant="danger" disabled={pending || !event}>{t("desk.saveOutcome")}</Action></div>
    </ConfirmForm>
  )
}

export function NewLocationForm({ id }: { id: string }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(manageDeskLocation, {})
  const error = result.error?.fields?.name
  return (
    <form action={action} className={styles.inline} noValidate>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="operation" value="add" />
      <Field id="new-location" label={t("desk.newStorageLocation")} error={error}>
        <Input {...fieldA11y("new-location", error)} name="name" required maxLength={100} placeholder={t("desk.newLocationExample")} />
      </Field>
      <Action type="submit" disabled={pending}>{t("desk.addLocation")}</Action>
      <FormFeedback error={result.error ?? null} complete={result.saved} />
    </form>
  )
}

/** One storage place. Renaming and closing it stay behind the edit button. */
export function LocationRow({ location }: { location: DeskLocation }) {
  const { t } = useTranslator()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(location.name)
  const [result, action, pending] = useActionState(async (state: WorkflowResult, data: FormData) => {
    const result = await manageDeskLocation(state, data)
    if (result.saved) setEditing(false)
    return result
  }, {})
  const error = result.error?.fields?.name
  const field = "desk-location-" + location.id
  return (
    <li className={styles.row}>
      <span className={styles.icon} aria-hidden><ArchiveBoxIcon size={22} weight="duotone" /></span>
      <span className={styles.rowCopy}><strong>{location.name}</strong></span>
      {location.active ? (
        <Action variant="plain" aria-expanded={editing} aria-label={t("desk.editPlace", { name: location.name })} onClick={() => setEditing(!editing)}>
          <PencilSimpleIcon size={18} aria-hidden />{t("desk.edit")}
        </Action>
      ) : <Status translate={false}>{t("desk.notUsed")}</Status>}
      {editing && (
        <ConfirmForm className={`eq-form ${styles.wide}`} action={action}
          confirmation={(submitter) => submitter?.getAttribute("value") === "retire" ? {
            title: t("desk.retireThisLocation"),
            description: t("desk.existingItemsStayInTheLocationUntil"),
            confirmLabel: t("desk.retireLocation"),
            destructive: true,
          } : null}>
          <input type="hidden" name="id" value={location.id} />
          <Field id={field} label={t("desk.storageName")} error={error}>
            <Input {...fieldA11y(field, error)} name="name" required maxLength={100}
              value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <FormFeedback error={result.error ?? null} />
          <div className={styles.actions}>
            <Action type="submit" name="operation" value="rename" disabled={pending || !name.trim() || name === location.name}>{t("desk.saveName")}</Action>
            <Action type="submit" name="operation" value="retire" variant="danger" formNoValidate disabled={pending}>{t("desk.retireLocation")}</Action>
          </div>
        </ConfirmForm>
      )}
    </li>
  )
}
