import { displayValue } from "@/lib/i18n/labels"
import { createTranslator, type Translator } from "@/lib/i18n/messages"
import {
  FlagPennantIcon,
  HandHeartIcon,
  MapPinIcon,
  MedalIcon,
  MoonStarsIcon,
  ShieldCheckIcon,
  TimerIcon,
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

const badgeTiles = [
  ["first_return", SparkleIcon], ["trusted_finder", ShieldCheckIcon],
  ["campus_guardian", MedalIcon], ["speed_finder", TimerIcon],
  ["night_owl", MoonStarsIcon], ["zone_hero", MapPinIcon], ["owl_of_month", TrophyIcon],
] as const
const thanksKeys = ["grateful", "made-day", "campus-kindness"] as const

function OwlMark() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true" focusable="false">
      <path d="M7 8 16 12Q24 9 32 12L41 8V25C41 35 34 42 24 42S7 35 7 25Z" fill="currentColor" />
      <g fill="var(--pastel, white)"><circle cx="17" cy="23" r="7"/><circle cx="31" cy="23" r="7"/></g>
      <g fill="currentColor"><circle cx="18" cy="23" r="2.5"/><circle cx="30" cy="23" r="2.5"/></g>
      <path d="m21 29 3 4 3-4z" fill="var(--pastel, white)" />
    </svg>
  )
}

function LevelCard({ level, points, returns, translator }: {
  level: NonNullable<ActiveRewards["level"]>; points: number; returns: number; translator: Translator
}) {
  const { t } = translator
  const remaining = level.nextAt === null ? 0 : Math.max(0, level.nextAt - returns)
  const caption = level.nextKey
    ? t("rewards.quickWins.progressToNext", { count: remaining, level: t(`rewards.quickWins.levels.${level.nextKey}`) })
    : t("rewards.quickWins.highestLevel")
  return (
    <PastelCard tone="lavender" className={styles.levelCard}>
      <div className={styles.levelTop}>
        <span className={styles.medal}><OwlMark /></span>
        <div>
          <span className={styles.eyebrow}>{t("rewards.quickWins.levelHeading")}</span>
          <h2>{t(`rewards.quickWins.levels.${level.key}`)}</h2>
        </div>
      </div>
      <p>{caption}</p>
      {level.nextKey && level.nextAt !== null && (
        <div className="eq-reward-progress">
          <progress value={level.progress} max={Math.max(1, remaining + level.progress)} aria-label={caption} />
        </div>
      )}
      <div className={styles.levelBalance}>
        <span>{t("rewards.quickWins.lifetimePoints")}</span>
        <strong>{t("rewards.pointsTotal", { count: points })}</strong>
      </div>
    </PastelCard>
  )
}

function Badges({ badges, translator }: {
  badges: NonNullable<ActiveRewards["badges"]>; translator: Translator
}) {
  const { t, date } = translator
  const earned = new Map(badges.map(({ key, earnedAt }) => [key, earnedAt]))
  return (
    <section aria-labelledby="rewards-badges">
      <div className="eq-section-title">
        <h2 id="rewards-badges">{t("rewards.quickWins.badgesHeading")}</h2>
        <Status tone="blue">{t("rewards.badgesEarned", { earned: earned.size, total: badgeTiles.length })}</Status>
      </div>
      <ul className={styles.badgeGrid}>
        {badgeTiles.map(([key, Icon], index) => {
          const at = earned.get(key)
          return (
            <li key={key}>
              <PastelCard tone={tones[index % tones.length]} className={at ? styles.badge : `${styles.badge} ${styles.lockedBadge}`}>
                <span className={styles.medal}><Icon size={30} weight="duotone" aria-hidden /></span>
                <Status tone={at ? "green" : "neutral"}>
                  {at ? t("rewards.earned") : t("rewards.quickWins.locked")}
                </Status>
                <h3>{t(`rewards.quickWins.badges.${key}.name`)}</h3>
                {at ? (
                  <p><time dateTime={at}>{t("rewards.quickWins.earnedOn", { date: date(at, { dateStyle: "medium" }) })}</time></p>
                ) : <p>{t(`rewards.quickWins.badges.${key}.hint`)}</p>}
              </PastelCard>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function ThanksCard({ thanks, translator }: {
  thanks: NonNullable<ActiveRewards["thanksReceived"]>; translator: Translator
}) {
  const { t } = translator
  return (
    <Panel className={styles.heroNote}>
      <HandHeartIcon aria-hidden size={28} weight="duotone" />
      <h2>{t("rewards.quickWins.thanksHeading")}</h2>
      <p>{thanks.count ? t("rewards.quickWins.thanksCount", { count: thanks.count }) : t("rewards.quickWins.thanksEmpty")}</p>
      {thanks.count > 0 && <ul className={styles.chips}>
        {thanksKeys.filter((key) => thanks.presets[key] > 0).map((key) => (
          <li key={key}>{t("rewards.quickWins.thanksChip", {
            preset: t(`rewards.quickWins.thanksPresets.${key}`), count: thanks.presets[key],
          })}</li>
        ))}
      </ul>}
    </Panel>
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
  const level = rewards.optedIn ? rewards.level : undefined
  return (
    <>
      <PageHeading
        title={t("rewards.returnRewards")}
        detail={t("rewards.aLittleRecognitionForHelpingCampusBelongings")}
      />
      <section className={styles.hero} aria-label={t("rewards.myImpact")}>
        {level ? (
          <LevelCard level={level} points={rewards.points} returns={rewards.returns} translator={translator} />
        ) : (
          <div className={styles.heroStat}>
            <StatCard tone="lavender" label={t("rewards.myImpact")}
              value={t("rewards.pointsTotal", { count: rewards.points })}
              icon={<HandHeartIcon size={22} weight="duotone" aria-hidden />}
              caption={t("rewards.verifiedReturns", { count: rewards.returns })}
            />
          </div>
        )}
        {level && rewards.thanksReceived ? (
          <ThanksCard thanks={rewards.thanksReceived} translator={translator} />
        ) : (
          <Panel className={styles.heroNote}>
            <h3>{t("rewards.verifiedReturns", { count: rewards.returns })}</h3>
            <p>{t("rewards.youEarn10PointsWhenStaffConfirm")}</p>
          </Panel>
        )}
      </section>
      {level && rewards.badges && <Badges translator={translator} badges={rewards.badges} />}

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
            {level && rewards.owlOfMonth !== undefined && (
              <div className={styles.spotlight}>
                <OwlMark />
                <div>
                  <h4>{t("rewards.quickWins.owlHeading")}</h4>
                  <p>{rewards.owlOfMonth
                    ? t("rewards.quickWins.owlWinner", { alias: rewards.owlOfMonth.alias, count: rewards.owlOfMonth.count })
                    : t("rewards.quickWins.owlEmpty")}</p>
                </div>
              </div>
            )}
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
