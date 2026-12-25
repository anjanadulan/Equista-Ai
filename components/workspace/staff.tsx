import Form from "next/form"
import Link from "next/link"
import type { ReactNode } from "react"
import { displayValue } from "@/lib/i18n/labels"
import type { MessageKey, Translator } from "@/lib/i18n/messages"
import { getTranslator } from "@/lib/i18n/server"
import type { ListingReason } from "@/lib/language/listing-rules"
import { SearchChoice } from "@/components/ui/choice-field"
import { MotionList } from "@/components/ui/motion-list"
import {
  ArrowRightIcon,
  CaretDownIcon,
  GearSixIcon,
  ShieldCheckIcon,
  UserIcon,
} from "@phosphor-icons/react/dist/ssr"
import type { Taxonomy, TaxonomyItem } from "@/lib/workspace/model"
import {
  AUDIT_SUBJECTS,
  type AuditFilter,
  type ModerationFilter,
  type ModerationRecord,
  type StaffAccount,
  type StaffAuditEvent,
} from "@/lib/staff/repository"
import { localizePhotoOnly, PHOTO_FIRST_TITLE } from "@/lib/reports/photo-first"
import {
  AccountRow,
  ListingCheckForm,
  ModerationForm,
  TaxonomyAddForm,
  TaxonomyRow,
} from "./staff-forms"
import { Action, ActionLink, EmptyState, Field, ItemArt, PageHeading, Tag } from "./ui"
import { WorkflowFilters, WorkflowPagination } from "./workflow-list"
import styles from "./staff.module.css"
import work from "./work.module.css"

export async function ModerationScreen({
  reports,
  filter,
  page,
  hasMore,
}: {
  reports: ModerationRecord[]
  filter: ModerationFilter | null
  page: number
  hasMore: boolean
}) {
  const translator = await getTranslator()
  const { t, date } = translator
  const path = "/workspace/moderation"
  return (
    <div className={work.page}>
      <PageHeading
        title={t("admin.moderation")}
        detail={t(filter === null ? "admin.needsALookDetail" : "admin.reviewReportListingsAndAdjustTheirVisibility")}
      />
      <WorkflowFilters
        path={path}
        active={filter}
        items={[
          { value: null, label: t("admin.needsALook") },
          { value: "all", label: t("admin.allListings") },
          { value: "visible", label: t("admin.visible") },
          { value: "hidden", label: t("admin.hidden") },
          { value: "closed", label: t("admin.closedListings") },
        ]}
      />
      <MotionList
        className={styles.listings}
        empty={filter === null
          ? <EmptyState art="done" title={t("admin.nothingToLookAt")} />
          : <EmptyState title={t("admin.noListingsInThisView")} detail={t("admin.noListingsDetail")} />}
      >
        {reports.map((stored) => localizePhotoOnly(stored, t)).map((report) => (
          <article key={report.id} className={styles.listing}>
            <div className={styles.listingArt}><ItemArt listing={report} /></div>
            <div className={styles.listingCopy}>
              <div>
                <h2>{report.title}</h2>
                <Tag tone={report.kind === "Lost" ? "pink" : "mint"}>{displayValue(translator, report.kind)}</Tag>
                {report.hidden && <Tag tone="orange">{t(report.reasons ? "admin.hiddenByRules" : "admin.hidden")}</Tag>}
              </div>
              <p>{report.summary}</p>
              <small>
                {report.categoryName} · {report.zoneName} · {date(report.eventDate, { dateStyle: "medium" })}
              </small>
              {report.reasons && (
                <p className={styles.reason}>
                  {report.reasons.map((reason) => t(`admin.listingReasons.${reason}`)).join(" · ")}
                </p>
              )}
              {report.reason && <p className={styles.reason}>{t("admin.hiddenBecause", { reason: report.reason })}</p>}
            </div>
            {report.status !== "Open" ? (
              <p className={styles.listingNote}>{t("admin.closedListing")}</p>
            ) : !report.canModerate ? (
              <p className={styles.listingNote}>{t("admin.needsAnotherCustodian")}</p>
            ) : report.reasons ? (
              <ListingCheckForm {...listingVersion(report)} />
            ) : (
              <ModerationForm key={report.visibilityRevision} {...listingVersion(report)} />
            )}
          </article>
        ))}
      </MotionList>
      <WorkflowPagination path={path} filter={filter} page={page} hasMore={hasMore} />
    </div>
  )
}

