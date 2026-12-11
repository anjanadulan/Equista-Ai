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
import {
  Feedback,
  PageHeading,
  Panel,
  PastelCard,
  StatCard,
  Status,
  type PastelTone,
} from "./ui"
import {
  ParticipationForm,
  type ParticipationAction,
} from "./rewards-participation"
import styles from "./rewards.module.css"

type ActiveRewards = Extract<RewardsDashboard, { enabled: true }>

const tones: PastelTone[] = ["lavender", "orange", "pink", "mint"]

function initialsOf(alias: string) {
  const parts = alias.split(/[\s_-]+/).filter(Boolean)
  const letters =
    parts.length > 1
      ? Array.from(parts[0])[0] + Array.from(parts[1])[0]
      : Array.from(alias).slice(0, 2).join("")
  return (letters || "?").toUpperCase()
}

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
      <ul className={styles.badgeGrid}>
        {badges.map(({ name, earned, target }, index) => {
          const first = name === "First Return"
          const Icon = first ? SparkleIcon : TrophyIcon
          return (
            <li key={name}>
              <PastelCard
                tone={tones[index % tones.length]}
                className={earned ? styles.badge : `${styles.badge} ${styles.lockedBadge}`}
              >
                <span className={styles.medal}>
                  <Icon size={30} weight="duotone" aria-hidden />
                </span>
                <Status tone={earned ? "green" : "neutral"}>
                  {earned ? t("rewards.earned") : t("rewards.inProgress")}
                </Status>
                <h3>{displayValue(translator, name)}</h3>
                <p>
                  {t("rewards.badgeProgress", { current: Math.min(returns, target), count: target })}
                </p>
              </PastelCard>
            </li>
          )
        })}
      </ul>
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

function Leaderboard({
  board,
  month,
  translator,
}: {
  board: ActiveRewards["board"]
  month: string
  translator: Translator
}) {
  const { t, number } = translator
  return (
    <ol
      className={styles.ranks}
      aria-label={t("rewards.leaderboardMonth", { month })}
    >
      {board.map((row, index) => (
        <li className={styles.rankRow} key={row.alias}>
          <span className={row.rank <= 3 ? styles.rankPillTop : styles.rankPill}>
            <span className="eq-sr-only">{t("rewards.rank")} </span>
            {number(row.rank)}
          </span>
          <span
            className={`${styles.avatar} eq-pastel-${tones[index % tones.length]}`}
            aria-hidden
          >
            {initialsOf(row.alias)}
          </span>
          <span className={styles.rankName}>
            <strong>{row.alias}</strong>
            <small>{displayValue(translator, row.badge)}</small>
          </span>
          <span className={styles.rankPoints}>
            <strong>{number(row.points)}</strong>
            <small>{t("rewards.points2")}</small>
          </span>
        </li>
      ))}
    </ol>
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
  const { t, date } = translator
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
  const nextBadge = rewards.badges.find((badge) => !badge.earned)
  return (
    <>
      <PageHeading
        title={t("rewards.returnRewards")}
        detail={t("rewards.aLittleRecognitionForHelpingCampusBelongings")}
      />
      <section className={styles.hero} aria-label={t("rewards.myImpact")}>
        <div className={styles.heroStat}>
          <StatCard
            tone="lavender"
            label={t("rewards.myImpact")}
            value={t("rewards.pointsTotal", { count: rewards.points })}
            icon={<HandHeartIcon size={22} weight="duotone" aria-hidden />}
            caption={
              nextBadge
                ? t("rewards.toNextBadge", { count: Math.max(0, nextBadge.target - rewards.returns) })
                : t("rewards.allBadgesEarned")
            }
            progress={
              nextBadge
                ? {
                    value: Math.min(rewards.returns, nextBadge.target),
                    max: nextBadge.target,
                    label: t("rewards.nextBadgeLabel", { badge: displayValue(translator, nextBadge.name) }),
                  }
                : undefined
            }
          />
        </div>
        <Panel className={styles.heroNote}>
          <h3>{t("rewards.verifiedReturns", { count: rewards.returns })}</h3>
          <p>{t("rewards.youEarn10PointsWhenStaffConfirm")}</p>
        </Panel>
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
                <Leaderboard board={rewards.board} month={month} translator={translator} />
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
