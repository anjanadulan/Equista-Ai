"use client"

import { useTranslator } from "@/lib/i18n/client"
import Link from "next/link"
import { useActionState } from "react"
import type { TagActionState } from "@/lib/tags/repository"
import type { TaxonomyItem } from "@/lib/workspace/model"
import { Action, Field, FormFeedback, fieldA11y } from "./ui"

type TagAction = (state: TagActionState, data: FormData) => Promise<TagActionState>

export function NewTagForm({ action, categories }: { action: TagAction; categories: TaxonomyItem[] }) {
  const { t } = useTranslator()
  const [state, submit, pending] = useActionState(action, {})
  return (
    <form action={submit} className="eq-form eq-form-grid">
      <input type="hidden" name="operation" value="create" />
      <Field id="tag-label" label={t("tags.itemLabel")} hint={t("tags.findersAndCampusSearchCanSeeThis")}>
        <input name="label" placeholder={t("tags.blueLenovoLaptop")} maxLength={90} required
          {...fieldA11y("tag-label", undefined, true)} />
      </Field>
      <Field id="tag-category" label={t("tags.category")}>
        <select id="tag-category" name="categoryId" defaultValue="" required>
          <option value="" disabled>{t("tags.chooseACategory")}</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
      </Field>
      <Field id="tag-note" label={t("tags.privateNoteOptional")} wide>
        <textarea id="tag-note" name="note" maxLength={1200} rows={2} />
      </Field>
      <div className="eq-field-wide">
        <FormFeedback error={state.error ? { message: state.error } : null} />
        <Action type="submit" disabled={pending || categories.length === 0}>
          {pending ? t("tags.creating") : t("tags.createTag")}
        </Action>
      </div>
    </form>
  )
}

export function ManageTagForm({ action, id }: { action: TagAction; id: string }) {
  const { t } = useTranslator()
  const [state, submit, pending] = useActionState(action, {})
  return (
    <form action={submit}>
      <input type="hidden" name="id" value={id} />
      <div className="eq-form-actions">
        <Action type="submit" name="operation" value="replace" variant="secondary" disabled={pending}>{t("tags.replace")}</Action>
        <Action type="submit" name="operation" value="deactivate" variant="danger" disabled={pending}>{t("tags.deactivate")}</Action>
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
  const { t } = useTranslator()
  const [state, submit, pending] = useActionState(action, {})
  if (state.saved) {
    return (
      <div role="status">
        <p>{t("tags.thankYouThisTaggedItemHasBeen")}</p>
        {state.reportId && (
          <Link className="eq-text-link" href={"/workspace/reports/" + state.reportId}>{t("tags.viewYourReport")}</Link>
        )}
      </div>
    )
  }
  return (
    <form action={submit} className="eq-form eq-form-grid">
      <Field id="tag-find-zone" label={t("tags.campusZone")}>
        <select id="tag-find-zone" name="zoneId" defaultValue="" required>
          <option value="" disabled>{t("tags.chooseAZone")}</option>
          {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
        </select>
      </Field>
      <Field id="tag-find-time" label={t("tags.whenYouFoundItSriLankaTime")}>
        <input id="tag-find-time" name="eventAt" type="datetime-local" defaultValue={now} required />
      </Field>
      <Field id="tag-find-custody" label={t("tags.whoWillKeepTheItem")} wide>
        <select id="tag-find-custody" name="custody" defaultValue="" required>
          <option value="" disabled>{t("tags.chooseAnOption")}</option>
          <option value="desk">{t("tags.iMLeavingItWithTheSecurity")}</option>
          <option value="finder">{t("tags.iMKeepingItUntilClaimed")}</option>
        </select>
      </Field>
      <Field id="tag-find-message" label={t("tags.messageOptional")} hint={t("tags.leaveOutPhoneNumbersAndEmailAddresses")} wide>
        <textarea name="message" maxLength={1000} rows={3}
          {...fieldA11y("tag-find-message", undefined, true)} />
      </Field>
      <div className="eq-field-wide">
        <FormFeedback error={state.error ? { message: state.error } : null} />
        <Action type="submit" disabled={pending || zones.length === 0}>
          {pending ? t("tags.submitting") : t("tags.reportFound")}
        </Action>
      </div>
    </form>
  )
}
