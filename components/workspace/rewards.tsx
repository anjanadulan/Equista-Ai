import { displayValue } from "@/lib/i18n/labels"
import { createTranslator, type Translator } from "@/lib/i18n/messages"
import {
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
import { Feedback, PageHeading, Status, type PastelTone } from "./ui"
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
    <svg width="56" height="56" viewBox="0 0 48 48" fill="none" aria-hidden="true" focusable="false">
      <path d="M7 8 16 12Q24 9 32 12L41 8V25C41 35 34 42 24 42S7 35 7 25Z" fill="currentColor" />
      <g fill="var(--pastel, white)"><circle cx="17" cy="23" r="7"/><circle cx="31" cy="23" r="7"/></g>
      <g fill="currentColor"><circle cx="18" cy="23" r="2.5"/><circle cx="30" cy="23" r="2.5"/></g>
      <path d="m21 29 3 4 3-4z" fill="var(--pastel, white)" />
    </svg>
  )
}

function Level({ level, points, returns, translator }: {
  level: NonNullable<ActiveRewards["level"]>; points: number; returns: number; translator: Translator
}) {
  const { t } = translator
  const remaining = level.nextAt === null ? 0 : Math.max(0, level.nextAt - returns)
  const caption = level.nextKey
    ? t("rewards.quickWins.progressToNext", { count: remaining, level: t(`rewards.quickWins.levels.${level.nextKey}`) })
    : t("rewards.quickWins.highestLevel")
  return (
    <>
      <div className={styles.level}>
        <div className={styles.levelTop}>
          <OwlMark />
          <div>
            <span>{t("rewards.quickWins.levelHeading")}</span>
            <h2>{t(`rewards.quickWins.levels.${level.key}`)}</h2>
          </div>
        </div>
        {level.nextKey && level.nextAt !== null && (
          <progress className={styles.progress} value={level.progress} max={Math.max(1, remaining + level.progress)} aria-label={caption} />
        )}
        <p>{caption}</p>
      </div>
      <div className={styles.balance}>
        <span>{t("rewards.quickWins.lifetimePoints")}</span>
        <strong>{t("rewards.pointsTotal", { count: points })}</strong>
      </div>
    </>
  )
}

