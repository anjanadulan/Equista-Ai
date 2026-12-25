import Link from "next/link"
import {
  BellRingingIcon,
  CalendarBlankIcon,
  ClipboardTextIcon,
  HandHeartIcon,
  HourglassMediumIcon,
  MapPinIcon,
  PackageIcon,
  SparkleIcon,
} from "@phosphor-icons/react/dist/ssr"
import type { ReporterHome } from "@/app/workspace/(workspace)/dashboard/data"
import { getTranslator } from "@/lib/i18n/server"
import type { MessageKey, Translator } from "@/lib/i18n/messages"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import {
  StartCards,
  StepExplainer,
  TaskList,
  type TaskItem,
} from "./dashboard-layout"
import { EmptyState, ItemArt, MoreLink, SectionHeader, Status, Stepper } from "./ui"

type HomeReport = ReporterHome["shown"][number]

const steps = [
  "dash.stepReported",
  "dash.stepMatch",
  "dash.stepClaim",
  "dash.stepReturned",
] as const satisfies readonly MessageKey[]

export function firstSteps(t: Translator["t"]) {
  return [
    { title: t("dash.firstStep1"), detail: t("dash.firstStep1Detail"), icon: <ClipboardTextIcon size={28} weight="duotone" />, tone: "lavender" as const },
    { title: t("dash.firstStep2"), detail: t("dash.firstStep2Detail"), icon: <SparkleIcon size={28} weight="duotone" />, tone: "orange" as const },
    { title: t("dash.firstStep3"), detail: t("dash.firstStep3Detail"), icon: <HandHeartIcon size={28} weight="duotone" />, tone: "mint" as const },
  ]
}

function attention(data: ReporterHome, t: Translator["t"]): TaskItem[] {
  const named = <T extends { title: string; summary?: string }>(item: T) => localizePhotoOnly(item, t).title
  return [
    ...data.approved.map((claim) => ({
      key: claim.id,
      href: "/workspace/claims/" + claim.id,
      title: t("dash.readyToCollect", { title: claim.title }),
      detail: t("dash.readyToCollectDetail"),
      icon: <PackageIcon size={24} weight="duotone" />,
      tone: "mint" as const,
    })),
    ...data.withMatches.slice(0, 3).map((report) => ({
      key: report.id,
      href: "/workspace/reports/" + report.id + "#report-matches",
      title: t("dash.matchCount", { count: report.matchCount }),
      detail: t("dash.forReport", { title: named(report) }),
      icon: <SparkleIcon size={24} weight="duotone" />,
      tone: "orange" as const,
    })),
    ...(data.unread
      ? [{
          key: "unread",
          href: "/workspace/inbox",
          title: t("dash.unreadCount", { count: data.unread }),
          detail: t("dash.unreadDetail"),
          icon: <BellRingingIcon size={24} weight="duotone" />,
          tone: "pink" as const,
        }]
      : []),
    ...data.pending.map((claim) => ({
      key: claim.id,
      href: "/workspace/claims/" + claim.id,
      title: t("dash.claimWaiting", { title: claim.title }),
      detail: t("dash.claimWaitingDetail"),
      icon: <HourglassMediumIcon size={24} weight="duotone" />,
      tone: "lavender" as const,
      quiet: true,
    })),
  ]
}

function progress(report: HomeReport): { current: number; status: MessageKey } {
  if (report.hidden) return { current: 0, status: report.held ? "dash.statusHeld" : "dash.statusHidden" }
  if (report.claimStatus === "Approved") return { current: 3, status: "dash.statusApproved" }
  if (report.claimStatus === "Pending") return { current: 2, status: "dash.statusClaimed" }
  if (report.matchCount) return { current: 1, status: "dash.statusMatch" }
  const searching = report.matchingState === "queued" || report.matchingState === "processing"
  return { current: 0, status: searching ? "dash.statusSearching" : "dash.statusNoMatch" }
}

function ReportProgress({ report, t }: { report: HomeReport; t: Translator["t"] }) {
  const { title } = localizePhotoOnly(report, t)
  const { current, status } = progress(report)
  return (
    <li className="eq-progress-card">
      <div className="eq-progress-head">
        <div>
          <h3><Link href={"/workspace/reports/" + report.id}>{title}</Link></h3>
          <p>{t(status)}</p>
        </div>
        <Status>{report.kind}</Status>
      </div>
      <Stepper size="small" label={t("dash.progressOf", { title })} steps={steps.map((step) => t(step))} current={current} />
    </li>
  )
}

export async function ReporterDashboard({ name, data }: { name: string; data: ReporterHome }) {
  const { t, date } = await getTranslator()
  const tasks = attention(data, t)

  return (
    <div className="eq-home">
      <section className="eq-home-start" aria-labelledby="eq-home-title">
        <header>
          <p className="eq-home-greeting">{t("dash.greeting", { name: name.split(" ")[0] })}</p>
          <h1 id="eq-home-title">{t("nav.whatHappened")}</h1>
        </header>
        <StartCards t={t} />
      </section>

      {data.firstVisit && <StepExplainer title={t("dash.firstTitle")} steps={firstSteps(t)} />}

      {(!data.firstVisit || tasks.length > 0) && (
        <div className="eq-home-columns">
          <section aria-labelledby="eq-attention-title">
            <SectionHeader id="eq-attention-title" title={t("dash.attention")} />
            {tasks.length ? (
              <TaskList items={tasks} labelledBy="eq-attention-title" />
            ) : (
              <EmptyState compact art="done" title={t("dash.allClear")} detail={t("dash.allClearDetail")} />
            )}
          </section>
          <section aria-labelledby="eq-open-title">
            <SectionHeader
              id="eq-open-title"
              title={t("dash.myOpenReports")}
              action={<MoreLink href="/workspace/reports">{t("dash.allReports")}</MoreLink>}
            />
            {data.shown.length ? (
              <ul className="eq-progress-list">
                {data.shown.map((report) => <ReportProgress key={report.id} report={report} t={t} />)}
              </ul>
            ) : (
              <EmptyState compact art="box" title={t("dash.noOpenReports")} detail={t("dash.noOpenReportsDetail")} />
            )}
          </section>
        </div>
      )}

      <section aria-labelledby="eq-recent-title">
        <SectionHeader
          id="eq-recent-title"
          title={t("dash.recentFinds")}
          action={<MoreLink href="/workspace/search?kind=Found">{t("dash.browseAll")}</MoreLink>}
        />
        {data.finds.length ? (
          <ul className="eq-find-grid">
            {data.finds.map((found) => {
              const listing = localizePhotoOnly(found, t)
              return (
                <li key={listing.id}>
                  <Link className="eq-find" href={"/workspace/search/" + listing.id}>
                    <ItemArt listing={found} />
                    <span className="eq-find-copy">
                      <strong>{listing.title}</strong>
                      <small>
                        <span><MapPinIcon size={16} aria-hidden />{listing.zoneName}</span>
                        <span>
                          <CalendarBlankIcon size={16} aria-hidden />
                          <time dateTime={listing.eventDate}>
                            {date(listing.eventDate, { month: "short", day: "numeric", timeZone: "UTC" })}
                          </time>
                        </span>
                      </small>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState compact title={t("dash.noItemsFoundYet")} detail={t("dash.newFoundItemsWillAppearHere")} />
        )}
      </section>
    </div>
  )
}
