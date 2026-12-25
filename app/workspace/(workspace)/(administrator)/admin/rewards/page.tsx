import { CaretDownIcon, PauseCircleIcon, TrophyIcon } from "@phosphor-icons/react/dist/ssr"
import { requireViewer } from "@/lib/auth/viewer"
import { getTranslator, titled } from "@/lib/i18n/server"
import { isRewardStatus, rewardStatuses } from "@/lib/rewards/admin-model"
import { listAdminRewards } from "@/lib/rewards/admin-repository"
import { Stats } from "@/components/workspace/stats"
import { EmptyState, PageHeading, Tag } from "@/components/workspace/ui"
import work from "@/components/workspace/work.module.css"
import { WorkflowFilters, WorkflowPagination, selectedPage, workflowHref } from "@/components/workspace/workflow-list"
import { RewardReviewForm } from "./review-form"

const path = "/workspace/admin/rewards"
const tones = { active: "mint", disputed: "orange", reversed: "lavender" } as const

export const generateMetadata = titled("rewardAdmin.title")

export default async function RewardAdminPage({ searchParams }: {
  searchParams: Promise<{ filter?: string | string[]; page?: string | string[] }>
}) {
  const params = await searchParams
  const filter = isRewardStatus(params.filter) ? params.filter : null
  const page = Math.min(200, selectedPage(params.page))
  const viewer = await requireViewer(workflowHref(path, filter, page), "Administrator")
  const { t, date, number } = await getTranslator()
  const { rewards, summary, hasMore } = await listAdminRewards(viewer.id, filter, page)

  return (
    <div className={work.page}>
      <PageHeading title={t("rewardAdmin.title")} detail={t("rewardAdmin.description")} />
      <section className={`${work.next} eq-pastel-${summary.enabled ? "mint" : "orange"}`} aria-labelledby="rewards-state">
        <span className={work.icon} aria-hidden>
          {summary.enabled ? <TrophyIcon size={30} weight="duotone" /> : <PauseCircleIcon size={30} weight="duotone" />}
        </span>
        <div>
          <h2 id="rewards-state">{t(summary.enabled ? "rewardAdmin.enabled" : "rewardAdmin.paused")}</h2>
          <p>{t("rewardAdmin.policy")}</p>
        </div>
      </section>
      <Stats
        label={t("rewardAdmin.title")}
        items={rewardStatuses.map((status) => ({
          value: number(summary[status]),
          label: t(`rewardAdmin.status.${status}`),
          caption: t(`rewardAdmin.meaning.${status}`),
        }))}
      />
      <WorkflowFilters path={path} active={filter} items={[
        { value: null, label: t("rewardAdmin.all") },
        ...rewardStatuses.map((value) => ({ value, label: t(`rewardAdmin.status.${value}`) })),
      ]} />
      {rewards.length === 0 ? (
        <EmptyState title={t("rewardAdmin.empty")} detail={t("rewardAdmin.emptyDetail")} />
      ) : (
        <ul className={work.rows}>
          {rewards.map((reward) => {
            const review = reward.status !== "reversed" && reward.canReview
            const row = (
              <>
                <span className={work.icon} aria-hidden><TrophyIcon size={24} weight="duotone" /></span>
                <span className={work.rowCopy}>
                  <strong>{reward.title ?? t("rewardAdmin.unlistedItem")}</strong>
                  <small>
                    <time dateTime={new Date(reward.at).toISOString()}>
                      {date(reward.at, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Colombo" })}
                    </time>
                    {" · "}{t("rewardAdmin.originalCredit", { points: number(reward.points) })}
                    {reward.status !== "reversed" && !review && <><br />{t("rewardAdmin.independent")}</>}
                  </small>
                </span>
                <span className={work.side}>
                  <Tag tone={tones[reward.status]}>{t(`rewardAdmin.status.${reward.status}`)}</Tag>
                  {review && t("rewardAdmin.review")}
                </span>
              </>
            )
            return review ? (
              <li key={reward.id} className={work.foldRow}>
                <details className={work.fold}>
                  <summary>{row}<CaretDownIcon className={work.caret} size={16} aria-hidden /></summary>
                  <div className={work.foldBody}>
                    <p className={work.note}>{t("rewardAdmin.creditRef", { reference: reward.id })}</p>
                    <RewardReviewForm handover={reward.id} status={reward.status} />
                  </div>
                </details>
              </li>
            ) : <li key={reward.id} className={work.row}>{row}</li>
          })}
        </ul>
      )}
      <WorkflowPagination path={path} filter={filter} page={page} hasMore={hasMore && page < 200} />
    </div>
  )
}
