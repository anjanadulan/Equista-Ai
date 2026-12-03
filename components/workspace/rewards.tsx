import {
  FlagPennantIcon,
  HandHeartIcon,
  ShieldCheckIcon,
  SparkleIcon,
  TrophyIcon,
} from "@phosphor-icons/react/ssr"
import { dateText } from "@/lib/workspace/dates"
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
}: Pick<ActiveRewards, "badges" | "returns">) {
  return (
    <section aria-labelledby="rewards-badges">
      <div className="demo-section-title">
        <h2 id="rewards-badges">Your badges</h2>
        <Status tone="blue">{`${badges.filter((b) => b.earned).length} of ${badges.length} earned`}</Status>
      </div>
      <div className="demo-detail-columns">
        {badges.map(({ name, earned, target }) => {
          const first = name === "First Return"
          const Icon = first ? SparkleIcon : TrophyIcon
          return (
            <Panel
              key={name}
              className={`demo-badge tone-${first ? "pink" : "blue"}`}
            >
              <span className="demo-badge-medal">
                <Icon size={36} weight="duotone" aria-hidden />
              </span>
              <div>
                <Status tone={earned ? "green" : "neutral"}>
                  {earned ? "Earned" : "In progress"}
                </Status>
                <h3>{name}</h3>
                <p>
                  {Math.min(returns, target)} of {target} verified{" "}
                  {target === 1 ? "return" : "returns"}
                </p>
              </div>
            </Panel>
          )
        })}
      </div>
    </section>
  )
}

function History({ entries }: { entries: ActiveRewards["history"] }) {
  return (
    <section aria-labelledby="rewards-history">
      <div className="demo-section-title">
        <h2 id="rewards-history">Recent points activity</h2>
        <Status>Only you</Status>
      </div>
      {entries.length === 0 ? (
        <Feedback
          title="Your first return starts here"
          detail="Found something on campus? Report it and follow the handover instructions. Points appear after staff confirm the return."
          href="/workspace/reports/new"
          linkLabel="Report a found item"
        />
      ) : (
        <ul className="demo-list" aria-label="Your recent points entries">
          {entries.map(({ kind, at, points, status }, index) => (
            <li className="demo-panel demo-row" key={`${at}-${kind}-${index}`}>
              <span className="demo-row-text">
                <strong>
                  {kind === "reversal"
                    ? "Credit reversed"
                    : status === "disputed"
                      ? "Return under review"
                      : status === "reversed"
                        ? "Original return credit"
                        : "Staff-confirmed return"}
                </strong>
                <small>
                  <time dateTime={at}>
                    {dateText(at, false, "Asia/Colombo")}
                  </time>
                  {kind === "return" && status === "disputed"
                    ? " · Not counted while under review"
                    : ""}
                  {kind === "return" && status === "reversed"
                    ? " · Reversed"
                    : ""}
                </small>
              </span>
              <Status
                tone={
                  kind === "return" && status === "active" ? "green" : "neutral"
                }
              >
                {`${points > 0 ? "+" : ""}${points} points`}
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
}: {
  rewards: RewardsDashboard
  changeParticipation: ParticipationAction
}) {
  if (!rewards.enabled) {
    return (
      <>
        <PageHeading title="Return rewards" />
        <Feedback
          title="Campus rewards aren't enabled"
          detail="You can still report a found item and arrange a return with campus staff."
          href="/workspace/reports/new"
          linkLabel="Report a found item"
        />
        <ParticipationForm paused changeParticipation={changeParticipation} />
      </>
    )
  }
  const month = new Intl.DateTimeFormat("en", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Colombo",
  }).format(new Date(rewards.month + "-01T00:00:00Z"))
  const { campus } = rewards
  return (
    <>
      <PageHeading
        title="Return rewards"
        detail="A little recognition for helping campus belongings find their way home."
      />
      <section
        className="demo-hero demo-reward-hero tone-yellow"
        aria-label="My impact"
      >
        <div className="demo-hero-content">
          <div className="demo-hero-label">
            <HandHeartIcon size={20} weight="duotone" aria-hidden /> My impact
          </div>
          <h2>{rewards.points} points</h2>
          <p>
            <strong>
              {rewards.returns} verified{" "}
              {rewards.returns === 1 ? "return" : "returns"}
            </strong>
          </p>
          <p className={styles.heroDetail}>
            You earn 10 points when staff confirm an item you found has been
            returned. Reports and claims do not earn points.
          </p>
        </div>
        <div className="demo-hero-orbit" aria-hidden />
        <Mascot />
      </section>

      <Badges badges={rewards.badges} returns={rewards.returns} />

      <section aria-labelledby="community-title">
        <div className="demo-section-title">
          <h2 id="community-title">Around campus</h2>
          <span className={styles.month}>{month}</span>
        </div>
        <div className="demo-detail-columns">
          <Panel className={`demo-detail-panel ${styles.goal}`}>
            <span className="demo-tile-icon">
              <FlagPennantIcon size={24} weight="duotone" aria-hidden />
            </span>
            <h3>Monthly return goal</h3>
            <p>
              Every points-eligible return counts, even if the finder stays off
              the leaderboard.
            </p>
            <p className={styles.total}>
              <strong>{campus.returns}</strong> / {campus.target} returns
            </p>
            <div className="demo-reward-progress">
              <progress
                value={Math.min(campus.returns, campus.target)}
                max={campus.target}
                aria-label="Monthly campus return goal"
                aria-valuetext={`${campus.returns} returns toward a goal of ${campus.target}`}
              />
            </div>
            <p>
              {campus.returns >= campus.target
                ? "Goal reached. Every return from here is a bonus."
                : campus.returns === 0
                  ? "A new month. The first return gets the campus started."
                  : `${campus.target - campus.returns} more to reach this month's goal.`}
            </p>
          </Panel>
          <Panel className={`demo-detail-panel ${styles.board}`}>
            <span className="demo-tile-icon tone-blue">
              <TrophyIcon size={24} weight="duotone" aria-hidden />
            </span>
            <h3>Campus leaderboard</h3>
            {rewards.boardVisible ? (
              <>
                <p>Ranked by monthly points. Equal scores share a rank.</p>
                <table className={styles.table}>
                  <caption className="demo-sr-only">
                    Campus leaderboard for {month}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Rank</th>
                      <th scope="col">Campus alias</th>
                      <th scope="col">Points</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rewards.board.map((row) => (
                      <tr key={row.alias}>
                        <td>{row.rank}</td>
                        <th scope="row">
                          {row.alias}
                          <small>{row.badge}</small>
                        </th>
                        <td>{row.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <div className={styles.hiddenBoard}>
                <ShieldCheckIcon size={21} weight="duotone" aria-hidden />
                <p>
                  Rankings stay hidden until at least five finders with points
                  this month have opted in.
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
      <History entries={rewards.history} />
    </>
  )
}
