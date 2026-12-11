"use client"

import { useTranslator } from "@/lib/i18n/client"
import { useRouter } from "next/navigation"
import { startTransition, useActionState, useRef, useState, type FormEvent } from "react"
import { logDeskItem, manageDeskLocation, recordDeskEvent } from "@/app/workspace/(workspace)/(custodian)/desk/actions"
import { ArchiveBoxIcon } from "@phosphor-icons/react"
import { FileDrop } from "@/components/ui/file-drop"
import { ChoiceField } from "@/components/ui/choice-field"
import { ConfirmForm } from "@/components/ui/confirm-action"
import { Input, Textarea } from "@/components/ui/text-controls"
import type { DeskLocation } from "@/lib/desk/repository"
import { JINA_EMBEDDING_VERSION } from "@/lib/matching/model"
import { PHOTO_TYPES, type ReportError } from "@/lib/reports/model"
import type { TaxonomyItem } from "@/lib/workspace/model"
import { Action, Field, fieldA11y, FormActions, FormFeedback, FormHeader, FormSection, Panel } from "./ui"

function options(items: TaxonomyItem[], placeholder: string) {
  return [
    { value: "", label: placeholder },
    ...items.filter((item) => item.active).map(({ id, name }) => ({ value: id, label: name })),
  ]
}

export function DeskIntakeForm({
  id, categories, zones, locations, latest,
}: {
  id: string
  categories: TaxonomyItem[]
  zones: TaxonomyItem[]
  locations: DeskLocation[]
  latest: string
}) {
  const { t } = useTranslator()
  const router = useRouter()
  const submitting = useRef(false)
  const [result, logItem, pending] = useActionState(async (
    _: { saved?: boolean; error?: ReportError },
    data: FormData
  ): Promise<{ saved?: boolean; error?: ReportError }> => {
    try {
      const result = await logDeskItem(data)
      if (result.ok) {
        router.replace("/workspace/desk/items/" + result.id)
        return { saved: true }
      }
      return { error: result.error }
    } catch {
      return { error: { message: t("desk.theIntakeCouldNotBeConfirmedCheck") } }
    } finally {
      submitting.current = false
    }
  }, {})
  const error = pending ? null : result.error ?? null
  const errors = error?.fields
  const busy = pending || result.saved

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || submitting.current) return
    const data = new FormData(event.currentTarget)
    submitting.current = true
    startTransition(() => logItem(data))
  }

  return (
    <Panel className="eq-form-panel">
      <FormHeader title={t("desk.itemDetails")} description={t("desk.describeTheItemWithoutContactDetailsOr")} icon={<ArchiveBoxIcon size={22} />} />
      <form className="eq-form" onSubmit={submit}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="kind" value="Found" />
        <FormSection title={t("forms.description")}>
          <Field id="desk-title" label={t("desk.itemName")} error={errors?.title} required>
            <Input {...fieldA11y("desk-title", errors?.title)} name="title" required maxLength={90} />
          </Field>
          <Field id="desk-category" label={t("desk.category")} error={errors?.categoryId} required>
            <ChoiceField {...fieldA11y("desk-category", errors?.categoryId)} name="categoryId" required
              options={options(categories, t("desk.chooseACategory"))} />
          </Field>
          <Field id="desk-summary" label={t("desk.publicSummary")} error={errors?.summary} required wide
            hint={t("desk.describeTheItemWithoutContactDetailsOr")}>
            <Textarea {...fieldA11y("desk-summary", errors?.summary, true)} name="summary" required rows={3} maxLength={240} />
          </Field>
          <Field id="desk-details" label={t("desk.privateDetailsOptional")} error={errors?.details} wide>
            <Textarea {...fieldA11y("desk-details", errors?.details)} name="details" rows={3} maxLength={1200} />
          </Field>
        </FormSection>
        <FormSection title={t("forms.whenAndWhere")}>
          <Field id="desk-zone" label={t("desk.zoneFound")} error={errors?.zoneId} required>
            <ChoiceField {...fieldA11y("desk-zone", errors?.zoneId)} name="zoneId" required
              options={options(zones, t("desk.chooseAZone"))} />
          </Field>
          <Field id="desk-event" label={t("desk.dateAndTimeFoundSriLanka")} error={errors?.eventAt} required>
            <Input {...fieldA11y("desk-event", errors?.eventAt)} type="datetime-local" name="eventAt" max={latest} required />
          </Field>
        </FormSection>
        <FormSection title={t("desk.deskStorage")}>
          <Field id="desk-location" label={t("desk.storageLocation")} required>
            <ChoiceField id="desk-location" name="locationId" required options={options(locations, t("desk.chooseStorage"))} />
          </Field>
          <Field id="desk-handed-in" label={t("desk.handedInByOptional")}
            hint={t("desk.enterANameOrRoleCustodiansCan")}>
            <Input {...fieldA11y("desk-handed-in", undefined, true)} name="handedInBy" maxLength={160} />
          </Field>
        </FormSection>
        <FormSection title={t("reports.privateReportPhoto")}>
          <Field id="desk-photo" label={t("desk.itemPhotoOptional")} wide
            hint={t("desk.jpegPngOrWebpUpTo4")} error={errors?.photo}>
            <FileDrop {...fieldA11y("desk-photo", errors?.photo, true)} name="photo" accept={PHOTO_TYPES.join(",")} />
          </Field>
          <label className="eq-claim-verification eq-field-wide">
            <input type="checkbox" name="photoApproval" value={JINA_EMBEDDING_VERSION} />
            {t("desk.allowThePhotoToBeSentTo")}
          </label>
        </FormSection>
        <FormFeedback error={error} />
        <FormActions>
          <Action type="submit" disabled={busy}>{busy ? t("desk.logging") : t("desk.logFoundItem")}</Action>
        </FormActions>
      </form>
    </Panel>
  )
}

