"use client"

import { displayValue } from "@/lib/i18n/labels"
import { useTranslator } from "@/lib/i18n/client"
import { useActionState, useState } from "react"
import {
  assignStaffRole,
  changeInstantApproval,
  manageTaxonomy,
  moderateReport,
} from "@/app/workspace/(workspace)/staff-actions"
import type { WorkflowResult } from "@/lib/claims/model"
import type { Role, Taxonomy, TaxonomyItem } from "@/lib/workspace/model"
import type { StaffAccount } from "@/lib/staff/repository"
import { MapPinIcon, PencilSimpleIcon, TagIcon } from "@phosphor-icons/react"
import { Input } from "@/components/ui/text-controls"
import { ConfirmForm } from "@/components/ui/confirm-action"
import { useToast } from "@/components/ui/toast"
import { personInitials } from "./operations"
import { Action, ChoiceCard, ChoiceGroup, Field, fieldA11y, FormFeedback, Status, Tag } from "./ui"
import staff from "./staff.module.css"
import styles from "./work.module.css"

type ListingVersion = {
  id: string
  hidden: boolean
  visibilityRevision: number
  /** The text that is on screen. The server refuses a decision about an older text. */
  revision: number
}

function ListingVersionFields({ id, visibilityRevision, revision }: ListingVersion) {
  return (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="visibilityRevision" value={visibilityRevision} />
      <input type="hidden" name="revision" value={revision} />
    </>
  )
}

/** One press for a listing that our rules were not sure about. Both answers can be changed later. */
export function ListingCheckForm(listing: ListingVersion) {
  const { t } = useTranslator()
  const toast = useToast()
  const [result, action, pending] = useActionState(async (state: WorkflowResult, data: FormData) => {
    try {
      const result = await moderateReport(state, data)
      if (result.saved)
        toast({ message: data.get("hidden") === "hide" ? "toast.listingHidden" : "toast.listingFine" })
      return result
    } catch {
      return { error: { message: t("errors.validation.couldnTSaveTheChangeTryAgain") } }
    }
  }, {})
  return (
    <form action={action}>
      <ListingVersionFields {...listing} />
      <input type="hidden" name="quick" value="1" />
      <div className={styles.actions}>
        <Action type="submit" name="hidden" value="restore" disabled={pending}>{t("admin.listingIsFine")}</Action>
        <Action type="submit" name="hidden" value="hide" variant="secondary" disabled={pending}>
          {t(listing.hidden ? "admin.listingKeepHidden" : "admin.listingHideIt")}
        </Action>
      </div>
      <FormFeedback error={result.error ?? null} />
    </form>
  )
}

export function ModerationForm(listing: ListingVersion) {
  const { id, hidden } = listing
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(moderateReport, {})
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const label = hidden ? t("labels.restoreListing") : t("labels.hideListing")
  const reasonId = "moderation-" + id
  const error = result.error?.fields?.reason
  return (
    <>
      <Action variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? t("admin.cancel") : label}
      </Action>
      {open && (
        <ConfirmForm
          className="eq-form"
          action={action}
          noValidate
          // An empty reason goes straight to the server, which answers with the translated error.
          confirmation={() => reason.trim() ? {
            title: hidden ? t("admin.restoreThisListing") : t("admin.hideThisListing"),
            description: hidden
              ? t("admin.thisListingWillBeVisibleInCampus")
              : t("admin.thisListingWillBeRemovedFromCampus"),
            confirmLabel: label,
            destructive: !hidden,
          } : null}
        >
          <ListingVersionFields {...listing} />
          <input type="hidden" name="hidden" value={hidden ? "restore" : "hide"} />
          <Field id={reasonId} label={hidden ? t("admin.restoreReason") : t("admin.hideReason")}
            hint={hidden ? undefined : t("admin.hideReasonHint")} error={error}>
            <Input
              {...fieldA11y(reasonId, error, !hidden)}
              name="reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={320}
              required
            />
          </Field>
          <FormFeedback error={result.error ?? null} complete={result.saved} />
          <div className={styles.actions}>
            <Action type="submit" variant={hidden ? "primary" : "danger"} disabled={pending}>
              {pending ? t("admin.saving") : label}
            </Action>
          </div>
        </ConfirmForm>
      )}
    </>
  )
}

const roleTone = { Reporter: "lavender", Custodian: "mint", Administrator: "pink" } as const
const roleDetail = {
  Reporter: "admin.roleReporter",
  Custodian: "admin.roleCustodian",
  Administrator: "admin.roleAdministrator",
} as const

/** One person. Changing the role stays behind a button because it is rare and far-reaching. */
export function AccountRow({ account, self }: { account: StaffAccount; self: boolean }) {
  const translator = useTranslator()
  const { locale, t } = translator
  const [open, setOpen] = useState(false)
  const [result, action, pending] = useActionState(assignStaffRole, {})
  const [role, setRole] = useState(account.role)
  return (
    <li className={staff.account}>
      <span className={`${styles.avatar} eq-pastel-${roleTone[account.role]}`} aria-hidden>{personInitials(account.name)}</span>
      <span className={styles.rowCopy}>
        <strong>{account.name}{self && " · " + t("admin.currentAccount")}</strong>
        <small>{account.email}</small>
      </span>
      <Tag tone={roleTone[account.role]}>{displayValue(translator, account.role)}</Tag>
      {!self && (
        <Action variant="secondary" aria-expanded={open} aria-label={t("admin.changeRoleOf", { name: account.name })}
          onClick={() => setOpen(!open)}>
          {open ? t("admin.cancel") : t("admin.changeRole")}
        </Action>
      )}
      {open && (
        <ConfirmForm
          className="eq-form"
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
          <ChoiceGroup legend={t("admin.roleForAccount", { name: account.name })} columns={3}>
            {(["Reporter", "Custodian", "Administrator"] as Role[]).map((value) => (
              <ChoiceCard key={value} name="role" value={value} tone={roleTone[value]}
                title={displayValue(translator, value)} detail={t(roleDetail[value])}
                checked={role === value} onChange={() => setRole(value)} />
            ))}
          </ChoiceGroup>
          <FormFeedback error={result.error ?? null} complete={result.saved} />
          <div className={styles.actions}>
            <Action type="submit" disabled={pending || role === account.role}>
              {pending ? t("admin.saving") : t("admin.saveRole")}
            </Action>
          </div>
        </ConfirmForm>
      )}
    </li>
  )
}

