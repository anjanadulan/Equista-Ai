"use client"

import { displayValue } from "@/lib/i18n/labels"
import { useTranslator } from "@/lib/i18n/client"
import { useActionState, useState } from "react"
import {
  assignStaffRole,
  manageTaxonomy,
  moderateReport,
} from "@/app/workspace/(workspace)/staff-actions"
import type { WorkflowResult } from "@/lib/claims/model"
import type { Role, Taxonomy, TaxonomyItem } from "@/lib/workspace/model"
import type { StaffAccount } from "@/lib/staff/repository"
import { Input } from "@/components/ui/text-controls"
import { ChoiceField } from "@/components/ui/choice-field"
import { ConfirmForm } from "@/components/ui/confirm-action"
import { useToast } from "@/components/ui/toast"
import { Action, Field, fieldA11y, FormActions, FormFeedback, FormHeader } from "./ui"

export function ModerationForm({
  id,
  hidden,
  revision,
}: {
  id: string
  hidden: boolean
  revision: number
}) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(moderateReport, {})
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const label = hidden ? t("labels.restoreListing") : t("labels.hideListing")
  const reasonId = "moderation-" + id
  const error = result.error?.fields?.reason
  return (
    <div>
      <Action
        variant="secondary"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? t("admin.cancel") : label}
      </Action>
      {open && (
        <ConfirmForm
          className="eq-form eq-form-panel eq-inline-panel"
          action={action}
          confirmation={{
            title: hidden ? t("admin.restoreThisListing") : t("admin.hideThisListing"),
            description: hidden
              ? t("admin.thisListingWillBeVisibleInCampus")
              : t("admin.thisListingWillBeRemovedFromCampus"),
            confirmLabel: label,
            destructive: !hidden,
          }}
        >
          <FormHeader title={label} description={hidden ? t("admin.thisListingWillBeVisibleInCampus") : t("admin.thisListingWillBeRemovedFromCampus")} />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="revision" value={revision} />
          <input
            type="hidden"
            name="hidden"
            value={hidden ? "restore" : "hide"}
          />
          <Field id={reasonId} label={hidden ? t("admin.restoreReason") : t("admin.hideReason")} error={error}>
            <Input
              {...fieldA11y(reasonId, error)}
              name="reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={320}
              required
            />
          </Field>
          <FormFeedback error={result.error ?? null} complete={result.saved} />
          <FormActions><Action type="submit" disabled={pending}>
            {pending ? t("admin.saving") : label}
          </Action></FormActions>
        </ConfirmForm>
      )}
    </div>
  )
}

export function StaffRoleForm({ account }: { account: StaffAccount }) {
  const translator = useTranslator()
  const { locale, t } = translator
  const [result, action, pending] = useActionState(assignStaffRole, {})
  const [role, setRole] = useState(account.role)
  const id = "staff-role-" + account.id
  return (
    <ConfirmForm
      className="eq-management-form"
      action={action}
      confirmation={{
        title: t("admin.changeThisCampusRole"),
        description: t("admin.roleChange", {
          name: account.name,
          newRole: displayValue(translator, role).toLocaleLowerCase(locale),
          oldRole: displayValue(translator, account.role).toLocaleLowerCase(locale),
        }),
        confirmLabel: t("admin.changeRole"),
      }}
    >
      <input type="hidden" name="target" value={account.id} />
      <input type="hidden" name="revision" value={account.roleRevision} />
      <label htmlFor={id} className="eq-sr-only">
        {t("admin.roleForAccount", { name: account.name })}
      </label>
      <ChoiceField
        id={id}
        name="role"
        value={role}
        onValueChange={(value) => setRole(value as Role)}
        options={["Reporter", "Custodian", "Administrator"].map((value) => ({
          value,
          label: displayValue(translator, value),
        }))}
      />
      <Action
        type="submit"
        variant="secondary"
        disabled={pending || role === account.role}
      >
        {pending ? t("admin.saving") : t("admin.saveRole")}
      </Action>
      <FormFeedback error={result.error ?? null} complete={result.saved} />
    </ConfirmForm>
  )
}

export function TaxonomyNameForm({
  taxonomy,
  id,
  item,
  onCancel,
}: {
  taxonomy: Taxonomy
  id: string
  item?: TaxonomyItem
  onCancel?: () => void
}) {
  const { t } = useTranslator()
  const [name, setName] = useState(item?.name ?? "")
  const [result, action, pending] = useActionState(
    async (state: WorkflowResult, data: FormData) => {
      const result = await manageTaxonomy(state, data)
      if (result.saved && !item) setName("")
      return result
    },
    {}
  )
  const type = taxonomy === "categories" ? "category" : "campus zone"
  const fieldId = "taxonomy-" + id
  const error = result.error?.fields?.name
  return (
    <form className="eq-form eq-inline-form" action={action}>
      <input type="hidden" name="kind" value={taxonomy} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="command" value={item ? "rename" : "create"} />
      <Field
        id={fieldId}
        label={
          item
            ? t("admin.newName")
            : type === "category"
              ? t("admin.categoryName")
              : t("admin.zoneName")
        }
        error={error}
      >
        <Input
          {...fieldA11y(fieldId, error)}
          name="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={45}
          required
        />
      </Field>
      <Action type="submit" disabled={pending}>
        {pending ? t("admin.saving") : item ? t("admin.saveName") : type === "category" ? t("admin.addCategory") : t("admin.addCampusZone")}
      </Action>
      {onCancel && (
        <Action variant="plain" onClick={onCancel}>
          {t("admin.cancel")}
        </Action>
      )}
      <FormFeedback error={result.error ?? null} complete={result.saved} />
    </form>
  )
}

export function TaxonomyItemForms({
  taxonomy,
  item,
}: {
  taxonomy: Taxonomy
  item: TaxonomyItem
}) {
  const { t } = useTranslator()
  const toast = useToast()
  const [renaming, setRenaming] = useState(false)
  const [result, action, pending] = useActionState(async (state: WorkflowResult, data: FormData) => {
    try {
      const result = await manageTaxonomy(state, data)
      if (result.saved) toast({ message: "toast.optionRetired" })
      return result
    } catch {
      toast({ message: "toast.retireFailed", tone: "error" })
      return {}
    }
  }, {})
  if (renaming) {
    return (
      <TaxonomyNameForm
        taxonomy={taxonomy}
        id={item.id}
        item={item}
        onCancel={() => setRenaming(false)}
      />
    )
  }
  return (
    <div className="eq-tags">
      <Action variant="secondary" disabled={pending} onClick={() => setRenaming(true)}>
        {t("admin.rename")}
      </Action>
      {item.active && (
        <ConfirmForm
          action={action}
          confirmation={{
            title: t("admin.retireNamedOption", { name: item.name }),
            description:
              t("admin.newReportsCanNoLongerSelectThis"),
            confirmLabel: t("admin.retireOption"),
            destructive: true,
          }}
        >
          <input type="hidden" name="kind" value={taxonomy} />
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="command" value="retire" />
          <Action type="submit" variant="danger" disabled={pending}>
            {pending ? t("admin.retiring") : t("admin.retire2")}
          </Action>
          <FormFeedback error={result.error ?? null} />
        </ConfirmForm>
      )}
    </div>
  )
}