/** Only what the form needs, so no other text of the report goes to the browser. */
const listingVersion = ({ id, hidden, visibilityRevision, revision }: ModerationRecord) =>
  ({ id, hidden, visibilityRevision, revision })

const roles = [
  { role: "Reporter", icon: UserIcon, detail: "admin.roleReporter" },
  { role: "Custodian", icon: ShieldCheckIcon, detail: "admin.roleCustodian" },
  { role: "Administrator", icon: GearSixIcon, detail: "admin.roleAdministrator" },
] as const

export async function StaffScreen({
  accounts,
  currentId,
  page,
  hasMore,
}: {
  accounts: StaffAccount[]
  currentId: string
  page: number
  hasMore: boolean
}) {
  const translator = await getTranslator()
  const { t } = translator
  return (
    <div className={work.page}>
      <PageHeading
        title={t("admin.staffRoles")}
        detail={t("admin.assignVerifiedCampusAccountsToReviewClaims")}
      />
      <ul className={styles.roles} aria-label={t("admin.rolesExplained")}>
        {roles.map(({ role, icon: RoleIcon, detail }) => (
          <li key={role}>
            <strong><RoleIcon size={22} weight="duotone" aria-hidden />{displayValue(translator, role)}</strong>
            <p>{t(detail)}</p>
          </li>
        ))}
      </ul>
      <section className={work.shelf} aria-labelledby="accounts-title">
        <h2 id="accounts-title" className={work.title}>{t("admin.accounts")}</h2>
        {accounts.length ? (
          <ul className={styles.accounts}>
            {accounts.map((account) => (
              <AccountRow key={account.id + account.roleRevision} account={account} self={account.id === currentId} />
            ))}
          </ul>
        ) : (
          <EmptyState
            title={t("admin.noCampusAccountsOnThisPage")}
            detail={t("admin.verifiedAccountsAppearAfterTheirFirstSign")}
          />
        )}
      </section>
      <WorkflowPagination path="/workspace/admin/staff" page={page} hasMore={hasMore} />
    </div>
  )
}

export async function TaxonomyScreen({
  taxonomy,
  items,
  newId,
  children,
}: {
  taxonomy: Taxonomy
  items: TaxonomyItem[]
  newId: string
  children?: ReactNode
}) {
  const { t } = await getTranslator()
  const category = taxonomy === "categories"
  const title = category ? t("admin.categories") : t("admin.campusZones")
  const used = items.filter(({ active }) => active)
  const retired = items.filter(({ active }) => !active)
  return (
    <div className={work.page}>
      <PageHeading title={title} detail={t(category ? "admin.categoriesPurpose" : "admin.zonesPurpose")} />
      <section className={work.card} aria-labelledby="taxonomy-add">
        <h2 id="taxonomy-add">{t(category ? "admin.addACategory" : "admin.addACampusZone")}</h2>
        <TaxonomyAddForm key={newId} taxonomy={taxonomy} id={newId} />
      </section>
      {used.length ? (
        <ul className={work.rows} data-columns="2" aria-label={title}>
          {used.map((item) => <TaxonomyRow key={item.id + item.name} taxonomy={taxonomy} item={item} />)}
        </ul>
      ) : (
        <EmptyState art="box" title={t("admin.noOptionsYet")} detail={t("admin.addTheFirstOptionAbove")} />
      )}
      {retired.length > 0 && (
        <details className={work.more}>
          <summary>{t("desk.notUsedCount", { count: retired.length })}<CaretDownIcon className={work.caret} size={16} aria-hidden /></summary>
          <ul className={work.rows} data-columns="2">
            {retired.map((item) => <TaxonomyRow key={item.id + item.name} taxonomy={taxonomy} item={item} />)}
          </ul>
        </details>
      )}
      {children}
    </div>
  )
}

