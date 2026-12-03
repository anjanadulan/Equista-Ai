"use client"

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
import { Action, Field, fieldA11y, FormFeedback } from "./ui"

export function ModerationForm({
  id,
  hidden,
  revision,
}: {
  id: string
  hidden: boolean
  revision: number
}) {
  const [result, action, pending] = useActionState(moderateReport, {})
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const label = hidden ? "Restore" : "Hide"
  const reasonId = "moderation-" + id
  const error = result.error?.fields?.reason
  return (
    <div>
      <Action
        variant="secondary"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Cancel" : label + " listing"}
      </Action>
      {open && (
        <ConfirmForm
          className="demo-form demo-inline-form"
          action={action}
          confirmation={{
            title: label + " this listing?",
            description: hidden
              ? "This listing will be visible in campus search again."
              : "This listing will be removed from campus search. Its report will be kept.",
            confirmLabel: label + " listing",
            destructive: !hidden,
          }}
        >
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="revision" value={revision} />
          <input
            type="hidden"
            name="hidden"
            value={hidden ? "restore" : "hide"}
          />
          <Field id={reasonId} label={label + " reason"} error={error}>
            <Input
              {...fieldA11y(reasonId, error)}
              name="reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={320}
              required
            />
          </Field>
          <Action type="submit" disabled={pending}>
            {pending ? "Saving…" : label + " listing"}
          </Action>
          <FormFeedback error={result.error ?? null} complete={result.saved} />
        </ConfirmForm>
      )}
    </div>
  )
}

export function StaffRoleForm({ account }: { account: StaffAccount }) {
  const [result, action, pending] = useActionState(assignStaffRole, {})
  const [role, setRole] = useState(account.role)
  const id = "staff-role-" + account.id
  return (
    <ConfirmForm
      className="demo-management-form"
      action={action}
      confirmation={{
        title: "Change this campus role?",
        description:
          account.name +
          " will have " +
          role.toLowerCase() +
          " access instead of " +
          account.role.toLowerCase() +
          " access.",
        confirmLabel: "Change role",
      }}
    >
      <input type="hidden" name="target" value={account.id} />
      <input type="hidden" name="revision" value={account.roleRevision} />
      <label htmlFor={id} className="demo-sr-only">
        Role for {account.name}
      </label>
      <ChoiceField
        id={id}
        name="role"
        value={role}
        onValueChange={(value) => setRole(value as Role)}
        options={["Reporter", "Custodian", "Administrator"].map((value) => ({
          value,
          label: value,
        }))}
      />
      <Action
        type="submit"
        variant="secondary"
        disabled={pending || role === account.role}
      >
        {pending ? "Saving…" : "Save role"}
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
    <form className="demo-form demo-inline-form" action={action}>
      <input type="hidden" name="kind" value={taxonomy} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="command" value={item ? "rename" : "create"} />
      <Field
        id={fieldId}
        label={
          item
            ? "New name"
            : type === "category"
              ? "Category name"
              : "Zone name"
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
        {pending ? "Saving…" : item ? "Save name" : "Add " + type}
      </Action>
      {onCancel && (
        <Action variant="plain" onClick={onCancel}>
          Cancel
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
  const [renaming, setRenaming] = useState(false)
  const [result, action, pending] = useActionState(manageTaxonomy, {})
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
    <div className="demo-tags">
      <Action variant="secondary" onClick={() => setRenaming(true)}>
        Rename
      </Action>
      {item.active && (
        <ConfirmForm
          action={action}
          confirmation={{
            title: "Retire " + item.name + "?",
            description:
              "New reports can no longer select this option. Existing reports will keep it.",
            confirmLabel: "Retire option",
            destructive: true,
          }}
        >
          <input type="hidden" name="kind" value={taxonomy} />
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="command" value="retire" />
          <Action type="submit" variant="danger" disabled={pending}>
            {pending ? "Retiring…" : "Retire"}
          </Action>
          <FormFeedback error={result.error ?? null} />
        </ConfirmForm>
      )}
    </div>
  )
}
