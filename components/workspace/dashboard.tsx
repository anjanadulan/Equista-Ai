import { getTranslator } from "@/lib/i18n/server"
import { dateText } from "@/lib/workspace/dates"
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ClipboardTextIcon,
  MapPinIcon,
  ShieldCheckIcon,
  TagIcon,
  ClockCounterClockwiseIcon,
  PackageIcon,
  UserListIcon,
} from "@phosphor-icons/react/dist/ssr"
import type { ClaimSummary } from "@/lib/claims/model"
import type { StaffAuditEvent } from "@/lib/staff/repository"
import { ClaimRow } from "./claims"
import { auditAction } from "./staff"
import { MotionList } from "@/components/ui/motion-list"
import { DashboardHero, DashboardLayout, DashboardShortcut } from "./dashboard-layout"
import { ActionLink, Feedback, Panel, StatCard, type PastelTone } from "./ui"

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
  const features: { label: string; caption: string; count: number; icon: typeof TagIcon; tone: PastelTone; href: string }[] = custodian
    ? [
        {
          label: t("dash.pendingClaims"),
          caption: t("dash.captionPending"),
          count: data.counts.pending,
          icon: ClipboardTextIcon,
          tone: "lavender",
          href: "/workspace/review",
        },
        {
          label: t("dash.readyForHandover"),
          caption: t("dash.captionApproved"),
          count: data.counts.approved,
          icon: CheckCircleIcon,
          tone: "orange",
          href: "/workspace/review?filter=Approved",
        },
        {
          label: t("dash.hiddenListings"),
          caption: t("dash.captionHidden"),
          count: data.counts.hidden,
          icon: ShieldCheckIcon,
          tone: "pink",
          href: "/workspace/moderation?filter=hidden",
        },
      ]
    : [
        {
          label: t("dash.campusAccounts"),
          caption: t("dash.captionStaff"),
          count: data.counts.staff,
          icon: UserListIcon,
          tone: "lavender",
          href: "/workspace/admin/staff",
        },
        {
          label: t("dash.activeCategories"),
          caption: t("dash.captionCategories"),
          count: data.counts.categories,
          icon: TagIcon,
          tone: "orange",
          href: "/workspace/admin/categories",
        },
        {
          label: t("dash.campusZones"),
          caption: t("dash.captionZones"),
          count: data.counts.zones,
          icon: MapPinIcon,
          tone: "pink",
          href: "/workspace/admin/zones",
        },
      ]

  const primaryHref = custodian ? "/workspace/review" : "/workspace/admin/staff"
  const activityHref = custodian ? "/workspace/review" : "/workspace/admin/audit"

  return (
    <DashboardLayout
      translator={translator}
      hero={
        <DashboardHero
          greeting={t("dash.greeting", { name: data.name.split(" ")[0] })}
          title={custodian ? t("dash.helpAReturnHappen") : t("dash.keepCampusOrganized")}
          detail={custodian ? t("dash.checkEvidenceAndMoveVerifiedClaimsTo") : t("dash.manageWhoCanAccessTheToolsAnd")}
          href={primaryHref}
          action={
            <><ArrowRightIcon size={17} aria-hidden />{custodian ? t("dash.openReviewQueue") : t("dash.manageStaffRoles")}</>
          }
        />
      }
      stats={features.map(({ label, caption, count, icon: Icon, tone, href }) => (
        <StatCard
          key={href + label}
          label={label}
          value={number(count)}
          icon={<Icon size={23} weight="duotone" />}
          tone={tone}
          href={href}
          caption={caption}
        />
      ))}
      content={
        <section aria-labelledby="eq-shortcuts-title">
          <h2 id="eq-shortcuts-title" className="eq-dashboard-heading">{t("dash.quickActions")}</h2>
          <div className="eq-dashboard-shortcuts">
            <DashboardShortcut
              title={custodian ? t("dash.handoverDesk") : t("dash.viewAuditTrail")}
              detail={custodian ? t("dash.approvedClaimsReadyForAVerifiedRelease") : t("dash.auditEventCount", { count: data.counts.audit })}
              href={custodian ? "/workspace/desk" : "/workspace/admin/audit"}
              tone="lavender"
              icon={custodian ? <PackageIcon size={65} weight="duotone" /> : <ClockCounterClockwiseIcon size={65} weight="duotone" />}
            />
            <DashboardShortcut
              title={t("dash.myReports")}
              detail={t("dash.searchCampusReportsAndManageYourLost")}
              href="/workspace/reports"
              tone="mint"
              icon={<ClipboardTextIcon size={65} weight="duotone" />}
            />
          </div>
        </section>
      }
      recent={
        <section aria-labelledby="eq-recent-title">
          <h2 id="eq-recent-title" className="eq-dashboard-heading">
            {custodian ? t("dash.latestClaims") : t("dash.latestAuditEvents")}
          </h2>
          <div className="eq-dashboard-recent">
            {custodian ? (
              <MotionList
                className="eq-dashboard-recent-list"
                empty={<Feedback title={t("dash.queueIsClear")} detail={t("dash.newOwnershipClaimsWillAppearHere")} />}
              >
                {data.claims.map((claim) => <ClaimRow key={claim.id} claim={claim} staff />)}
              </MotionList>
            ) : (
              <MotionList
                className="eq-dashboard-recent-list"
                empty={<Feedback title={t("dash.noRecordedEvents")} detail={t("dash.staffAndWorkflowChangesWillAppearHere")} />}
              >
                {data.events.map((event) => (
                  <Panel key={event.id} className="eq-row">
                    <span className="eq-row-icon tone-blue">
                      <ShieldCheckIcon size={20} aria-hidden />
                    </span>
                    <span className="eq-row-text">
                      <strong>{auditAction(translator, event.action)}</strong>
                      <small>
                        {event.actor ?? t("dash.system")} · {dateText(event.at, true, "Asia/Colombo", locale)}
                      </small>
                    </span>
                  </Panel>
                ))}
              </MotionList>
            )}
            <ActionLink href={activityHref}>{custodian ? t("dash.viewQueue") : t("dash.viewAll")}</ActionLink>
          </div>
        </section>
      }
    />
  )
}
