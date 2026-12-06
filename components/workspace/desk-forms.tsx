"use client"

import { useRouter } from "next/navigation"
import { useActionState, useRef, useState, type FormEvent } from "react"
import { logDeskItem, manageDeskLocation, recordDeskEvent } from "@/app/workspace/(workspace)/(custodian)/desk/actions"
import { ChoiceField } from "@/components/ui/choice-field"
import { ConfirmForm } from "@/components/ui/confirm-action"
import { Input, Textarea } from "@/components/ui/text-controls"
import type { DeskLocation } from "@/lib/desk/repository"
import { JINA_EMBEDDING_VERSION } from "@/lib/matching/model"
import { PHOTO_TYPES, type ReportError } from "@/lib/reports/model"
import type { TaxonomyItem } from "@/lib/workspace/model"
import { Action, Field, fieldA11y, FormFeedback, Panel } from "./ui"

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
  const router = useRouter()
  const submitting = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ReportError | null>(null)
  const errors = error?.fields

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    const data = new FormData(event.currentTarget)
    submitting.current = true
    setPending(true)
    setError(null)
    try {
      const result = await logDeskItem(data)
      if (result.ok) {
        router.replace("/workspace/desk/items/" + result.id)
        return
      }
      setError(result.error)
    } catch {
      setError({ message: "The intake could not be confirmed. Check Desk before retrying." })
    }
    submitting.current = false
    setPending(false)
  }

  return (
    <Panel className="eq-form-panel">
      <form className="eq-form eq-form-grid" onSubmit={submit}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="kind" value="Found" />
        <Field id="desk-title" label="Item name" error={errors?.title} wide>
          <Input {...fieldA11y("desk-title", errors?.title)} name="title" required maxLength={90} />
        </Field>
        <Field id="desk-summary" label="Public summary" error={errors?.summary} wide
          hint="Describe the item without contact details or distinctive ownership clues.">
          <Textarea {...fieldA11y("desk-summary", errors?.summary, true)} name="summary" required rows={3} maxLength={240} />
        </Field>
        <Field id="desk-details" label="Private details (optional)" error={errors?.details} wide>
          <Textarea {...fieldA11y("desk-details", errors?.details)} name="details" rows={3} maxLength={1200} />
        </Field>
        <Field id="desk-category" label="Category" error={errors?.categoryId}>
          <ChoiceField {...fieldA11y("desk-category", errors?.categoryId)} name="categoryId" required
            options={options(categories, "Choose a category")} />
        </Field>
        <Field id="desk-zone" label="Zone found" error={errors?.zoneId}>
          <ChoiceField {...fieldA11y("desk-zone", errors?.zoneId)} name="zoneId" required
            options={options(zones, "Choose a zone")} />
        </Field>
        <Field id="desk-event" label="Date and time found (Sri Lanka)" error={errors?.eventAt}>
          <Input {...fieldA11y("desk-event", errors?.eventAt)} type="datetime-local" name="eventAt" max={latest} required />
        </Field>
        <Field id="desk-location" label="Storage location">
          <ChoiceField id="desk-location" name="locationId" required options={options(locations, "Choose storage")} />
        </Field>
        <Field id="desk-handed-in" label="Handed in by (optional)" wide
          hint="Enter a name or role. Custodians can see this field.">
          <Input {...fieldA11y("desk-handed-in", undefined, true)} name="handedInBy" maxLength={160} />
        </Field>
        <Field id="desk-photo" label="Item photo (optional)" wide
          hint="JPEG, PNG, or WebP up to 4 MiB." error={errors?.photo}>
          <input {...fieldA11y("desk-photo", errors?.photo, true)} name="photo" type="file" accept={PHOTO_TYPES.join(",")} />
        </Field>
        <label className="eq-claim-verification eq-field-wide">
          <input type="checkbox" name="photoApproval" value={JINA_EMBEDDING_VERSION} />
          Allow the photo to be sent to the matching service. Use a photo of the item alone.
        </label>
        <div className="eq-field-wide"><FormFeedback error={error} /></div>
        <div className="eq-field-wide">
          <Action type="submit" disabled={pending}>{pending ? "Logging…" : "Log found item"}</Action>
        </div>
      </form>
    </Panel>
  )
}

