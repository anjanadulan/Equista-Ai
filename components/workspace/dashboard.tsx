import { getTranslator } from "@/lib/i18n/server"
import { dateText } from "@/lib/workspace/dates"
import {
  ArchiveIcon,
  ArrowsClockwiseIcon,
  MapPinIcon,
  PlusIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react/dist/ssr"
import type { AdministratorHome, CustodianHome } from "@/app/workspace/(workspace)/dashboard/data"
import { ClaimRow } from "./claims"
import { HomeHeading, TaskList, type TaskItem } from "./dashboard-layout"
import { auditAction } from "./staff"
import { Stats } from "./stats"
import { ActionLink, EmptyState, MoreLink, SectionHeader } from "./ui"

export async function CustodianDashboard({ name, data }: { name: string; data: CustodianHome }) {
  const { t, number } = await getTranslator()
  const { counts, pending, approved } = data
  return (
    <div className="eq-home">
      <HomeHeading
        tone={counts.pending ? "lavender" : "mint"}
        greeting={t("dash.greeting", { name: name.split(" ")[0] })}
        title={counts.pending ? t("dash.claimsToCheck", { count: counts.pending }) : t("dash.noClaimsWaiting")}
        detail={counts.pending ? t("dash.custodianDetail") : undefined}
        action={
          <>
            {counts.pending > 0 && <ActionLink href="/workspace/review?filter=Pending">{t("dash.openClaims")}</ActionLink>}
            <ActionLink href="/workspace/desk/new" variant={counts.pending ? "secondary" : "primary"}>
              <PlusIcon size={18} weight="bold" aria-hidden />{t("dash.takeInItem")}
            </ActionLink>
          </>
        }
      />
      <section aria-labelledby="eq-work-title">
        <SectionHeader id="eq-work-title" title={t("dash.workToday")} />
        <Stats
          label={t("dash.workToday")}
          items={[
            { label: t("dash.pendingClaims"), value: number(counts.pending), caption: t("dash.captionPending"), href: "/workspace/review?filter=Pending" },
            { label: t("dash.readyForHandover"), value: number(counts.approved), caption: t("dash.captionApproved"), href: "/workspace/review?filter=Approved" },
            { label: t("dash.heldTooLong"), value: number(counts.due), caption: t("dash.captionHeldTooLong"), href: "/workspace/desk?view=due" },
            { label: t("dash.listingsToCheck"), value: number(counts.listings), caption: t("dash.captionListings"), href: "/workspace/moderation" },
          ]}
        />
      </section>
      <div className="eq-home-columns">
        <section aria-labelledby="eq-queue-title">
          <SectionHeader
            id="eq-queue-title"
            title={t("dash.oldestClaims")}
            action={<MoreLink href="/workspace/review">{t("dash.viewQueue")}</MoreLink>}
          />
          {pending.length ? (
            <div className="eq-list">
              {pending.map((claim) => <ClaimRow key={claim.id} claim={claim} staff />)}
            </div>
          ) : (
            <EmptyState compact art="done" title={t("dash.queueIsClear")} detail={t("dash.newOwnershipClaimsWillAppearHere")} />
          )}
        </section>
        <section aria-labelledby="eq-handover-title">
          <SectionHeader
            id="eq-handover-title"
            title={t("dash.readyForHandover")}
            action={<MoreLink href="/workspace/desk">{t("nav.desk")}</MoreLink>}
          />
          {approved.length ? (
            <div className="eq-list">
              {approved.map((claim) => <ClaimRow key={claim.id} claim={claim} staff />)}
            </div>
          ) : (
            <EmptyState compact art="box" title={t("dash.nothingToHandOver")} detail={t("dash.nothingToHandOverDetail")} />
          )}
        </section>
      </div>
    </div>
  )
}

export async function AdministratorDashboard({ name, data }: { name: string; data: AdministratorHome }) {
  const translator = await getTranslator()
  const { t, number, locale } = translator
  const { counts, failed, events } = data
  const tasks: TaskItem[] = []
  if (failed.count) {
    tasks.push({
      key: "matching",
      href: "/workspace/admin/matching",
      title: t(failed.more ? "dash.failedMatchingMany" : "dash.failedMatching", { count: failed.count }),
      detail: t("dash.failedMatchingDetail"),
      icon: <ArrowsClockwiseIcon size={24} weight="duotone" />,
      tone: "orange",
    })
  }
  if (!counts.categories) {
    tasks.push({
      key: "categories",
      href: "/workspace/admin/categories",
      title: t("dash.needCategories"),
      detail: t("dash.needCategoriesDetail"),
      icon: <SquaresFourIcon size={24} weight="duotone" />,
      tone: "lavender",
    })
  }
  if (!counts.zones) {
    tasks.push({
      key: "zones",
      href: "/workspace/admin/zones",
      title: t("dash.needZones"),
      detail: t("dash.needZonesDetail"),
      icon: <MapPinIcon size={24} weight="duotone" />,
      tone: "pink",
    })
  }
  if (!counts.storage) {
    tasks.push({
      key: "storage",
      href: "/workspace/desk/locations",
      title: t("dash.needStorage"),
      detail: t("dash.needStorageDetail"),
      icon: <ArchiveIcon size={24} weight="duotone" />,
      tone: "mint",
    })
  }

  return (
    <div className="eq-home">
      <HomeHeading
        tone={tasks.length ? "orange" : "mint"}
        greeting={t("dash.greeting", { name: name.split(" ")[0] })}
        title={tasks.length ? t("dash.needsAttentionCount", { count: tasks.length }) : t("dash.adminClear")}
        detail={t(tasks.length ? "dash.adminDetail" : "dash.adminClearDetail")}
        action={<ActionLink href="/workspace/admin/staff">{t("dash.manageStaffRoles")}</ActionLink>}
      />
      {tasks.length > 0 && (
        <section aria-labelledby="eq-attention-title">
          <SectionHeader id="eq-attention-title" title={t("dash.attention")} />
          <TaskList items={tasks} labelledBy="eq-attention-title" />
        </section>
      )}
      <section aria-labelledby="eq-setup-title">
        <SectionHeader id="eq-setup-title" title={t("dash.campusSetup")} />
        <Stats
          label={t("dash.campusSetup")}
          items={[
            { label: t("dash.campusAccounts"), value: number(counts.staff), caption: t("dash.captionStaff"), href: "/workspace/admin/staff" },
            { label: t("dash.activeCategories"), value: number(counts.categories), caption: t("dash.captionCategories"), href: "/workspace/admin/categories" },
            { label: t("dash.campusZones"), value: number(counts.zones), caption: t("dash.captionZones"), href: "/workspace/admin/zones" },
            { label: t("dash.storagePlaces"), value: number(counts.storage), caption: t("dash.captionStorage"), href: "/workspace/desk/locations" },
          ]}
        />
      </section>
      <section aria-labelledby="eq-activity-title">
        <SectionHeader
          id="eq-activity-title"
          title={t("dash.latestAuditEvents")}
          action={<MoreLink href="/workspace/admin/audit">{t("dash.viewAll")}</MoreLink>}
        />
        {events.length ? (
          <ul className="eq-home-activity" aria-labelledby="eq-activity-title">
            {events.map((event) => (
              <li key={event.id}>
                <strong>{auditAction(translator, event.action)}</strong>
                <span>{event.actor ?? t("dash.system")}</span>
                <span>{dateText(event.at, true, "Asia/Colombo", locale)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState compact art="box" title={t("dash.noRecordedEvents")} detail={t("dash.staffAndWorkflowChangesWillAppearHere")} />
        )}
      </section>
    </div>
  )
}
