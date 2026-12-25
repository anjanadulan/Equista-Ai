"use client"

import { useTranslator } from "@/lib/i18n/client"
import { ChoiceField } from "@/components/ui/choice-field"
import { ConfirmForm } from "@/components/ui/confirm-action"
import { Input, Textarea } from "@/components/ui/text-controls"
import { startTransition, useActionState } from "react"
import type { TagActionState } from "@/lib/tags/repository"
import type { TaxonomyItem } from "@/lib/workspace/model"
import { Action, Field, FormActions, FormFeedback, fieldA11y } from "./ui"
import work from "./work.module.css"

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
  const labelError = state.onLabel ? state.error : undefined
  return (
    <form
      className="eq-form eq-form-grid"
      // With `action` React would empty the form after an error.
      onSubmit={(event) => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        startTransition(() => submit(data))
      }}
    >
      <input type="hidden" name="operation" value="create" />
      <Field id="tag-label" label={t("tags.itemLabel")} required hint={t("tags.findersAndCampusSearchCanSeeThis")} error={labelError}>
        <Input
          {...fieldA11y("tag-label", labelError, true)}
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
      <Field id="tag-note" label={t("tags.privateNoteOptional")} hint={t("tags.privateNoteHint")} optional wide>
        <Textarea {...fieldA11y("tag-note", undefined, true)} name="note" maxLength={1200} rows={2} />
      </Field>
      <div className="eq-field-wide">
        <FormFeedback error={state.error ? {
          message: labelError ? t("errors.validation.checkTheHighlightedFieldAndTryAgain") : state.error,
        } : null} />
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
      <p className={work.note}>{t("tags.moreDetail")}</p>
      <div className={work.actions}>
        <Action type="submit" name="operation" value="replace" variant="secondary" disabled={pending}>{t("tags.replace")}</Action>
        <Action type="submit" name="operation" value="deactivate" variant="danger" disabled={pending}>{t("tags.deactivate")}</Action>
      </div>
      <FormFeedback error={state.error ? { message: state.error } : null} />
    </ConfirmForm>
  )
}