const actionTitles: Partial<Record<string, MessageKey>> = {
  account_deleted: "admin.actionTitles.account_deleted",
  category_instant_approval_changed: "admin.actionTitles.category_instant_approval_changed",
  claim_approval_confirmed: "admin.actionTitles.claim_approval_confirmed",
  claim_approved_automatically: "admin.actionTitles.claim_approved_automatically",
  claim_evidence_opened: "admin.actionTitles.claim_evidence_opened",
  claim_status_changed: "admin.actionTitles.claim_status_changed",
  claim_submitted: "admin.actionTitles.claim_submitted",
  desk_note_opened: "admin.actionTitles.desk_note_opened",
  desk_item_disposed: "admin.actionTitles.desk_item_disposed",
  desk_item_donated: "admin.actionTitles.desk_item_donated",
  desk_item_moved: "admin.actionTitles.desk_item_moved",
  desk_item_received: "admin.actionTitles.desk_item_received",
  handover_code_regenerated: "admin.actionTitles.handover_code_regenerated",
  handover_recorded: "admin.actionTitles.handover_recorded",
  "matching.replay": "admin.actionTitles.matching_replay",
  ownership_details_opened: "admin.actionTitles.ownership_details_opened",
  ownership_details_saved: "admin.actionTitles.ownership_details_saved",
  report_created: "admin.actionTitles.report_created",
  report_photo_opened: "admin.actionTitles.report_photo_opened",
  report_revised: "admin.actionTitles.report_revised",
  report_status_changed: "admin.actionTitles.report_status_changed",
  report_visibility_changed: "admin.actionTitles.report_visibility_changed",
  role_changed: "admin.actionTitles.role_changed",
  reward_review: "rewardAdmin.audit",
  taxonomy_create: "admin.actionTitles.taxonomy_create",
  listing_checked: "admin.actionTitles.listing_checked",
  listing_check_decided: "admin.actionTitles.listing_check_decided",
  taxonomy_rename: "admin.actionTitles.taxonomy_rename",
  taxonomy_retire: "admin.actionTitles.taxonomy_retire",
  zone_adjacency_changed: "admin.actionTitles.zone_adjacency_changed",
  zone_map_shape_changed: "admin.actionTitles.zone_map_shape_changed",
}

const subjectTitles: Partial<Record<string, MessageKey>> = {
  category: "admin.subjectTitles.category",
  claim: "admin.subjectTitles.claim",
  handover: "admin.subjectTitles.handover",
  profile: "admin.subjectTitles.profile",
  report: "admin.subjectTitles.report",
  zone: "admin.subjectTitles.zone",
}

const outcomeLabels: Partial<Record<string, MessageKey>> = {
  active: "admin.outcomeLabels.active",
  claim_id: "admin.outcomeLabels.claim_id",
  from: "admin.outcomeLabels.from",
  from_hidden: "admin.outcomeLabels.from_hidden",
  job_id: "admin.outcomeLabels.job_id",
  kind: "admin.outcomeLabels.kind",
  linked_lost_verified: "admin.outcomeLabels.linked_lost_verified",
  outcome: "admin.outcomeLabels.outcome",
  reasons: "admin.outcomeLabels.reasons",
  rules: "admin.outcomeLabels.rules",
  status: "admin.outcomeLabels.status",
  to: "admin.outcomeLabels.to",
  to_hidden: "admin.outcomeLabels.to_hidden",
}

const listingOutcomes: Partial<Record<string, MessageKey>> = {
  flagged: "admin.listingOutcomes.flagged",
  hidden: "admin.listingOutcomes.hidden",
  fine: "admin.listingOutcomes.fine",
  hide: "admin.listingOutcomes.hide",
}

