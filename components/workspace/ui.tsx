"use client"

import { displayValue } from "@/lib/i18n/labels"
import type { Locale } from "@/lib/i18n/locale"
import { useTranslator } from "@/lib/i18n/client"
import Image from "next/image"
import Link from "next/link"
import { dateText } from "@/lib/workspace/dates"
import {
  ArrowDownRightIcon,
  ArrowRightIcon,
  CalendarBlankIcon,
  CircleNotchIcon,
  CompassIcon,
  MapPinIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react"
import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react"
import type { Listing, TaxonomyItem } from "@/lib/workspace/model"
import type { OwnedReport, SafeListing } from "@/lib/reports/model"
import { cn } from "@/lib/utils"

export type PastelTone = "lavender" | "orange" | "pink" | "mint"

export function Tag({ children, tone = "lavender", className }: {
  children: ReactNode
  tone?: PastelTone
  className?: string
}) {
  return <span className={cn("eq-tag", `eq-pastel-${tone}`, className)}>{children}</span>
}

export function PastelCard({ children, tone = "lavender", className }: {
  children: ReactNode
  tone?: PastelTone
  className?: string
}) {
  return <div className={cn("eq-pastel-card", `eq-pastel-${tone}`, className)}>{children}</div>
}

export function StatCard({ label, value, icon, caption, tone, href, progress }: {
  label: string
  value: ReactNode
  icon: ReactNode
  caption: ReactNode
  tone?: PastelTone
  href?: string
  progress?: { value: number; max: number; label: string }
}) {
  return (
    <PastelCard tone={tone} className="eq-stat-card">
      <div className="eq-stat-card-head">
        <span className="eq-stat-card-icon" aria-hidden>{icon}</span>
        <strong>{value}</strong>
      </div>
      <div className="eq-stat-card-label">
        {href ? <Link href={href}>{label}<ArrowRightIcon size={14} aria-hidden /></Link> : label}
      </div>
      {progress && progress.max > 0 ? (
        <progress className="eq-stat-card-track" aria-label={progress.label} value={progress.value} max={progress.max} />
      ) : <span className="eq-stat-card-track" aria-hidden />}
      <small>{caption}</small>
    </PastelCard>
  )
}

export function AvatarStack({ people, label, className }: {
  people: readonly { id: string; name: string; initials: string; tone?: PastelTone }[]
  label: string
  className?: string
}) {
  return (
    <ul className={cn("eq-avatar-stack", className)} aria-label={label}>
      {people.map(({ id, name, initials, tone = "lavender" }) => (
        <li key={id} className={`eq-avatar eq-pastel-${tone}`} title={name}>
          <span className="eq-sr-only">{name}</span>
          <span aria-hidden>{initials}</span>
        </li>
      ))}
    </ul>
  )
}

const itemArt: Record<string, { asset: string; tone: string }> = {
  bottles: { asset: "bottle", tone: "blue" },
  electronics: { asset: "headphones", tone: "pink" },
  umbrellas: { asset: "umbrella", tone: "yellow" },
  bags: { asset: "backpack", tone: "pink" },
  stationery: { asset: "pouch", tone: "green" },
}

export function Mascot({ eager = false }: { eager?: boolean }) {
  return (
    <Image
      className="eq-mascot"
      src="/art/pip.webp"
      alt=""
      width={420}
      height={420}
      loading={eager ? "eager" : "lazy"}
      unoptimized
    />
  )
}

export function Action({
  className = "",
  variant = "primary",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "plain"
}) {
  return (
    <button
      {...props}
      className={"eq-action eq-action-" + variant + " " + className}
      type={type}
    />
  )
}

export function ActionLink({
  href,
  children,
  variant = "primary",
  className = "",
}: {
  href: string
  children: ReactNode
  variant?: "primary" | "secondary" | "plain"
  className?: string
}) {
  return (
    <Link
      className={"eq-action eq-action-" + variant + " " + className}
      href={href}
    >
      {children}
    </Link>
  )
}

export function Status({
  children,
  tone,
  translate = true,
}: {
  children: string
  tone?: string
  translate?: boolean
}) {
  const translator = useTranslator()
  const colors: Record<string, string> = {
    Found: "green",
    Lost: "pink",
    Open: "green",
    Closed: "blue",
    Cancelled: "neutral",
    Pending: "yellow",
    Approved: "green",
    Rejected: "pink",
    Withdrawn: "neutral",
    "Handed over": "blue",
    Hidden: "pink",
    Visible: "green",
    Retired: "neutral",
    Active: "green",
    Completed: "green",
    Incomplete: "yellow",
    Unread: "pink",
  }
  return (
    <span
      className={"eq-status tone-" + (tone ?? colors[children] ?? "neutral")}
    >
      {translate ? displayValue(translator, children) : children}
    </span>
  )
}

export function PageHeading({
  title,
  detail,
  action,
}: {
  title: string
  detail?: string
  action?: ReactNode
}) {
  return (
    <header className="eq-page-heading">
      <div>
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
      </div>
      {action}
    </header>
  )
}

export function Panel({
  children,
  className = "",
}: {
  children: ReactNode
  className?: string
}) {
  return <section className={"eq-panel " + className}>{children}</section>
}

export function Feedback({
  title,
  detail,
  tone = "empty",
  href,
  linkLabel,
  action,
}: {
  title: string
  detail?: string
  tone?: "empty" | "loading" | "error"
  href?: string
  linkLabel?: string
  action?: { label: string; onClick: () => void }
}) {
  const { t } = useTranslator()
  const Icon =
    tone === "loading"
      ? CircleNotchIcon
      : tone === "error"
        ? WarningCircleIcon
        : CompassIcon
  return (
    <section
      className={"eq-feedback eq-feedback-" + tone}
      role={tone === "error" ? "alert" : "status"}
      aria-busy={tone === "loading"}
    >
      <Icon
        className={tone === "loading" ? "eq-spinner" : undefined}
        size={30}
        aria-hidden
      />
      <h2>{title}</h2>
      {detail && <p>{detail}</p>}
      {action && (
        <Action variant="secondary" onClick={action.onClick}>
          {action.label}
        </Action>
      )}
      {href && (
        <ActionLink variant="secondary" href={href}>
          {linkLabel ?? t("common.goBack")}
        </ActionLink>
      )}
    </section>
  )
}

export function FormFeedback({
  error,
  complete,
  message,
}: {
  error: { message: string; fields?: Record<string, string | undefined> } | null
  complete?: boolean
  message?: string
}) {
  const { t } = useTranslator()
  const feedback = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (!error || !Object.keys(error.fields ?? {}).length) return
    feedback.current
      ?.closest("form")
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus()
  }, [error])
  if (error)
    return (
      <p ref={feedback} className="eq-form-error" role="alert">
        {error.message}
      </p>
    )
  if (complete)
    return (
      <p className="eq-form-success" role="status">
        {message ?? t("common.saved")}
      </p>
    )
  return null
}

