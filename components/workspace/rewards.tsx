import { displayValue } from "@/lib/i18n/labels"
import { createTranslator, type Translator } from "@/lib/i18n/messages"
import {
  FlagPennantIcon,
  HandHeartIcon,
  ShieldCheckIcon,
  SparkleIcon,
  TrophyIcon,
} from "@phosphor-icons/react/ssr"
import type { RewardsDashboard } from "@/lib/rewards/model"
import { Feedback, Mascot, PageHeading, Panel, Status } from "./ui"
import {
  ParticipationForm,
  type ParticipationAction,
} from "./rewards-participation"
import styles from "./rewards.module.css"

type ActiveRewards = Extract<RewardsDashboard, { enabled: true }>

function Badges({
  badges,
  returns,
  translator,
}: Pick<ActiveRewards, "badges" | "returns"> & { translator: Translator }) {
  const { t } = translator
  return (
    <section aria-labelledby="rewards-badges">
      <div className="eq-section-title">
        <h2 id="rewards-badges">{t("rewards.yourBadges")}</h2>
        <Status tone="blue">{t("rewards.badgesEarned", { earned: badges.filter((badge) => badge.earned).length, total: badges.length })}</Status>
      </div>
      <div className="eq-detail-columns">
        {badges.map(({ name, earned, target }) => {
          const first = name === "First Return"
          const Icon = first ? SparkleIcon : TrophyIcon
          return (
            <Panel
              key={name}
              className={`eq-badge tone-${first ? "pink" : "blue"}`}
            >
              <span className="eq-badge-medal">
                <Icon size={36} weight="duotone" aria-hidden />
              </span>
              <div>
                <Status tone={earned ? "green" : "neutral"}>
                  {earned ? t("rewards.earned") : t("rewards.inProgress")}
                </Status>
                <h3>{displayValue(translator, name)}</h3>
                <p>
                  {t("rewards.badgeProgress", { current: Math.min(returns, target), count: target })}
                </p>
              </div>
            </Panel>
          )
        })}
      </div>
    </section>
  )
}

