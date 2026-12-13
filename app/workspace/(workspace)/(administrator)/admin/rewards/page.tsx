import { CheckCircleIcon, ClockIcon, XCircleIcon } from "@phosphor-icons/react/ssr"
import { requireViewer } from "@/lib/auth/viewer"
import { getTranslator, titled } from "@/lib/i18n/server"
import { isRewardStatus, rewardStatuses } from "@/lib/rewards/admin-model"
import { listAdminRewards } from "@/lib/rewards/admin-repository"
import { ActionLink, Feedback, PageHeading, Panel, StatCard, Status } from "@/components/workspace/ui"
import { WorkflowFilters, WorkflowPagination, selectedPage, workflowHref } from "@/components/workspace/workflow-list"
import { RewardReviewForm } from "./review-form"
import styles from "./reward-admin.module.css"

const path = "/workspace/admin/rewards"
const icons = [CheckCircleIcon, ClockIcon, XCircleIcon] as const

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

  return <>
    <PageHeading title={t("rewardAdmin.title")} detail={t("rewardAdmin.description")} action={
      <ActionLink href="/workspace/admin/audit" variant="secondary">{t("nav.auditTrail")}</ActionLink>
    } />
    <Panel className={styles.policy}>
      <div><strong>{t("rewardAdmin.program")}</strong><p className="eq-helper">{t("rewardAdmin.policy")}</p></div>
      <Status tone={summary.enabled ? "green" : "neutral"} translate={false}>
        {t(summary.enabled ? "rewardAdmin.enabled" : "rewardAdmin.paused")}
      </Status>
    </Panel>
    <div className={styles.stats}>
      {rewardStatuses.map((status, index) => {
        const Icon = icons[index]
        return <StatCard
        key={status}
        value={number(summary[status])}
        label={t(`rewardAdmin.status.${status}`)}
        tone={index === 0 ? "mint" : index === 1 ? "orange" : "lavender"}
        icon={<Icon size={22} weight="duotone" />}
        caption={null}
      />})}
    </div>
    <WorkflowFilters path={path} active={filter} items={[
      { value: null, label: t("rewardAdmin.all") },
      ...rewardStatuses.map((value) => ({ value, label: t(`rewardAdmin.status.${value}`) })),
    ]} />
    {rewards.length === 0 ? <Feedback title={t("rewardAdmin.empty")} detail={t("rewardAdmin.emptyDetail")} /> :
      <ul className={styles.queue}>
        {rewards.map((reward) => <li key={reward.id}>
          <Panel className={styles.credit}>
            <div className={styles.creditHead}>
              <div>
                <h2>{reward.title ?? t("rewardAdmin.unlistedItem")}</h2>
                <time className="eq-helper" dateTime={new Date(reward.at).toISOString()}>
                  {date(reward.at, { dateStyle: "medium", timeStyle: "short" })}
                </time>
              </div>
              <Status tone={reward.status === "active" ? "green" : "neutral"} translate={false}>
                {t(`rewardAdmin.status.${reward.status}`)}
              </Status>
            </div>
            <p className="eq-helper">{t("rewardAdmin.creditRef", { reference: reward.id })}</p>
            <p>{t("rewardAdmin.originalCredit", { points: number(reward.points) })}</p>
            {reward.status === "reversed" ? <p className="eq-helper">{t("rewardAdmin.final")}</p>
              : reward.canReview ? <RewardReviewForm handover={reward.id} status={reward.status} />
              : <p className="eq-helper">{t("rewardAdmin.independent")}</p>}
          </Panel>
        </li>)}
      </ul>}
    <WorkflowPagination path={path} filter={filter} page={page} hasMore={hasMore && page < 200} />
  </>
}
