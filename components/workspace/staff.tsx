import { displayValue } from "@/lib/i18n/labels"
import type { MessageKey, Translator } from "@/lib/i18n/messages"
import { getTranslator } from "@/lib/i18n/server"
import {
  BookOpenIcon,
  MapPinIcon,
  PlusIcon,
  TagIcon,
  UserCircleIcon,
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
import { Action, Feedback, ItemArt, PageHeading, Panel, Status } from "./ui"
import { WorkflowFilters, WorkflowPagination } from "./workflow-list"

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
  const { t } = await getTranslator()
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
      {reports.length ? (
        <div className="eq-list">
          {reports.map((report) => (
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
                    {report.eventDate}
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
        </div>
      ) : (
        <Feedback title={t("admin.noListingsInThisView")} />
      )}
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
  const { t } = await getTranslator()
  return (
    <>
      <PageHeading
        title={t("admin.staffRoles")}
        detail={t("admin.assignVerifiedCampusAccountsToReviewClaims")}
      />
      {accounts.length ? (
        <div className="eq-list">
          {accounts.map((account) => (
            <Panel key={account.id} className="eq-management-card">
              <div className="eq-row">
                <span
                  className={
                    "eq-row-icon tone-" +
                    (account.role === "Administrator"
                      ? "blue"
                      : account.role === "Custodian"
                        ? "green"
                        : "pink")
                  }
                >
                  <UserCircleIcon size={24} weight="duotone" aria-hidden />
                </span>
                <span className="eq-row-text">
                  <strong>{account.name}</strong>
                  <small>{account.email}</small>
                </span>
                <Status>{account.role}</Status>
                {account.id === currentId ? (
                  <span className="eq-helper">{t("admin.currentAccount")}</span>
                ) : (
                  <StaffRoleForm key={account.roleRevision} account={account} />
                )}
              </div>
            </Panel>
          ))}
        </div>
      ) : (
        <Feedback
          title={t("admin.noCampusAccountsOnThisPage")}
          detail={t("admin.verifiedAccountsAppearAfterTheirFirstSign")}
        />
      )}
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
  claim_status_changed: "admin.actionTitles.claim_status_changed",
  claim_submitted: "admin.actionTitles.claim_submitted",
  handover_recorded: "admin.actionTitles.handover_recorded",
  "matching.replay": "admin.actionTitles.matching_replay",
  report_created: "admin.actionTitles.report_created",
  report_revised: "admin.actionTitles.report_revised",
  report_status_changed: "admin.actionTitles.report_status_changed",
  report_visibility_changed: "admin.actionTitles.report_visibility_changed",
  role_changed: "admin.actionTitles.role_changed",
  taxonomy_create: "admin.actionTitles.taxonomy_create",
  taxonomy_rename: "admin.actionTitles.taxonomy_rename",
  taxonomy_retire: "admin.actionTitles.taxonomy_retire",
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

export function auditAction({ t }: Translator, action: string) {
  const key = actionTitles[action]
  return key ? t(key) : action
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
      {events.length ? (
        <div className="eq-list">
          {events.map((event) => (
            <Panel key={event.id} className="eq-management-card">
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
                  <dd>
                    {event.subject} · {event.subjectId}
                  </dd>
                </div>
                {event.actorId && (
                  <div>
                    <dt>{t("admin.actorId")}</dt>
                    <dd>{event.actorId}</dd>
                  </div>
                )}
                {Object.entries(event.outcome).map(([key, value]) => (
                  <div key={key}>
                    <dt>{outcomeLabels[key] ? t(outcomeLabels[key]) : key}</dt>
                    <dd>
                      {typeof value === "boolean"
                        ? value
                          ? t("admin.yes")
                          : t("admin.no")
                        : typeof value === "number" ? number(value)
                          : typeof value === "string" && ["kind", "status", "outcome"].includes(key)
                            ? displayValue(translator, value)
                            : value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Panel>
          ))}
        </div>
      ) : (
        <Feedback title={t("admin.noAuditEventsOnThisPage")} />
      )}
      <WorkflowPagination
        path="/workspace/admin/audit"
        page={page}
        hasMore={hasMore}
      />
    </>
  )
}