/** Last resort for a code the maps above don't know yet: "zone_map.changed" reads "Zone map changed". */
function humanize(code: string) {
  const words = code.replace(/[_.]+/g, " ").trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function auditAction({ t }: Translator, action: string) {
  const key = actionTitles[action]
  return key ? t(key) : humanize(action)
}

function auditSubject({ t }: Translator, subject: string) {
  const key = subjectTitles[subject]
  return key ? t(key) : humanize(subject)
}

const AUDIT_PATH = "/workspace/admin/audit"

export function auditPath({ subject, person }: AuditFilter) {
  const query = new URLSearchParams()
  if (subject) query.set("type", subject)
  if (person) query.set("person", person)
  return query.size ? AUDIT_PATH + "?" + query : AUDIT_PATH
}

export async function AuditScreen({
  events,
  people,
  filter,
  path,
  page,
  hasMore,
}: {
  events: StaffAuditEvent[]
  people: { id: string; name: string }[]
  filter: AuditFilter
  path: string
  page: number
  hasMore: boolean
}) {
  const translator = await getTranslator()
  const { t, date, number } = translator
  const day = (at: string | Date) => date(at, { dateStyle: "full", timeZone: "Asia/Colombo" })
  const today = day(new Date())
  const shown = (key: string, value: string | number | boolean) => {
    if (key === "from_hidden" || key === "to_hidden") return t(value ? "admin.hidden" : "admin.visible")
    if (typeof value === "boolean") return t(value ? "admin.yes" : "admin.no")
    if (typeof value === "number") return number(value)
    if (key === "reasons")
      return value.split(" ").map((reason) => t(`admin.listingReasons.${reason as ListingReason}`)).join(", ")
    if (key === "outcome" && listingOutcomes[value]) return t(listingOutcomes[value])
    return ["kind", "status", "outcome", "from", "to"].includes(key) ? displayValue(translator, value) : value
  }
  const itemName = ({ id, title, listed }: NonNullable<StaffAuditEvent["item"]>) => {
    if (title === null) return t("admin.auditHiddenItem")
    const name = title === PHOTO_FIRST_TITLE ? t("reports.photoOnlyTitle") : title
    return listed ? <Link href={"/workspace/search/" + id}>{name}</Link> : name
  }
  return (
    <div className={work.page}>
      <PageHeading
        title={t("admin.auditHistory")}
        detail={t("admin.reviewChangesToCampusSettingsReportsClaims")}
      />
      <Form className={work.search} action={AUDIT_PATH} key={path}>
        <Field id="audit-type" label={t("admin.auditType")}>
          <SearchChoice id="audit-type" name="type" defaultValue={filter.subject ?? ""}
            options={[
              { value: "", label: t("admin.auditAllTypes") },
              ...AUDIT_SUBJECTS.map((subject) => ({ value: subject, label: auditSubject(translator, subject) })),
            ]} />
        </Field>
        <Field id="audit-person" label={t("admin.auditPerson")}>
          <SearchChoice id="audit-person" name="person" defaultValue={filter.person ?? ""}
            options={[
              { value: "", label: t("admin.auditEveryone") },
              ...people.map(({ id, name }) => ({ value: id, label: name })),
            ]} />
        </Field>
        <Action type="submit" variant="secondary">{t("admin.auditShow")}</Action>
      </Form>
      {events.length === 0 && (path === AUDIT_PATH ? (
        <EmptyState art="done" title={t("admin.noAuditEventsOnThisPage")} detail={t("dash.staffAndWorkflowChangesWillAppearHere")} />
      ) : (
        <EmptyState title={t("admin.noAuditEventsOnThisPage")}
          action={<ActionLink variant="secondary" href={AUDIT_PATH}>{t("desk.showAll")}</ActionLink>} />
      ))}
      {[...Map.groupBy(events, (event) => day(event.at))].map(([title, group]) => (
        <section key={title} className={styles.day} aria-labelledby={"day-" + group[0].id}>
          <h2 id={"day-" + group[0].id} className={work.title}>{title === today ? t("inbox.today") : title}</h2>
          <ul>
            {group.map((event) => {
              const { from, to, from_hidden: wasHidden, to_hidden: isHidden, ...rest } = event.outcome
              const before = from ?? wasHidden
              const after = to ?? isHidden
              const names = from === undefined && to === undefined ? ["from_hidden", "to_hidden"] : ["from", "to"]
              const facts = Object.entries(rest).filter(([key]) => key !== "revision" && !key.endsWith("_id"))
              return (
                <li key={event.id} className={styles.event}>
                  <time dateTime={new Date(event.at).toISOString()}>
                    {date(event.at, { timeStyle: "short", timeZone: "Asia/Colombo" })}
                  </time>
                  <strong>{auditAction(translator, event.action)}</strong>
                  <div className={styles.item}>{event.item && itemName(event.item)}</div>
                  <span>{event.actor ?? t("admin.system")}</span>
                  <span className={styles.subject}>{auditSubject(translator, event.subject)}</span>
                  {(after !== undefined || facts.length > 0) && (
                    <dl>
                      {after !== undefined && (
                        <div>
                          <dt className="eq-sr-only">{t("admin.changed")}</dt>
                          <dd>
                            {before !== undefined && <><s>{shown(names[0], before)}</s><ArrowRightIcon size={14} role="img" aria-label={t("admin.changedTo")} /></>}
                            <b>{shown(names[1], after)}</b>
                          </dd>
                        </div>
                      )}
                      {facts.map(([key, value]) => (
                        <div key={key}>
                          <dt>{outcomeLabels[key] ? t(outcomeLabels[key]) : humanize(key)}</dt>
                          <dd>{shown(key, value)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <WorkflowPagination path={path} page={page} hasMore={hasMore} />
    </div>
  )
}