export function DeskMoveForm({ id, locations }: { id: string; locations: DeskLocation[] }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(recordDeskEvent, {})
  const errors = result.error?.fields
  return (
    <Panel className="eq-form-panel">
      <FormHeader title={t("desk.moveItem")} description={t("forms.moveDescription")} />
      <form className="eq-form" action={action}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="event" value="moved" />
        <Field id="desk-destination" label={t("desk.newLocation")} error={errors?.locationId}>
          <ChoiceField {...fieldA11y("desk-destination", errors?.locationId)} name="locationId"
            required options={options(locations, t("desk.chooseStorage"))} />
        </Field>
        <Field id="desk-move-note" label={t("desk.moveNoteOptional")} error={errors?.note}>
          <Textarea {...fieldA11y("desk-move-note", errors?.note)} name="note" rows={2} maxLength={1200} />
        </Field>
        <FormFeedback error={result.error ?? null} complete={result.saved} message={t("desk.storageLocationUpdated")} />
        <FormActions><Action type="submit" disabled={pending}>{t("desk.recordMove")}</Action></FormActions>
      </form>
    </Panel>
  )
}

export function DeskDisposalForm({ id }: { id: string }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(recordDeskEvent, {})
  const [event, setEvent] = useState("")
  const [note, setNote] = useState("")
  const error = result.error?.fields?.note
  return (
    <Panel className="eq-form-panel">
      <FormHeader title={t("desk.recordDisposalOrDonation")} description={t("desk.thisClosesTheFoundReportAndEnds")} />
      <ConfirmForm className="eq-form" action={action} confirmation={{
        title: event === "donated" ? t("desk.recordDonation") : t("desk.recordDisposal"),
        description: t("desk.thisClosesTheFoundReportAndEnds"),
        confirmLabel: event === "donated" ? t("desk.recordDonation2") : t("desk.recordDisposal2"),
        destructive: true,
      }}>
        <input type="hidden" name="id" value={id} />
        <Field id="desk-disposal-event" label={t("desk.outcome")}>
          <ChoiceField id="desk-disposal-event" name="event" value={event} onValueChange={setEvent} required
            options={[{ value: "", label: t("desk.chooseAnOutcome") }, { value: "disposed", label: t("desk.disposed") }, { value: "donated", label: t("desk.donated") }]} />
        </Field>
        <Field id="desk-disposal-note" label={t("desk.reason")} error={error}>
          <Textarea {...fieldA11y("desk-disposal-note", error)} name="note" required rows={3} maxLength={1200}
            value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <FormFeedback error={result.error ?? null} />
        <FormActions><Action type="submit" variant="danger" disabled={pending || !event}>{t("desk.saveOutcome")}</Action></FormActions>
      </ConfirmForm>
    </Panel>
  )
}

export function DeskLocationForm({ id, initialName }: { id: string; initialName?: string }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(manageDeskLocation, {})
  const [name, setName] = useState(initialName ?? "")
  const error = result.error?.fields?.name
  const field = "desk-location-" + id
  return (
    <ConfirmForm className="eq-form" action={action}
      confirmation={(submitter) => submitter?.getAttribute("value") === "retire" ? {
        title: t("desk.retireThisLocation"),
        description: t("desk.existingItemsStayInTheLocationUntil"),
        confirmLabel: t("desk.retireLocation"),
        destructive: true,
      } : null}>
      <input type="hidden" name="id" value={id} />
      <Field id={field} label={initialName ? t("desk.storageName") : t("desk.newStorageLocation")} error={error}>
        <Input {...fieldA11y(field, error)} name="name" required maxLength={100}
          value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      <FormFeedback error={result.error ?? null} complete={result.saved} />
      <FormActions>
        <Action type="submit" name="operation" value={initialName ? "rename" : "add"} disabled={pending}>
          {initialName ? t("desk.saveName") : t("desk.addLocation")}
        </Action>
        {initialName && (
          <Action type="submit" name="operation" value="retire" variant="secondary" formNoValidate disabled={pending}>
            {t("desk.retire")}
          </Action>
        )}
      </FormActions>
    </ConfirmForm>
  )
}
