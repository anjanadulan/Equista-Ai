import Image from "next/image"
import Link from "next/link"
import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr"
import type { ReactNode } from "react"
import type { Translator } from "@/lib/i18n/messages"
import { cn } from "@/lib/utils"
import type { PastelTone } from "./ui"

/** The two ways into the app. Losing and finding are different tasks, so they are never one button. */
export function StartCards({ t, heading: Heading = "h2" }: {
  t: Translator["t"]
  heading?: "h2" | "h3"
}) {
  return (
    <div className="eq-start-cards">
      <Link href="/workspace/reports/new?kind=Lost" className="eq-start-card eq-start-lost">
        <span className="eq-start-copy">
          <Heading>{t("nav.lostSomething")}</Heading>
          <span className="eq-start-detail">{t("dash.lostDetail")}</span>
          <span className="eq-start-go">
            {t("dash.lostAction")}
            <ArrowRightIcon size={18} weight="bold" aria-hidden />
          </span>
        </span>
        <span className="eq-start-art" aria-hidden>
          <Image src="/art/backpack.webp" alt="" width={220} height={220} loading="eager" unoptimized />
          <Image src="/art/headphones.webp" alt="" width={110} height={110} loading="eager" unoptimized />
        </span>
      </Link>
      <Link href="/workspace/reports/new?kind=Found" className="eq-start-card eq-start-found">
        <span className="eq-start-copy">
          <Heading>{t("nav.foundSomething")}</Heading>
          <span className="eq-start-detail">{t("dash.foundDetail")}</span>
          <span className="eq-start-go">
            {t("dash.foundAction")}
            <ArrowRightIcon size={18} weight="bold" aria-hidden />
          </span>
        </span>
        <span className="eq-start-art" aria-hidden>
          <Image src="/art/pip.webp" alt="" width={220} height={220} loading="eager" unoptimized />
          <Image src="/art/umbrella.webp" alt="" width={110} height={110} loading="eager" unoptimized />
        </span>
      </Link>
    </div>
  )
}

/** The band at the top of the staff home screens. */
export function HomeHeading({ tone, greeting, title, detail, action }: {
  tone: PastelTone
  greeting: string
  title: string
  detail?: string
  action?: ReactNode
}) {
  return (
    <header className={cn("eq-home-heading", `eq-pastel-${tone}`)}>
      <div>
        <p className="eq-home-greeting">{greeting}</p>
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
      </div>
      {action && <div className="eq-home-actions">{action}</div>}
    </header>
  )
}

export type TaskItem = {
  key: string
  href: string
  title: string
  detail?: string
  icon: ReactNode
  tone: PastelTone
  /** Things the person only waits for look quieter than things they must do. */
  quiet?: boolean
}

export function TaskList({ items, labelledBy }: { items: TaskItem[]; labelledBy: string }) {
  return (
    <ul className="eq-task-list" aria-labelledby={labelledBy}>
      {items.map(({ key, href, title, detail, icon, tone, quiet }) => (
        <li key={key}>
          <Link href={href} className={cn("eq-task", `eq-pastel-${tone}`)} data-quiet={quiet || undefined}>
            <span className="eq-task-icon" aria-hidden>{icon}</span>
            <span className="eq-task-copy">
              <strong>{title}</strong>
              {detail && <small>{detail}</small>}
            </span>
            <ArrowRightIcon className="eq-task-arrow" size={20} aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function StepExplainer({ title, steps }: {
  title: string
  steps: { title: string; detail: string; icon: ReactNode; tone: PastelTone }[]
}) {
  return (
    <section className="eq-explainer" aria-labelledby="eq-explainer-title">
      <h2 id="eq-explainer-title">{title}</h2>
      <ol>
        {steps.map((step) => (
          <li key={step.title}>
            <span className={`eq-explainer-icon eq-pastel-${step.tone}`} aria-hidden>{step.icon}</span>
            <h3>{step.title}</h3>
            <p>{step.detail}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
