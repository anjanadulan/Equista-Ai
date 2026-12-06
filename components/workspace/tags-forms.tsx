"use client"

import Link from "next/link"
import { useActionState } from "react"
import type { TagActionState } from "@/lib/tags/repository"
import type { TaxonomyItem } from "@/lib/workspace/model"
import { Action, Field, FormFeedback, fieldA11y } from "./ui"

type TagAction = (state: TagActionState, data: FormData) => Promise<TagActionState>

export function NewTagForm({ action, categories }: { action: TagAction; categories: TaxonomyItem[] }) {
  const [state, submit, pending] = useActionState(action, {})
  return (
    <form action={submit} className="eq-form eq-form-grid">
      <input type="hidden" name="operation" value="create" />
      <Field id="tag-label" label="Item label" hint="Finders and campus search can see this label.">
        <input name="label" placeholder="Blue Lenovo laptop" maxLength={90} required
          {...fieldA11y("tag-label", undefined, true)} />
      </Field>
      <Field id="tag-category" label="Category">
        <select id="tag-category" name="categoryId" defaultValue="" required>
          <option value="" disabled>Choose a category</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
      </Field>
      <Field id="tag-note" label="Private note (optional)" wide>
        <textarea id="tag-note" name="note" maxLength={1200} rows={2} />
      </Field>
      <div className="eq-field-wide">
        <FormFeedback error={state.error ? { message: state.error } : null} />
        <Action type="submit" disabled={pending || categories.length === 0}>
          {pending ? "Creating…" : "Create tag"}
        </Action>
      </div>
    </form>
  )
}

export function ManageTagForm({ action, id }: { action: TagAction; id: string }) {
  const [state, submit, pending] = useActionState(action, {})
  return (
    <form action={submit}>
      <input type="hidden" name="id" value={id} />
      <div className="eq-form-actions">
        <Action type="submit" name="operation" value="replace" variant="secondary" disabled={pending}>Replace</Action>
        <Action type="submit" name="operation" value="deactivate" variant="danger" disabled={pending}>Deactivate</Action>
      </div>
      <FormFeedback error={state.error ? { message: state.error } : null} />
    </form>
  )
}

export function TagFindingForm({ action, zones, now }: {
  action: TagAction
  zones: TaxonomyItem[]
  now: string
}) {
  const [state, submit, pending] = useActionState(action, {})
  if (state.saved) {
    return (
      <div role="status">
        <p>Thank you. This tagged item has been reported found.</p>
        {state.reportId && (
          <Link className="eq-text-link" href={"/workspace/reports/" + state.reportId}>View your report</Link>
        )}
      </div>
    )
  }
  return (
    <form action={submit} className="eq-form eq-form-grid">
      <Field id="tag-find-zone" label="Campus zone">
        <select id="tag-find-zone" name="zoneId" defaultValue="" required>
          <option value="" disabled>Choose a zone</option>
          {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
        </select>
      </Field>
      <Field id="tag-find-time" label="When you found it (Sri Lanka time)">
        <input id="tag-find-time" name="eventAt" type="datetime-local" defaultValue={now} required />
      </Field>
      <Field id="tag-find-custody" label="Who will keep the item?" wide>
        <select id="tag-find-custody" name="custody" defaultValue="" required>
          <option value="" disabled>Choose an option</option>
          <option value="desk">I’m leaving it with the security desk</option>
          <option value="finder">I’m keeping it until claimed</option>
        </select>
      </Field>
      <Field id="tag-find-message" label="Message (optional)" hint="Leave out phone numbers and email addresses." wide>
        <textarea name="message" maxLength={1000} rows={3}
          {...fieldA11y("tag-find-message", undefined, true)} />
      </Field>
      <div className="eq-field-wide">
        <FormFeedback error={state.error ? { message: state.error } : null} />
        <Action type="submit" disabled={pending || zones.length === 0}>
          {pending ? "Submitting…" : "Report found"}
        </Action>
      </div>
    </form>
  )
}
