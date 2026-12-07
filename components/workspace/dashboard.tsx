import { getTranslator } from "@/lib/i18n/server"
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

export async function StaffDashboard({ data }: { data: DashboardData }) {
  const translator = await getTranslator()
  const { t, locale, number } = translator
  const custodian = data.role === "Custodian"
  const features = custodian
    ? [
        {
          label: t("dash.pendingClaims"),
          count: data.counts.pending,
          icon: ClipboardTextIcon,
          tone: "pink",
          href: "/workspace/review",
        },
        {
          label: t("dash.readyForHandover"),
          count: data.counts.approved,
          icon: CheckCircleIcon,
          tone: "blue",
          href: "/workspace/review",
        },
        {
          label: t("dash.hiddenListings"),
          count: data.counts.hidden,
          icon: ShieldCheckIcon,
          tone: "green",
          href: "/workspace/moderation",
        },
      ]
    : [
        {
          label: t("dash.campusAccounts"),
          count: data.counts.staff,
          icon: UserListIcon,
          tone: "pink",
          href: "/workspace/admin/staff",
        },
        {
          label: t("dash.activeCategories"),
          count: data.counts.categories,
          icon: TagIcon,
          tone: "blue",
          href: "/workspace/admin/categories",
        },
        {
          label: t("dash.campusZones"),
          count: data.counts.zones,
          icon: MapPinIcon,
          tone: "green",
          href: "/workspace/admin/zones",
        },
      ]

  return (
    <>
      <PageHeading
        title={t("dash.greeting", { name: data.name.split(" ")[0] })}
        action={<ActionLink href="/workspace/reports">{t("dash.myReports")}</ActionLink>}
        detail={
          custodian
            ? t("dash.reviewOwnershipClaimsAndHelpBelongingsGet")
            : t("dash.manageAccessAndKeepYourCampusDirectory")
        }
      />
      <section className="eq-dashboard-top" aria-label={t("dash.workspaceOverview")}>
        <div className="eq-hero tone-yellow">
          <div className="eq-hero-content">
            <div className="eq-hero-label">
              <CompassIcon weight="fill" size={18} aria-hidden />
              {custodian ? t("dash.custodianWorkspace") : t("dash.administration")}
            </div>
            <h2>
              {custodian ? t("dash.helpAReturnHappen") : t("dash.keepCampusOrganized")}
            </h2>
            <p>
              {custodian
                ? t("dash.checkEvidenceAndMoveVerifiedClaimsTo")
                : t("dash.manageWhoCanAccessTheToolsAnd")}
            </p>
            <ActionLink href={custodian ? "/workspace/review" : "/workspace/admin/staff"}>
              <ArrowRightIcon size={17} aria-hidden />
              {custodian ? t("dash.openReviewQueue") : t("dash.manageStaffRoles")}
            </ActionLink>
          </div>
          <div className="eq-hero-orbit" aria-hidden />
          <SparkleIcon
            className="eq-hero-sparkle"
            size={52}
            weight="fill"
            aria-hidden
          />
          <Mascot eager />
        </div>
        <div className="eq-hero-aside tone-pink">
          <span className="eq-tile-icon">
            <TrophyIcon size={25} weight="duotone" aria-hidden />
          </span>
          <h2>{custodian ? t("dash.handoverDesk") : t("dash.campusActivity")}</h2>
          <div className="eq-big-count">
            {number(custodian ? data.counts.approved : data.counts.audit)}
            <small>{custodian ? t("dash.ready") : t("dash.events")}</small>
          </div>
          <p>
            {custodian
              ? t("dash.approvedClaimsReadyForAVerifiedRelease")
              : t("dash.reviewChangesToReportsClaimsAndCampus")}
          </p>
          <Link
            className="eq-text-link"
            href={custodian ? "/workspace/review" : "/workspace/admin/audit"}
          >
            {custodian ? t("dash.viewClaims") : t("dash.viewAuditTrail")}{" "}
            <ArrowRightIcon size={16} aria-hidden />
          </Link>
        </div>
      </section>
      <div className="eq-stat-grid">
        {features.map(({ label, count, icon: Icon, tone, href }) => (
          <Link key={label} className={"eq-stat tone-" + tone} href={href}>
            <span className="eq-tile-icon">
              <Icon size={22} weight="duotone" aria-hidden />
            </span>
            <span>
              <strong>{number(count)}</strong>
              <small>{label}</small>
            </span>
            <ArrowRightIcon className="eq-stat-arrow" size={17} aria-hidden />
          </Link>
        ))}
      </div>
      {custodian ? (
        <section>
          <div className="eq-section-title">
            <h2>{t("dash.latestClaims")}</h2>
            <Link className="eq-text-link" href="/workspace/review">
              {t("dash.viewQueue")}{" "} <ArrowRightIcon size={15} aria-hidden />
            </Link>
          </div>
          {data.claims.length ? (
            <div className="eq-list">
              {data.claims.map((claim) => (
                <ClaimRow key={claim.id} claim={claim} staff />
              ))}
            </div>
          ) : (
            <Feedback
              title={t("dash.queueIsClear")}
              detail={t("dash.newOwnershipClaimsWillAppearHere")}
            />
          )}
        </section>
      ) : (
        <section>
          <div className="eq-section-title">
            <h2>{t("dash.latestAuditEvents")}</h2>
            <Link className="eq-text-link" href="/workspace/admin/audit">
              {t("dash.viewAll")}{" "} <ArrowRightIcon size={15} aria-hidden />
            </Link>
          </div>
          {data.events.length ? (
            <div className="eq-list">
              {data.events.map((event) => (
                <Panel key={event.id} className="eq-row">
                  <span className="eq-row-icon tone-blue">
                    <ShieldCheckIcon size={20} aria-hidden />
                  </span>
                  <span className="eq-row-text">
                    <strong>{auditAction(translator, event.action)}</strong>
                    <small>
                      {event.actor ?? t("dash.system")} ·{" "}
                      {dateText(event.at, true, "Asia/Colombo", locale)}
                    </small>
                  </span>
                </Panel>
              ))}
            </div>
          ) : (
            <Feedback
              title={t("dash.noRecordedEvents")}
              detail={t("dash.staffAndWorkflowChangesWillAppearHere")}
            />
          )}
        </section>
      )}
    </>
  )
}