function History({ entries, translator }: { entries: ActiveRewards["history"]; translator: Translator }) {
  const { t, date, number } = translator
  return (
    <section aria-labelledby="rewards-history">
      <div className="eq-section-title">
        <h2 id="rewards-history">{t("rewards.recentPointsActivity")}</h2>
        <Status>{t("rewards.onlyYou")}</Status>
      </div>
      {entries.length === 0 ? (
        <Feedback
          title={t("rewards.yourFirstReturnStartsHere")}
          detail={t("rewards.foundSomethingOnCampusReportItAnd")}
          href="/workspace/reports/new"
          linkLabel={t("rewards.reportAFoundItem")}
        />
      ) : (
        <ul className="eq-list" aria-label={t("rewards.yourRecentPointsEntries")}>
          {entries.map(({ kind, at, points, status }, index) => (
            <li className="eq-panel eq-row" key={`${at}-${kind}-${index}`}>
              <span className="eq-row-text">
                <strong>
                  {kind === "reversal"
                    ? t("rewards.creditReversed")
                    : status === "disputed"
                      ? t("rewards.returnUnderReview")
                      : status === "reversed"
                        ? t("rewards.originalReturnCredit")
                        : t("rewards.staffConfirmedReturn")}
                </strong>
                <small>
                  <time dateTime={at}>
                    {date(at, { month: "short", day: "numeric", year: "numeric" })}
                  </time>
                  {kind === "return" && status === "disputed"
                    ? t("rewards.notCountedWhileUnderReview")
                    : ""}
                  {kind === "return" && status === "reversed"
                    ? t("rewards.reversed")
                    : ""}
                </small>
              </span>
              <Status
                tone={
                  kind === "return" && status === "active" ? "green" : "neutral"
                }
              >
                {t("rewards.pointChange", { points: number(points, { signDisplay: "exceptZero" }) })}
              </Status>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function RewardsScreen({
  rewards,
  changeParticipation,
  translator = createTranslator("en"),
}: {
  rewards: RewardsDashboard
  translator?: Translator
  changeParticipation: ParticipationAction
}) {
  const { t, date, number } = translator
  if (!rewards.enabled) {
    return (
      <>
        <PageHeading title={t("rewards.returnRewards")} />
        <Feedback
          title={t("rewards.campusRewardsArenTEnabled")}
          detail={t("rewards.youCanStillReportAFoundItem")}
          href="/workspace/reports/new"
          linkLabel={t("rewards.reportAFoundItem")}
        />
        <ParticipationForm paused changeParticipation={changeParticipation} />
      </>
    )
  }
  const month = date(rewards.month + "-01T00:00:00Z", { month: "long", year: "numeric" })
  const { campus } = rewards
  return (
    <>
      <PageHeading
        title={t("rewards.returnRewards")}
        detail={t("rewards.aLittleRecognitionForHelpingCampusBelongings")}
      />
      <section
        className="eq-hero eq-reward-hero tone-yellow"
        aria-label={t("rewards.myImpact")}
      >
        <div className="eq-hero-content">
          <div className="eq-hero-label">
            <HandHeartIcon size={20} weight="duotone" aria-hidden /> {" "}{t("rewards.myImpact")}
          </div>
          <h2>{t("rewards.pointsTotal", { count: rewards.points })}</h2>
          <p>
            <strong>
              {t("rewards.verifiedReturns", { count: rewards.returns })}
            </strong>
          </p>
          <p className={styles.heroDetail}>
            {t("rewards.youEarn10PointsWhenStaffConfirm")}
          </p>
        </div>
        <div className="eq-hero-orbit" aria-hidden />
        <Mascot />
      </section>

      <Badges translator={translator} badges={rewards.badges} returns={rewards.returns} />

      <section aria-labelledby="community-title">
        <div className="eq-section-title">
          <h2 id="community-title">{t("rewards.aroundCampus")}</h2>
          <span className={styles.month}>{month}</span>
        </div>
        <div className="eq-detail-columns">
          <Panel className={`eq-detail-panel ${styles.goal}`}>
            <span className="eq-tile-icon">
              <FlagPennantIcon size={24} weight="duotone" aria-hidden />
            </span>
            <h3>{t("rewards.monthlyReturnGoal")}</h3>
            <p>
              {t("rewards.everyPointsEligibleReturnCountsEvenIf")}
            </p>
            <p className={styles.total}>
              {t("rewards.returnGoalProgress", { current: campus.returns, target: campus.target })}
            </p>
            <div className="eq-reward-progress">
              <progress
                value={Math.min(campus.returns, campus.target)}
                max={campus.target}
                aria-label={t("rewards.monthlyCampusReturnGoal")}
                aria-valuetext={t("rewards.returnsReturnsTowardAGoalOfTarget", { returns: campus.returns, target: campus.target })}
              />
            </div>
            <p>
              {campus.returns >= campus.target
                ? t("rewards.goalReachedEveryReturnFromHereIs")
                : campus.returns === 0
                  ? t("rewards.aNewMonthTheFirstReturnGets")
                  : t("rewards.value1MoreToReachThisMonthS", { value1: campus.target - campus.returns })}
            </p>
          </Panel>
          <Panel className={`eq-detail-panel ${styles.board}`}>
            <span className="eq-tile-icon tone-blue">
              <TrophyIcon size={24} weight="duotone" aria-hidden />
            </span>
            <h3>{t("rewards.campusLeaderboard")}</h3>
            {rewards.boardVisible ? (
              <>
                <p>{t("rewards.rankedByMonthlyPointsEqualScoresShare")}</p>
                <table className={styles.table}>
                  <caption className="eq-sr-only">
                    {t("rewards.leaderboardMonth", { month })}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{t("rewards.rank")}</th>
                      <th scope="col">{t("rewards.campusAlias")}</th>
                      <th scope="col">{t("rewards.points2")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rewards.board.map((row) => (
                      <tr key={row.alias}>
                        <td>{number(row.rank)}</td>
                        <th scope="row">
                          {row.alias}
                          <small>{displayValue(translator, row.badge)}</small>
                        </th>
                        <td>{number(row.points)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <div className={styles.hiddenBoard}>
                <ShieldCheckIcon size={21} weight="duotone" aria-hidden />
                <p>
                  {t("rewards.rankingsStayHiddenUntilAtLeastFive")}
                </p>
              </div>
            )}
            <ParticipationForm
              optedIn={rewards.optedIn}
              alias={rewards.optedIn ? rewards.alias : null}
              changeParticipation={changeParticipation}
            />
          </Panel>
        </div>
      </section>
      <History translator={translator} entries={rewards.history} />
    </>
  )
}