function Badges({ badges, translator }: {
  badges: NonNullable<ActiveRewards["badges"]>; translator: Translator
}) {
  const { t, date } = translator
  const earned = new Map(badges.map(({ key, earnedAt }) => [key, earnedAt]))
  return (
    <section aria-labelledby="rewards-badges">
      <div className={styles.head}>
        <h2 id="rewards-badges">{t("rewards.quickWins.badgesHeading")}</h2>
        <small>{t("rewards.badgesEarned", { earned: earned.size, total: badgeTiles.length })}</small>
      </div>
      <ul className={styles.badgeGrid}>
        {badgeTiles.map(([key, Icon], index) => {
          const at = earned.get(key)
          return (
            <li key={key} className={at && `eq-pastel-${tones[index % tones.length]}`} data-earned={at ? "" : undefined}>
              <span className={styles.medal} aria-hidden><Icon size={24} weight="duotone" /></span>
              <div>
                <h3>{t(`rewards.quickWins.badges.${key}.name`)}</h3>
                {at ? (
                  <p><time dateTime={at}>{t("rewards.quickWins.earnedOn", { date: date(at, { dateStyle: "medium" }) })}</time></p>
                ) : <p>{t(`rewards.quickWins.badges.${key}.hint`)}</p>}
              </div>
              <Status tone={at ? "green" : "neutral"}>
                {at ? t("rewards.earned") : t("rewards.quickWins.locked")}
              </Status>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Thanks({ thanks, translator }: {
  thanks: NonNullable<ActiveRewards["thanksReceived"]>; translator: Translator
}) {
  const { t } = translator
  return (
    <section className={styles.thanks}>
      <HandHeartIcon aria-hidden size={28} weight="duotone" />
      <div>
        <h2>{t("rewards.quickWins.thanksHeading")}</h2>
        <p>{thanks.count ? t("rewards.quickWins.thanksCount", { count: thanks.count }) : t("rewards.quickWins.thanksEmpty")}</p>
      </div>
      {thanks.count > 0 && <ul>
        {thanksKeys.filter((key) => thanks.presets[key] > 0).map((key) => (
          <li key={key}>{t("rewards.quickWins.thanksChip", {
            preset: t(`rewards.quickWins.thanksPresets.${key}`), count: thanks.presets[key],
          })}</li>
        ))}
      </ul>}
    </section>
  )
}

function History({ entries, translator }: { entries: ActiveRewards["history"]; translator: Translator }) {
  const { t, date, number } = translator
  return (
    <section aria-labelledby="rewards-history">
      <div className={styles.head}>
        <h2 id="rewards-history">{t("rewards.recentPointsActivity")}</h2>
        <Status>{t("rewards.onlyYou")}</Status>
      </div>
      {entries.length === 0 ? (
        <Feedback
          title={t("rewards.yourFirstReturnStartsHere")}
          detail={t("rewards.foundSomethingOnCampusReportItAnd")}
          href="/workspace/reports/new?kind=Found"
          linkLabel={t("rewards.reportAFoundItem")}
        />
      ) : (
        <ul className={styles.entries} aria-label={t("rewards.yourRecentPointsEntries")}>
          {entries.map(({ kind, at, points, status }, index) => (
            <li key={`${at}-${kind}-${index}`}>
              <span className={styles.copy}>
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
        <li key={row.alias}>
          <span className={styles.rank}>
            <span className="eq-sr-only">{t("rewards.rank")} </span>
            {number(row.rank)}
          </span>
          <span
            className={`${styles.avatar} eq-pastel-${tones[index % tones.length]}`}
            aria-hidden
          >
            {initialsOf(row.alias)}
          </span>
          <span className={styles.copy}>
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
          href="/workspace/reports/new?kind=Found"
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
    <div className={styles.page}>
      <PageHeading
        title={t("rewards.returnRewards")}
        detail={t("rewards.aLittleRecognitionForHelpingCampusBelongings")}
      />
      <section className={`${styles.band} eq-pastel-lavender`} aria-label={t("rewards.myImpact")}>
        {level ? (
          <Level level={level} points={rewards.points} returns={rewards.returns} translator={translator} />
        ) : (
          <div className={styles.balance}>
            <span>{t("rewards.myImpact")}</span>
            <strong>{t("rewards.pointsTotal", { count: rewards.points })}</strong>
            <span>{t("rewards.verifiedReturns", { count: rewards.returns })}</span>
          </div>
        )}
        {!(level && rewards.thanksReceived) && (
          <p className={styles.how}>{t("rewards.youEarn10PointsWhenStaffConfirm")}</p>
        )}
      </section>
      {level && rewards.thanksReceived && <Thanks thanks={rewards.thanksReceived} translator={translator} />}
      {level && rewards.badges && <Badges translator={translator} badges={rewards.badges} />}

      <section aria-labelledby="community-title">
        <div className={styles.head}>
          <h2 id="community-title">{t("rewards.aroundCampus")}</h2>
          <small>{month}</small>
        </div>
        <div className={styles.columns}>
          <section>
            <h3>{t("rewards.monthlyReturnGoal")}</h3>
            <p>{t("rewards.everyPointsEligibleReturnCountsEvenIf")}</p>
            <p className={styles.total}>
              {t("rewards.returnGoalProgress", { current: campus.returns, target: campus.target })}
            </p>
            <progress
              className={styles.progress}
              value={Math.min(campus.returns, campus.target)}
              max={campus.target}
              aria-label={t("rewards.monthlyCampusReturnGoal")}
              aria-valuetext={t("rewards.returnsReturnsTowardAGoalOfTarget", { returns: campus.returns, target: campus.target })}
            />
            <p>
              {campus.returns >= campus.target
                ? t("rewards.goalReachedEveryReturnFromHereIs")
                : campus.returns === 0
                  ? t("rewards.aNewMonthTheFirstReturnGets")
                  : t("rewards.value1MoreToReachThisMonthS", { value1: campus.target - campus.returns })}
            </p>
          </section>
          <section>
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
              <p>{t("rewards.rankingsStayHiddenUntilAtLeastFive")}</p>
            )}
            <ParticipationForm
              optedIn={rewards.optedIn}
              alias={rewards.optedIn ? rewards.alias : null}
              changeParticipation={changeParticipation}
            />
          </section>
        </div>
      </section>
      <History translator={translator} entries={rewards.history} />
    </div>
  )
}