export function TaxonomyAddForm({ taxonomy, id }: { taxonomy: Taxonomy; id: string }) {
  const { t } = useTranslator()
  const [name, setName] = useState("")
  const [result, action, pending] = useActionState(
    async (state: WorkflowResult, data: FormData) => {
      const result = await manageTaxonomy(state, data)
      if (result.saved) setName("")
      return result
    },
    {}
  )
  const category = taxonomy === "categories"
  const error = result.error?.fields?.name
  return (
    <form className={styles.inline} action={action} noValidate>
      <input type="hidden" name="kind" value={taxonomy} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="command" value="create" />
      <Field id="taxonomy-new" label={t(category ? "admin.categoryName" : "admin.zoneName")} error={error}>
        <Input {...fieldA11y("taxonomy-new", error)} name="name" value={name} maxLength={45} required
          placeholder={t(category ? "admin.categoryExample" : "admin.zoneExample")}
          onChange={(event) => setName(event.target.value)} />
      </Field>
      <Action type="submit" disabled={pending}>{pending ? t("admin.saving") : t("desk.addLocation")}</Action>
      <FormFeedback error={result.error ?? null} complete={result.saved} />
    </form>
  )
}

/** A category or zone. Renaming it and taking it out of use stay behind the edit button. */
/** Administrators decide per category whether rules may approve clear claims. */
function InstantApprovalForm({ item }: { item: TaxonomyItem }) {
  const { t } = useTranslator()
  const [result, action, pending] = useActionState(changeInstantApproval, {})
  return (
    <form className={`eq-form ${styles.wide}`} action={action}>
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="allowed" value={item.instant ? "no" : "yes"} />
      <FormFeedback error={result.error ?? null} />
      <Action type="submit" variant="secondary" disabled={pending}>
        {t(item.instant ? "admin.instantStop" : "admin.instantAllow")}
      </Action>
    </form>
  )
}

export function TaxonomyRow({ taxonomy, item }: { taxonomy: Taxonomy; item: TaxonomyItem }) {
  const { t } = useTranslator()
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(item.name)
  const [result, action, pending] = useActionState(async (state: WorkflowResult, data: FormData) => {
    const retire = data.get("command") === "retire"
    try {
      const result = await manageTaxonomy(state, data)
      if (result.saved) {
        setEditing(false)
        if (retire) toast({ message: "toast.optionRetired" })
      }
      return result
    } catch {
      toast({ message: retire ? "toast.retireFailed" : "toast.renameFailed", tone: "error" })
      return {}
    }
  }, {})
  const category = taxonomy === "categories"
  const Icon = category ? TagIcon : MapPinIcon
  const field = "taxonomy-" + item.id
  const error = result.error?.fields?.name
  return (
    <li className={styles.row}>
      <span className={styles.icon} aria-hidden><Icon size={22} weight="duotone" /></span>
      <span className={styles.rowCopy}>
        <strong>{item.name}</strong>
        {item.instant && <small>{t("admin.instantOn")}</small>}
      </span>
      <span className={styles.side}>
        {!item.active && <Status translate={false}>{t("desk.notUsed")}</Status>}
        <Action variant="plain" aria-expanded={editing} aria-label={t("desk.editPlace", { name: item.name })} onClick={() => setEditing(!editing)}>
          <PencilSimpleIcon size={18} aria-hidden />{t("desk.edit")}
        </Action>
      </span>
      {editing && (
        <ConfirmForm className={`eq-form ${styles.wide}`} action={action}
          confirmation={(submitter) => submitter?.getAttribute("value") === "retire" ? {
            title: t("admin.retireNamedOption", { name: item.name }),
            description: t("admin.newReportsCanNoLongerSelectThis"),
            confirmLabel: t("desk.retireLocation"),
            destructive: true,
          } : null}>
          <input type="hidden" name="kind" value={taxonomy} />
          <input type="hidden" name="id" value={item.id} />
          <Field id={field} label={t("admin.newName")} error={error}>
            <Input {...fieldA11y(field, error)} name="name" value={name} maxLength={45} required
              onChange={(event) => setName(event.target.value)} />
          </Field>
          <FormFeedback error={result.error ?? null} />
          <div className={styles.actions}>
            <Action type="submit" name="command" value="rename" disabled={pending || !name.trim() || name === item.name}>{t("admin.saveName")}</Action>
            {item.active && (
              <Action type="submit" name="command" value="retire" variant="danger" formNoValidate disabled={pending}>{t("desk.retireLocation")}</Action>
            )}
          </div>
        </ConfirmForm>
      )}
      {editing && item.instant !== undefined && <InstantApprovalForm item={item} />}
    </li>
  )
}
