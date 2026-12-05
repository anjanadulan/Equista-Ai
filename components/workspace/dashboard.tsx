import Link from "next/link"
import { dateText } from "@/lib/workspace/dates"
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ClipboardTextIcon,
  CompassIcon,
  MapPinIcon,
  ShieldCheckIcon,
  SparkleIcon,
  TagIcon,
  TrophyIcon,
  UserListIcon,
} from "@phosphor-icons/react/dist/ssr"
import type { ClaimSummary } from "@/lib/claims/model"
import type { StaffAuditEvent } from "@/lib/staff/repository"
import { ClaimRow } from "./claims"
import { auditAction } from "./staff"
import { ActionLink, Feedback, Mascot, PageHeading, Panel } from "./ui"

type DashboardData =
  | {
      role: "Custodian"
      name: string
      counts: { pending: number; approved: number; hidden: number }
      claims: ClaimSummary[]
    }
  | {
      role: "Administrator"
      name: string
      counts: {
        staff: number
        categories: number
        zones: number
        audit: number
      }
      events: StaffAuditEvent[]
    }

export function StaffDashboard({ data }: { data: DashboardData }) {
  const custodian = data.role === "Custodian"
  const features = custodian
    ? [
        {
          label: "Pending claims",
          count: data.counts.pending,
          icon: ClipboardTextIcon,
          tone: "pink",
          href: "/workspace/review",
        },
        {
          label: "Ready for handover",
          count: data.counts.approved,
          icon: CheckCircleIcon,
          tone: "blue",
          href: "/workspace/review",
        },
        {
          label: "Hidden listings",
          count: data.counts.hidden,
          icon: ShieldCheckIcon,
          tone: "green",
          href: "/workspace/moderation",
        },
      ]
    : [
        {
          label: "Campus accounts",
          count: data.counts.staff,
          icon: UserListIcon,
          tone: "pink",
          href: "/workspace/admin/staff",
        },
        {
          label: "Active categories",
          count: data.counts.categories,
          icon: TagIcon,
          tone: "blue",
          href: "/workspace/admin/categories",
        },
        {
          label: "Campus zones",
          count: data.counts.zones,
          icon: MapPinIcon,
          tone: "green",
          href: "/workspace/admin/zones",
        },
      ]

  return (
    <>
      <PageHeading
        title={"Good to see you, " + data.name.split(" ")[0] + "."}
        action={<ActionLink href="/workspace/reports">My reports</ActionLink>}
        detail={
          custodian
            ? "Review ownership claims and help belongings get back to their owners."
            : "Manage access and keep your campus directory up to date."
        }
      />
      <section className="demo-dashboard-top" aria-label="Workspace overview">
        <div className="demo-hero tone-yellow">
          <div className="demo-hero-content">
            <div className="demo-hero-label">
              <CompassIcon weight="fill" size={18} aria-hidden />
              {custodian ? "Custodian workspace" : "Administration"}
            </div>
            <h2>
              {custodian ? "Help a return happen." : "Keep campus organized."}
            </h2>
            <p>
              {custodian
                ? "Check evidence and move verified claims to handover."
                : "Manage who can access the tools and where reports belong."}
            </p>
            <ActionLink href={custodian ? "/workspace/review" : "/workspace/admin/staff"}>
              <ArrowRightIcon size={17} aria-hidden />
              {custodian ? "Open review queue" : "Manage staff roles"}
            </ActionLink>
          </div>
          <div className="demo-hero-orbit" aria-hidden />
          <SparkleIcon
            className="demo-hero-sparkle"
            size={52}
            weight="fill"
            aria-hidden
          />
          <Mascot eager />
        </div>
        <div className="demo-hero-aside tone-pink">
          <span className="demo-tile-icon">
            <TrophyIcon size={25} weight="duotone" aria-hidden />
          </span>
          <h2>{custodian ? "Handover desk" : "Campus activity"}</h2>
          <div className="demo-big-count">
            {custodian ? data.counts.approved : data.counts.audit}
            <small>{custodian ? "ready" : "events"}</small>
          </div>
          <p>
            {custodian
              ? "Approved claims ready for a verified release."
              : "Review changes to reports, claims, and campus settings."}
          </p>
          <Link
            className="demo-text-link"
            href={custodian ? "/workspace/review" : "/workspace/admin/audit"}
          >
            {custodian ? "View claims" : "View audit trail"}{" "}
            <ArrowRightIcon size={16} aria-hidden />
          </Link>
        </div>
      </section>
      <div className="demo-stat-grid">
        {features.map(({ label, count, icon: Icon, tone, href }) => (
          <Link key={label} className={"demo-stat tone-" + tone} href={href}>
            <span className="demo-tile-icon">
              <Icon size={22} weight="duotone" aria-hidden />
            </span>
            <span>
              <strong>{count}</strong>
              <small>{label}</small>
            </span>
            <ArrowRightIcon className="demo-stat-arrow" size={17} aria-hidden />
          </Link>
        ))}
      </div>
      {custodian ? (
        <section>
          <div className="demo-section-title">
            <h2>Latest claims</h2>
            <Link className="demo-text-link" href="/workspace/review">
              View queue <ArrowRightIcon size={15} aria-hidden />
            </Link>
          </div>
          {data.claims.length ? (
            <div className="demo-list">
              {data.claims.map((claim) => (
                <ClaimRow key={claim.id} claim={claim} staff />
              ))}
            </div>
          ) : (
            <Feedback
              title="Queue is clear"
              detail="New ownership claims will appear here."
            />
          )}
        </section>
      ) : (
        <section>
          <div className="demo-section-title">
            <h2>Latest audit events</h2>
            <Link className="demo-text-link" href="/workspace/admin/audit">
              View all <ArrowRightIcon size={15} aria-hidden />
            </Link>
          </div>
          {data.events.length ? (
            <div className="demo-list">
              {data.events.map((event) => (
                <Panel key={event.id} className="demo-row">
                  <span className="demo-row-icon tone-blue">
                    <ShieldCheckIcon size={20} aria-hidden />
                  </span>
                  <span className="demo-row-text">
                    <strong>{auditAction(event.action)}</strong>
                    <small>
                      {event.actor ?? "System"} ·{" "}
                      {dateText(event.at, true, "Asia/Colombo")}
                    </small>
                  </span>
                </Panel>
              ))}
            </div>
          ) : (
            <Feedback
              title="No recorded events"
              detail="Staff and workflow changes will appear here."
            />
          )}
        </section>
      )}
    </>
  )
}
