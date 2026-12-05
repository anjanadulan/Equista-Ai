import {
  BookOpenIcon,
  MapPinIcon,
  PlusIcon,
  TagIcon,
  UserCircleIcon,
} from "@phosphor-icons/react/dist/ssr"
import { dateText } from "@/lib/workspace/dates"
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

export function ModerationScreen({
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
  const path = "/workspace/moderation"
  return (
    <>
      <PageHeading
        title="Moderation"
        detail="Review report listings and adjust their visibility."
      />
      <WorkflowFilters
        path={path}
        active={filter}
        items={[
          { value: null, label: "All listings" },
          { value: "visible", label: "Visible" },
          { value: "hidden", label: "Hidden" },
        ]}
      />
      {reports.length ? (
        <div className="demo-list">
          {reports.map((report) => (
            <Panel key={report.id} className="demo-moderation-card">
              <div className="demo-row">
                <span className="demo-mini-art">
                  <ItemArt listing={report} />
                </span>
                <div className="demo-row-text">
                  <h2>{report.title}</h2>
                  <p>{report.summary}</p>
                  <small>
                    {report.categoryName} · {report.zoneName} ·{" "}
                    {report.eventDate}
                  </small>
                </div>
                <div className="demo-tags">
                  <Status>{report.status}</Status>
                  <Status>{report.hidden ? "Hidden" : "Visible"}</Status>
                </div>
              </div>
              {report.reason && (
                <p className="demo-moderation-reason">{report.reason}</p>
              )}
              {report.canModerate ? (
                <ModerationForm
                  key={report.visibilityRevision}
                  id={report.id}
                  hidden={report.hidden}
                  revision={report.visibilityRevision}
                />
              ) : (
                <div className="demo-form-actions">
                  <Action variant={report.hidden ? "secondary" : "danger"} disabled>
                    {report.hidden ? "Restore listing" : "Hide listing"}
                  </Action>
                  <p className="demo-helper">Needs another custodian</p>
                </div>
              )}
            </Panel>
          ))}
        </div>
      ) : (
        <Feedback title="No listings in this view" />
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

export function StaffScreen({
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
  return (
    <>
      <PageHeading
        title="Staff roles"
        detail="Assign verified campus accounts to review claims or manage the workspace."
      />
      {accounts.length ? (
        <div className="demo-list">
          {accounts.map((account) => (
            <Panel key={account.id} className="demo-management-card">
              <div className="demo-row">
                <span
                  className={
                    "demo-row-icon tone-" +
                    (account.role === "Administrator"
                      ? "blue"
                      : account.role === "Custodian"
                        ? "green"
                        : "pink")
                  }
                >
                  <UserCircleIcon size={24} weight="duotone" aria-hidden />
                </span>
                <span className="demo-row-text">
                  <strong>{account.name}</strong>
                  <small>{account.email}</small>
                </span>
                <Status>{account.role}</Status>
                {account.id === currentId ? (
                  <span className="demo-helper">Current account</span>
                ) : (
                  <StaffRoleForm key={account.roleRevision} account={account} />
                )}
              </div>
            </Panel>
          ))}
        </div>
      ) : (
        <Feedback
          title="No campus accounts on this page"
          detail="Verified accounts appear after their first sign-in."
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

export function TaxonomyScreen({
  taxonomy,
  items,
  newId,
}: {
  taxonomy: Taxonomy
  items: TaxonomyItem[]
  newId: string
}) {
  const category = taxonomy === "categories"
  const title = category ? "Categories" : "Campus zones"
  const Icon = category ? TagIcon : MapPinIcon
  return (
    <>
      <PageHeading
        title={title}
        detail="Manage the options reporters can select. Retired options stay on existing reports."
      />
      <Panel className="demo-form-panel tone-blue">
        <h2>
          <PlusIcon size={20} weight="bold" aria-hidden />{" "}
          {category ? "Add a category" : "Add a campus zone"}
        </h2>
        <TaxonomyNameForm taxonomy={taxonomy} id={newId} />
      </Panel>
      <section>
        <div className="demo-section-title">
          <h2>{title} directory</h2>
          <Status tone="blue">{items.length + " total"}</Status>
        </div>
        {items.length ? (
          <div className="demo-list">
            {items.map((item) => (
              <Panel key={item.id} className="demo-management-card">
                <div className="demo-row">
                  <span
                    className={
                      "demo-row-icon tone-" + (category ? "pink" : "green")
                    }
                  >
                    <Icon size={22} weight="duotone" aria-hidden />
                  </span>
                  <span className="demo-row-text">
                    <strong>{item.name}</strong>
                  </span>
                  <Status>{item.active ? "Active" : "Retired"}</Status>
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
            title="No options yet"
            detail="Add the first option above."
          />
        )}
      </section>
    </>
  )
}

const actionTitles: Record<string, string> = {
  claim_status_changed: "Claim status changed",
  claim_submitted: "Claim submitted",
  handover_recorded: "Handover recorded",
  "matching.replay": "Matching job replay requested",
  report_created: "Report created",
  report_revised: "Report revised",
  report_status_changed: "Report status changed",
  report_visibility_changed: "Report visibility changed",
  role_changed: "Staff role changed",
  taxonomy_create: "Option created",
  taxonomy_rename: "Option renamed",
  taxonomy_retire: "Option retired",
}

const outcomeLabels: Record<string, string> = {
  active: "Active",
  claim_id: "Claim",
  from: "Previous value",
  from_hidden: "Previously hidden",
  job_id: "Matching job",
  kind: "Report type",
  linked_lost_verified: "Linked lost report verified",
  outcome: "Outcome",
  revision: "Revision",
  status: "Status",
  to: "New value",
  to_hidden: "Hidden",
}

export function auditAction(action: string) {
  return actionTitles[action] ?? action
}

export function AuditScreen({
  events,
  page,
  hasMore,
}: {
  events: StaffAuditEvent[]
  page: number
  hasMore: boolean
}) {
  return (
    <>
      <PageHeading
        title="Audit history"
        detail="Review changes to campus settings, reports, claims, and handovers."
      />
      {events.length ? (
        <div className="demo-list">
          {events.map((event) => (
            <Panel key={event.id} className="demo-management-card">
              <div className="demo-row">
                <span className="demo-row-icon tone-blue">
                  <BookOpenIcon size={21} aria-hidden />
                </span>
                <span className="demo-row-text">
                  <strong>{auditAction(event.action)}</strong>
                  <small>
                    {event.actor ?? "System"} ·{" "}
                    <time dateTime={new Date(event.at).toISOString()}>
                      {dateText(event.at, true, "Asia/Colombo")}
                    </time>
                  </small>
                </span>
              </div>
              <dl className="demo-facts demo-audit-facts">
                <div>
                  <dt>Record</dt>
                  <dd>
                    {event.subject} · {event.subjectId}
                  </dd>
                </div>
                {event.actorId && (
                  <div>
                    <dt>Actor ID</dt>
                    <dd>{event.actorId}</dd>
                  </div>
                )}
                {Object.entries(event.outcome).map(([key, value]) => (
                  <div key={key}>
                    <dt>{outcomeLabels[key] ?? key}</dt>
                    <dd>
                      {typeof value === "boolean"
                        ? value
                          ? "Yes"
                          : "No"
                        : value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Panel>
          ))}
        </div>
      ) : (
        <Feedback title="No audit events on this page" />
      )}
      <WorkflowPagination
        path="/workspace/admin/audit"
        page={page}
        hasMore={hasMore}
      />
    </>
  )
}
