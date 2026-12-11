import { displayValue } from "@/lib/i18n/labels"
import type { MessageKey, Translator } from "@/lib/i18n/messages"
import { getTranslator } from "@/lib/i18n/server"
import { MotionList } from "@/components/ui/motion-list"
import {
  BookOpenIcon,
  EnvelopeSimpleIcon,
  MapPinIcon,
  PlusIcon,
  TagIcon,
} from "@phosphor-icons/react/dist/ssr"
import type { Taxonomy, TaxonomyItem } from "@/lib/workspace/model"
import type {
  ModerationFilter,
  ModerationRecord,
  StaffAccount,
  StaffAuditEvent,
} from "@/lib/staff/repository"
import {
  ModerationForm,
  StaffRoleForm,
  TaxonomyItemForms,
  TaxonomyNameForm,
} from "./staff-forms"
import { Action, AvatarStack, Feedback, ItemArt, PageHeading, Panel, Status, Tag } from "./ui"
import { personInitials } from "./operations"
import { WorkflowFilters, WorkflowPagination } from "./workflow-list"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import "./operations.css"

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
  const { t, date } = await getTranslator()
  const path = "/workspace/moderation"
  return (
    <>
      <PageHeading
        title={t("admin.moderation")}
        detail={t("admin.reviewReportListingsAndAdjustTheirVisibility")}
      />
      <WorkflowFilters
        path={path}
        active={filter}
        items={[
          { value: null, label: t("admin.allListings") },
          { value: "visible", label: t("admin.visible") },
          { value: "hidden", label: t("admin.hidden") },
        ]}
      />
      <MotionList empty={<Feedback title={t("admin.noListingsInThisView")} />}>
        {reports.map((stored) => localizePhotoOnly(stored, t)).map((report) => (
          <Panel key={report.id} className="eq-moderation-card">
            <div className="eq-row">
              <span className="eq-mini-art">
                <ItemArt listing={report} />
              </span>
              <div className="eq-row-text">
                <h2>{report.title}</h2>
                <p>{report.summary}</p>
                <small>
                  {report.categoryName} · {report.zoneName} ·{" "}
                  {date(report.eventDate, { dateStyle: "medium" })}
                </small>
              </div>
              <div className="eq-tags">
                <Status>{report.status}</Status>
                <Status>{report.hidden ? t("admin.hidden") : t("admin.visible")}</Status>
              </div>
            </div>
            {report.reason && (
              <p className="eq-moderation-reason">{report.reason}</p>
            )}
            {report.canModerate ? (
              <ModerationForm
                key={report.visibilityRevision}
                id={report.id}
                hidden={report.hidden}
                revision={report.visibilityRevision}
              />
            ) : (
              <div className="eq-form-actions">
                <Action variant={report.hidden ? "secondary" : "danger"} disabled>
                  {report.hidden ? t("admin.restoreListing") : t("admin.hideListing")}
                </Action>
                <p className="eq-helper">{t("admin.needsAnotherCustodian")}</p>
              </div>
            )}
          </Panel>
        ))}
      </MotionList>
      <WorkflowPagination
        path={path}
        filter={filter}
        page={page}
        hasMore={hasMore}
      />
    </>
  )
}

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
    <>
      <PageHeading
        title={t("admin.staffRoles")}
        detail={t("admin.assignVerifiedCampusAccountsToReviewClaims")}
      />
      <MotionList
        className="eq-operations-list"
        empty={
          <Feedback
            title={t("admin.noCampusAccountsOnThisPage")}
            detail={t("admin.verifiedAccountsAppearAfterTheirFirstSign")}
          />
        }
      >
        {accounts.map((account) => (
          <Panel key={account.id} className="eq-operations-card eq-operations-staff">
            <div className="eq-operations-card-main">
              <AvatarStack
                className="eq-operations-staff-avatar"
                label={account.name}
                people={[{ id: account.id, name: account.name, initials: personInitials(account.name) }]}
              />
              <div className="eq-operations-copy">
                <div className="eq-tags">
                  <Tag tone={account.role === "Administrator" ? "pink" : account.role === "Custodian" ? "mint" : "lavender"}>{displayValue(translator, account.role)}</Tag>
                  {account.id === currentId && <Tag tone="orange">{t("admin.currentAccount")}</Tag>}
                </div>
                <h2>{account.name}</h2>
                <span className="eq-operations-meta"><EnvelopeSimpleIcon size={16} aria-hidden />{account.email}</span>
              </div>
            </div>
            {account.id !== currentId && (
              <div className="eq-operations-staff-form">
                <StaffRoleForm key={account.roleRevision} account={account} />
              </div>
            )}
          </Panel>
        ))}
      </MotionList>
      <WorkflowPagination
        path="/workspace/admin/staff"
        page={page}
        hasMore={hasMore}
      />
    </>
  )
}

