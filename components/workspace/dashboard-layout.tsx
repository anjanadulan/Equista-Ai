import Link from "next/link"
import { ArrowRightIcon, CalendarBlankIcon } from "@phosphor-icons/react/dist/ssr"
import type { ReactNode } from "react"
import type { Translator } from "@/lib/i18n/messages"
import { ActionLink, type PastelTone } from "./ui"

export function DashboardLayout({ hero, stats, content, recent, translator }: {
  hero: ReactNode
  stats: ReactNode
  content: ReactNode
  recent: ReactNode
  translator: Translator
}) {
  const { t } = translator
  return (
    <div className="eq-dashboard">
      <div className="eq-dashboard-primary">
        {hero}
        <section aria-labelledby="eq-overview-title">
          <h2 id="eq-overview-title" className="eq-dashboard-heading">{t("dash.workspaceOverview")}</h2>
          <div className="eq-dashboard-stats">{stats}</div>
        </section>
        {content}
      </div>
      <aside className="eq-dashboard-side">
        <DashboardWeek translator={translator} />
        {recent}
      </aside>
    </div>
  )
}

export function campusWeek(now: Date) {
  // Get the campus calendar date before doing timezone-independent day arithmetic.
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now)
  const part = (type: "year" | "month" | "day") => Number(parts.find((entry) => entry.type === type)?.value)
  const today = new Date(Date.UTC(part("year"), part("month") - 1, part("day")))
  const daysSinceMonday = (today.getUTCDay() + 6) % 7
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(today)
    day.setUTCDate(today.getUTCDate() + index - daysSinceMonday)
    return day
  })
  return { today, days }
}

function DashboardWeek({ translator }: { translator: Translator }) {
  const { date, locale, t } = translator
  const { today, days } = campusWeek(new Date())
  const campusDate = today.toISOString().slice(0, 10)

  return (
    <section className="eq-dashboard-week" aria-label={t("dash.thisWeek")}>
      <h2>
        <CalendarBlankIcon size={20} weight="duotone" aria-hidden />
        {date(today, { month: "long", year: "numeric", timeZone: "UTC" })}
      </h2>
      <ul>
        {days.map((day) => {
          const iso = day.toISOString().slice(0, 10)
          return (
            <li key={iso}>
              <time dateTime={iso} aria-current={iso === campusDate ? "date" : undefined}>
                <span className="eq-sr-only">{date(day, { dateStyle: "full", timeZone: "UTC" })}</span>
                <span aria-hidden>{date(day, { weekday: locale === "en" ? "short" : "narrow", timeZone: "UTC" })}</span>
                <strong aria-hidden>{date(day, { day: "numeric", timeZone: "UTC" })}</strong>
              </time>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function DashboardHero({ greeting, title, detail, href, action }: {
  greeting: string
  title: string
  detail: string
  href: string
  action: ReactNode
}) {
  return (
    <section className="eq-dashboard-hero">
      <div className="eq-dashboard-hero-copy">
        <p className="eq-dashboard-greeting">{greeting}</p>
        <h1>{title}</h1>
        <p>{detail}</p>
        <ActionLink href={href}>{action}</ActionLink>
      </div>
      <svg className="eq-dashboard-art" viewBox="0 0 340 238" aria-hidden="true" focusable="false">
        <path className="eq-art-pink" d="M70 139c13-40 51-72 96-59 27 8 33 26 61 22 22-3 36-20 57-10 30 14 26 63-2 88-30 28-97 36-149 29-43-5-75-30-63-70Z" />
        <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m30 141 30-29 31 6m163-69 26 20 37-21M37 205h256" />
          <circle cx="30" cy="141" r="4" className="eq-art-paper" />
          <circle cx="60" cy="112" r="5" className="eq-art-paper" />
          <circle cx="280" cy="69" r="4" className="eq-art-paper" />
          <circle cx="317" cy="48" r="5" className="eq-art-paper" />
          <path className="eq-art-paper" d="M147 84V69a19 19 0 0 1 38 0v15h-10V69a9 9 0 0 0-18 0v15Z" />
          <path className="eq-art-lavender" d="M117 183v-66c0-25 20-41 46-41h18c28 0 48 17 48 41v66c0 12-10 22-22 22h-68c-12 0-22-10-22-22Z" />
          <path className="eq-art-paper" d="M97 184v-65c0-26 20-43 44-43h22c25 0 44 17 44 43v65c0 12-9 21-21 21h-68c-12 0-21-9-21-21Z" />
          <path className="eq-art-lavender" d="M113 153c0-9 7-16 16-16h45c9 0 17 7 17 16v23c0 8-6 14-14 14h-50c-8 0-14-6-14-14Z" />
          <path d="M124 151h56m-8 0v8m-73-39a21 21 0 0 1 17 18m91 23h22" />
          <rect x="136" y="104" width="29" height="15" rx="5" className="eq-art-pink" />
          <path d="M146 112h9" />
          <path className="eq-art-lavender" d="m239 161 14-14 45 45a10 10 0 0 1-14 14Z" />
          <circle cx="222" cy="133" r="40" className="eq-art-ink" />
          <circle cx="222" cy="133" r="31" className="eq-art-paper" />
          <path d="M202 131a21 21 0 0 1 15-18m6 39a22 22 0 0 0 15-8" />
          <path className="eq-art-paper" d="m86 143-23 10-14 35 26 11 14-35Z" />
          <circle cx="78" cy="155" r="3" />
          <path d="m63 172 13 5m-16 1 8 4m10-28c4-20 19-27 22-13" />
          <path className="eq-art-paper" d="m108 47 19-10 10 19-19 10Z" />
          <path d="m116 51 5 2 5-8m161 83v16m-8-8h16M68 66v14m-7-7h14" />
          <path className="eq-art-pink" d="M228 61c-8-13 5-20 10-12 7-8 19 1 10 10l-10 9Z" />
        </g>
      </svg>
    </section>
  )
}

export function DashboardShortcut({ title, detail, href, tone, icon }: {
  title: string
  detail: string
  href: string
  tone: PastelTone
  icon: ReactNode
}) {
  return (
    <Link href={href} className="eq-dashboard-shortcut">
      <div className={`eq-dashboard-shortcut-art eq-pastel-${tone}`} aria-hidden>{icon}</div>
      <div className="eq-dashboard-shortcut-copy">
        <h3>{title}</h3>
        <p>{detail}</p>
        <ArrowRightIcon size={20} aria-hidden />
      </div>
    </Link>
  )
}
