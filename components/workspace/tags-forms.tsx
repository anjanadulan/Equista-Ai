"use client"

import { useTranslator } from "@/lib/i18n/client"
import { ChoiceField } from "@/components/ui/choice-field"
import { ConfirmForm } from "@/components/ui/confirm-action"
import { Input, Textarea } from "@/components/ui/text-controls"
import Link from "next/link"
import { useActionState } from "react"
import type { TagActionState } from "@/lib/tags/repository"
import type { TaxonomyItem } from "@/lib/workspace/model"
import { Action, Field, FormActions, FormFeedback, fieldA11y } from "./ui"

type TagAction = (state: TagActionState, data: FormData) => Promise<TagActionState>

function options(items: TaxonomyItem[], placeholder: string) {
  return [
    { value: "", label: placeholder },
    ...items.map(({ id, name }) => ({ value: id, label: name })),
  ]
}

export function NewTagForm({ action, categories }: { action: TagAction; categories: TaxonomyItem[] }) {
  const { t } = useTranslator()
  const [state, submit, pending] = useActionState(action, {})
  return (
    <form action={submit} className="eq-form eq-form-grid">
      <input type="hidden" name="operation" value="create" />
      <Field id="tag-label" label={t("tags.itemLabel")} required hint={t("tags.findersAndCampusSearchCanSeeThis")}>
        <Input
          {...fieldA11y("tag-label", undefined, true)}
          name="label"
          placeholder={t("tags.blueLenovoLaptop")}
          maxLength={90}
          required
        />
      </Field>
      <Field id="tag-category" label={t("tags.category")} required>
        <ChoiceField
          id="tag-category"
          name="categoryId"
          required
          options={options(categories, t("tags.chooseACategory"))}
        />
      </Field>
      <Field id="tag-note" label={t("tags.privateNoteOptional")} wide>
        <Textarea id="tag-note" name="note" maxLength={1200} rows={2} />
      </Field>
      <div className="eq-field-wide">
        <FormFeedback error={state.error ? { message: state.error } : null} />
      </div>
      <FormActions>
        <Action type="submit" disabled={pending || categories.length === 0}>
          {pending ? t("tags.creating") : t("tags.createTag")}
        </Action>
      </FormActions>
    </form>
  )
}

export function ManageTagForm({ action, id }: { action: TagAction; id: string }) {
  const { t } = useTranslator()
  const [state, submit, pending] = useActionState(action, {})
  return (
    <ConfirmForm
      action={submit}
      confirmation={(submitter) =>
        submitter instanceof HTMLButtonElement && submitter.value === "deactivate"
          ? {
              title: t("tags.deactivateThisTag"),
              description: t("tags.deactivateThisTagDescription"),
              confirmLabel: t("tags.deactivate"),
              destructive: true,
            }
          : null
      }
    >
      <input type="hidden" name="id" value={id} />
      <div className="eq-form-actions">
        <Action type="submit" name="operation" value="replace" variant="secondary" disabled={pending}>{t("tags.replace")}</Action>
        <Action type="submit" name="operation" value="deactivate" variant="danger" disabled={pending}>{t("tags.deactivate")}</Action>
      </div>
      <FormFeedback error={state.error ? { message: state.error } : null} />
    </ConfirmForm>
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
      <Field id="tag-find-zone" label={t("tags.campusZone")} required>
        <ChoiceField
          id="tag-find-zone"
          name="zoneId"
          required
          options={options(zones, t("tags.chooseAZone"))}
        />
      </Field>
      <Field id="tag-find-time" label={t("tags.whenYouFoundItSriLankaTime")} required>
        <Input id="tag-find-time" name="eventAt" type="datetime-local" defaultValue={now} required />
      </Field>
      <Field id="tag-find-custody" label={t("tags.whoWillKeepTheItem")} required wide>
        <ChoiceField
          id="tag-find-custody"
          name="custody"
          required
          options={[
            { value: "", label: t("tags.chooseAnOption") },
            { value: "desk", label: t("tags.iMLeavingItWithTheSecurity") },
            { value: "finder", label: t("tags.iMKeepingItUntilClaimed") },
          ]}
        />
      </Field>
      <Field id="tag-find-message" label={t("tags.messageOptional")} hint={t("tags.leaveOutPhoneNumbersAndEmailAddresses")} wide>
        <Textarea name="message" maxLength={1000} rows={3}
          {...fieldA11y("tag-find-message", undefined, true)} />
      </Field>
      <div className="eq-field-wide">
        <FormFeedback error={state.error ? { message: state.error } : null} />
      </div>
      <FormActions>
        <Action type="submit" disabled={pending || zones.length === 0}>
          {pending ? t("tags.submitting") : t("tags.reportFound")}
        </Action>
      </FormActions>
    </form>
  )
}