export async function TaxonomyScreen({
  taxonomy,
  items,
  newId,
}: {
  taxonomy: Taxonomy
  items: TaxonomyItem[]
  newId: string
}) {
  const { t } = await getTranslator()
  const category = taxonomy === "categories"
  const title = category ? t("admin.categories") : t("admin.campusZones")
  const Icon = category ? TagIcon : MapPinIcon
  return (
    <>
      <PageHeading
        title={title}
        detail={t("admin.manageTheOptionsReportersCanSelectRetired")}
      />
      <Panel className="eq-form-panel tone-blue">
        <h2>
          <PlusIcon size={20} weight="bold" aria-hidden />{" "}
          {category ? t("admin.addACategory") : t("admin.addACampusZone")}
        </h2>
        <TaxonomyNameForm taxonomy={taxonomy} id={newId} />
      </Panel>
      <section>
        <div className="eq-section-title">
          <h2>{title} {" "}{t("admin.directory")}</h2>
          <Status tone="blue">{t("admin.totalCount", { count: items.length })}</Status>
        </div>
        {items.length ? (
          <div className="eq-list">
            {items.map((item) => (
              <Panel key={item.id} className="eq-management-card">
                <div className="eq-row">
                  <span
                    className={
                      "eq-row-icon tone-" + (category ? "pink" : "green")
                    }
                  >
                    <Icon size={22} weight="duotone" aria-hidden />
                  </span>
                  <span className="eq-row-text">
                    <strong>{item.name}</strong>
                  </span>
                  <Status>{item.active ? t("admin.active") : t("admin.retired2")}</Status>
                  <TaxonomyItemForms
                    key={item.name + ":" + item.active}
                    taxonomy={taxonomy}
                    item={item}
                  />
                </div>
              </Panel>
            ))}
          </div>
        ) : (
          <Feedback
            title={t("admin.noOptionsYet")}
            detail={t("admin.addTheFirstOptionAbove")}
          />
        )}
      </section>
    </>
  )
}

const actionTitles: Partial<Record<string, MessageKey>> = {
  account_deleted: "admin.actionTitles.account_deleted",
  claim_status_changed: "admin.actionTitles.claim_status_changed",
  claim_submitted: "admin.actionTitles.claim_submitted",
  desk_item_disposed: "admin.actionTitles.desk_item_disposed",
  desk_item_donated: "admin.actionTitles.desk_item_donated",
  desk_item_moved: "admin.actionTitles.desk_item_moved",
  handover_code_regenerated: "admin.actionTitles.handover_code_regenerated",
  handover_recorded: "admin.actionTitles.handover_recorded",
  "matching.replay": "admin.actionTitles.matching_replay",
  report_created: "admin.actionTitles.report_created",
  report_revised: "admin.actionTitles.report_revised",
  report_status_changed: "admin.actionTitles.report_status_changed",
  report_visibility_changed: "admin.actionTitles.report_visibility_changed",
  role_changed: "admin.actionTitles.role_changed",
  reward_review: "rewardAdmin.audit",
  taxonomy_create: "admin.actionTitles.taxonomy_create",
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
  revision: "admin.outcomeLabels.revision",
  status: "admin.outcomeLabels.status",
  to: "admin.outcomeLabels.to",
  to_hidden: "admin.outcomeLabels.to_hidden",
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

export async function AuditScreen({
  events,
  page,
  hasMore,
}: {
  events: StaffAuditEvent[]
  page: number
  hasMore: boolean
}) {
  const translator = await getTranslator()
  const { t, date, number } = translator
  return (
    <>
      <PageHeading
        title={t("admin.auditHistory")}
        detail={t("admin.reviewChangesToCampusSettingsReportsClaims")}
      />
      <MotionList empty={<Feedback title={t("admin.noAuditEventsOnThisPage")} />}>
        {events.map((event) => (
          <Panel key={event.id} className="eq-admin-detail eq-audit-card">
            <div className="eq-row">
              <span className="eq-row-icon tone-blue">
                <BookOpenIcon size={21} aria-hidden />
              </span>
              <span className="eq-row-text">
                <strong>{auditAction(translator, event.action)}</strong>
                <small>
                  {event.actor ?? t("admin.system")} ·{" "}
                  <time dateTime={new Date(event.at).toISOString()}>
                    {date(event.at, { dateStyle: "medium", timeStyle: "short" })}
                  </time>
                </small>
              </span>
            </div>
            <dl className="eq-facts eq-audit-facts">
              <div>
                <dt>{t("admin.record")}</dt>
                <dd>{auditSubject(translator, event.subject)}</dd>
              </div>
              {Object.entries(event.outcome)
                .filter(([key]) => !key.endsWith("_id"))
                .sort(([a], [b]) => (a === "from" ? -1 : b === "from" ? 1 : 0))
                .map(([key, value]) => (
                <div key={key}>
                  <dt>{outcomeLabels[key] ? t(outcomeLabels[key]) : humanize(key)}</dt>
                  <dd>
                    {typeof value === "boolean"
                      ? value
                        ? t("admin.yes")
                        : t("admin.no")
                      : typeof value === "number" ? number(value)
                        : typeof value === "string" && ["kind", "status", "outcome", "from", "to"].includes(key)
                          ? displayValue(translator, value)
                          : value}
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>
        ))}
      </MotionList>
      <WorkflowPagination
        path="/workspace/admin/audit"
        page={page}
        hasMore={hasMore}
      />
    </>
  )
}