export function Field({
  id,
  label,
  hint,
  error,
  children,
  wide,
  required,
}: {
  id: string
  label: string
  hint?: string
  error?: string
  children: ReactNode
  wide?: boolean
  /** Shows a decorative marker. Pass `required` to the control too, which sets the native and ARIA state. */
  required?: boolean
}) {
  return (
    <div className={"eq-field" + (wide ? " eq-field-wide" : "")}>
      <label htmlFor={id}>
        {label}
        {required && (
          <span className="eq-field-required" aria-hidden>
            *
          </span>
        )}
      </label>
      {hint && <small id={id + "-hint"}>{hint}</small>}
      {children}
      {error && (
        <small className="eq-field-error" id={id + "-error"}>
          {error}
        </small>
      )}
    </div>
  )
}

export function fieldA11y(id: string, error?: string, hint = false) {
  return {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby":
      [hint && id + "-hint", error && id + "-error"]
        .filter(Boolean)
        .join(" ") || undefined,
  }
}

function nameOf(items: TaxonomyItem[], id: string, fallback: string) {
  return items.find((item) => item.id === id)?.name ?? fallback
}

type DisplayListing = Listing | SafeListing | OwnedReport

function listingLabels(
  listing: DisplayListing,
  categories: TaxonomyItem[],
  zones: TaxonomyItem[],
  fallback: string
) {
  if ("categoryName" in listing)
    return { category: listing.categoryName, zone: listing.zoneName }
  return {
    category: nameOf(categories, listing.categoryId, fallback),
    zone: nameOf(zones, listing.zoneId, fallback),
  }
}