export function DeskMoveForm({ id, locations }: { id: string; locations: DeskLocation[] }) {
  const [result, action, pending] = useActionState(recordDeskEvent, {})
  const errors = result.error?.fields
  return (
    <Panel className="eq-form-panel">
      <h2>Move item</h2>
      <form className="eq-form" action={action}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="event" value="moved" />
        <Field id="desk-destination" label="New location" error={errors?.locationId}>
          <ChoiceField {...fieldA11y("desk-destination", errors?.locationId)} name="locationId"
            required options={options(locations, "Choose storage")} />
        </Field>
        <Field id="desk-move-note" label="Move note (optional)" error={errors?.note}>
          <Textarea {...fieldA11y("desk-move-note", errors?.note)} name="note" rows={2} maxLength={1200} />
        </Field>
        <FormFeedback error={result.error ?? null} complete={result.saved} message="Storage location updated." />
        <Action type="submit" disabled={pending}>Record move</Action>
      </form>
    </Panel>
  )
}

export function DeskDisposalForm({ id }: { id: string }) {
  const [result, action, pending] = useActionState(recordDeskEvent, {})
  const [event, setEvent] = useState("")
  const [note, setNote] = useState("")
  const error = result.error?.fields?.note
  return (
    <Panel className="eq-form-panel">
      <h2>Record disposal or donation</h2>
      <ConfirmForm className="eq-form" action={action} confirmation={{
        title: event === "donated" ? "Record donation?" : "Record disposal?",
        description: "This closes the found report and ends desk custody.",
        confirmLabel: event === "donated" ? "Record donation" : "Record disposal",
        destructive: true,
      }}>
        <input type="hidden" name="id" value={id} />
        <Field id="desk-disposal-event" label="Outcome">
          <ChoiceField id="desk-disposal-event" name="event" value={event} onValueChange={setEvent} required
            options={[{ value: "", label: "Choose an outcome" }, { value: "disposed", label: "Disposed" }, { value: "donated", label: "Donated" }]} />
        </Field>
        <Field id="desk-disposal-note" label="Reason" error={error}>
          <Textarea {...fieldA11y("desk-disposal-note", error)} name="note" required rows={3} maxLength={1200}
            value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <FormFeedback error={result.error ?? null} />
        <Action type="submit" variant="danger" disabled={pending || !event}>Save outcome</Action>
      </ConfirmForm>
    </Panel>
  )
}

export function DeskLocationForm({ id, initialName }: { id: string; initialName?: string }) {
  const [result, action, pending] = useActionState(manageDeskLocation, {})
  const [name, setName] = useState(initialName ?? "")
  const error = result.error?.fields?.name
  const field = "desk-location-" + id
  return (
    <ConfirmForm className="eq-form" action={action}
      confirmation={(submitter) => submitter?.getAttribute("value") === "retire" ? {
        title: "Retire this location?",
        description: "Existing items stay in the location until they are moved or released.",
        confirmLabel: "Retire location",
        destructive: true,
      } : null}>
      <input type="hidden" name="id" value={id} />
      <Field id={field} label={initialName ? "Storage name" : "New storage location"} error={error}>
        <Input {...fieldA11y(field, error)} name="name" required maxLength={100}
          value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      <FormFeedback error={result.error ?? null} complete={result.saved} />
      <div className="eq-form-actions">
        <Action type="submit" name="operation" value={initialName ? "rename" : "add"} disabled={pending}>
          {initialName ? "Save name" : "Add location"}
        </Action>
        {initialName && (
          <Action type="submit" name="operation" value="retire" variant="secondary" formNoValidate disabled={pending}>
            Retire
          </Action>
        )}
      </div>
    </ConfirmForm>
  )
}