function listingDate(listing: DisplayListing, withTime: boolean, locale: Locale) {
  if ("eventDate" in listing) {
    return {
      value: listing.eventDate,
      display: dateText(listing.eventDate, false, "UTC", locale),
    }
  }
  return {
    value: listing.eventAt,
    display: dateText(
      listing.eventAt,
      withTime,
      "Asia/Colombo",
      locale
    ),
  }
}

export function ItemArt({
  listing,
  large = false,
}: {
  listing: DisplayListing
  large?: boolean
}) {
  const key =
    "categoryName" in listing
      ? listing.categoryName.toLowerCase()
      : listing.categoryId
  const art = Object.hasOwn(itemArt, key) ? itemArt[key] : undefined
  return (
    <div
      className={
        "eq-item-art tone-" +
        (art?.tone ?? "blue") +
        (large ? " eq-item-art-large" : "")
      }
    >
      <div className="eq-art-orbit" aria-hidden />
      <div className="eq-art-orbit eq-art-orbit-small" aria-hidden />
      {art ? (
        <Image
          src={"/art/" + art.asset + ".webp"}
          alt=""
          width={300}
          height={300}
          unoptimized
        />
      ) : (
        <CompassIcon size={58} weight="duotone" aria-hidden />
      )}
    </div>
  )
}

export function ItemCard({
  listing,
  categories = [],
  zones = [],
  href,
}: {
  listing: DisplayListing
  categories?: TaxonomyItem[]
  zones?: TaxonomyItem[]
  href: string
}) {
  const { locale, t } = useTranslator()
  const { category, zone } = listingLabels(listing, categories, zones, t("labels.other"))
  const date = listingDate(listing, false, locale)
  return (
    <Link href={href} className="eq-item-card">
      <div className="eq-item-image">
        <ItemArt listing={listing} />
        <Status>{listing.kind}</Status>
      </div>
      <div className="eq-item-copy">
        <small>{category}</small>
        <h3>{listing.title}</h3>
        <p>
          <MapPinIcon aria-hidden /> {zone}
        </p>
        <p>
          <CalendarBlankIcon aria-hidden />{" "}
          <time dateTime={date.value}>{date.display}</time>
        </p>
        <span className="eq-card-arrow" aria-hidden>
          <ArrowDownRightIcon size={19} weight="bold" />
        </span>
      </div>
    </Link>
  )
}

export function ItemDetails({
  listing,
  categories = [],
  zones = [],
}: {
  listing: DisplayListing
  categories?: TaxonomyItem[]
  zones?: TaxonomyItem[]
}) {
  const { locale, t } = useTranslator()
  const { category, zone } = listingLabels(listing, categories, zones, t("labels.other"))
  const date = listingDate(listing, true, locale)
  return (
    <Panel className="eq-item-details">
      <ItemArt listing={listing} large />
      <div className="eq-detail-copy">
        <div className="eq-tags">
          <Status>{listing.kind}</Status>
          <Status translate={false}>{category}</Status>
        </div>
        <h2>{listing.title}</h2>
        <p>{listing.summary}</p>
        <dl className="eq-facts">
          <div>
            <dt>{t("common.campusZone")}</dt>
            <dd>{zone}</dd>
          </div>
          <div>
            <dt>{t("common.eventDate")}</dt>
            <dd>
              <time dateTime={date.value}>{date.display}</time>
            </dd>
          </div>
        </dl>
      </div>
    </Panel>
  )
}

export function RowLink({
  href,
  children,
  label,
}: {
  href: string
  children: ReactNode
  label?: string
}) {
  return (
    <Link className="eq-row eq-row-link" aria-label={label} href={href}>
      {children}
      <ArrowRightIcon className="eq-row-arrow" size={18} aria-hidden />
    </Link>
  )
}
