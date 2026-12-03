"use client"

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
      className="demo-mascot"
      src="/demo-art/pip.webp"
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
      className={"demo-action demo-action-" + variant + " " + className}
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
      className={"demo-action demo-action-" + variant + " " + className}
      href={href}
    >
      {children}
    </Link>
  )
}

export function Status({
  children,
  tone,
}: {
  children: string
  tone?: string
}) {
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
      className={"demo-status tone-" + (tone ?? colors[children] ?? "neutral")}
    >
      {children}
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
    <header className="demo-page-heading">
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
  return <section className={"demo-panel " + className}>{children}</section>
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
  const Icon =
    tone === "loading"
      ? CircleNotchIcon
      : tone === "error"
        ? WarningCircleIcon
        : CompassIcon
  return (
    <section
      className={"demo-feedback demo-feedback-" + tone}
      role={tone === "error" ? "alert" : "status"}
      aria-busy={tone === "loading"}
    >
      <Icon
        className={tone === "loading" ? "demo-spinner" : undefined}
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
          {linkLabel ?? "Go back"}
        </ActionLink>
      )}
    </section>
  )
}

export function FormFeedback({
  error,
  complete,
  message = "Saved.",
}: {
  error: { message: string; fields?: Record<string, string | undefined> } | null
  complete?: boolean
  message?: string
}) {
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
      <p ref={feedback} className="demo-form-error" role="alert">
        {error.message}
      </p>
    )
  if (complete)
    return (
      <p className="demo-form-success" role="status">
        {message}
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
}: {
  id: string
  label: string
  hint?: string
  error?: string
  children: ReactNode
  wide?: boolean
}) {
  return (
    <div className={"demo-field" + (wide ? " demo-field-wide" : "")}>
      <label htmlFor={id}>{label}</label>
      {hint && <small id={id + "-hint"}>{hint}</small>}
      {children}
      {error && (
        <small className="demo-field-error" id={id + "-error"}>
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

export function nameOf(items: TaxonomyItem[], id: string) {
  return items.find((item) => item.id === id)?.name ?? "Other"
}

type DisplayListing = Listing | SafeListing | OwnedReport

function listingLabels(
  listing: DisplayListing,
  categories: TaxonomyItem[],
  zones: TaxonomyItem[]
) {
  if ("categoryName" in listing)
    return { category: listing.categoryName, zone: listing.zoneName }
  return {
    category: nameOf(categories, listing.categoryId),
    zone: nameOf(zones, listing.zoneId),
  }
}

function listingDate(listing: DisplayListing, withTime: boolean) {
  if ("eventDate" in listing) {
    return {
      value: listing.eventDate,
      display: dateText(listing.eventDate, false, "UTC"),
    }
  }
  return {
    value: listing.eventAt,
    display: dateText(
      listing.eventAt,
      withTime,
      "categoryName" in listing ? "Asia/Colombo" : undefined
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
        "demo-item-art tone-" +
        (art?.tone ?? "blue") +
        (large ? " demo-item-art-large" : "")
      }
    >
      <div className="demo-art-orbit" aria-hidden />
      <div className="demo-art-orbit demo-art-orbit-small" aria-hidden />
      {art ? (
        <Image
          src={"/demo-art/" + art.asset + ".webp"}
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
  const { category, zone } = listingLabels(listing, categories, zones)
  const date = listingDate(listing, false)
  return (
    <Link href={href} className="demo-item-card">
      <div className="demo-item-image">
        <ItemArt listing={listing} />
        <Status>{listing.kind}</Status>
      </div>
      <div className="demo-item-copy">
        <small>{category}</small>
        <h3>{listing.title}</h3>
        <p>
          <MapPinIcon aria-hidden /> {zone}
        </p>
        <p>
          <CalendarBlankIcon aria-hidden />{" "}
          <time dateTime={date.value}>{date.display}</time>
        </p>
        <span className="demo-card-arrow" aria-hidden>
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
  const { category, zone } = listingLabels(listing, categories, zones)
  const date = listingDate(listing, true)
  return (
    <Panel className="demo-item-details">
      <ItemArt listing={listing} large />
      <div className="demo-detail-copy">
        <div className="demo-tags">
          <Status>{listing.kind}</Status>
          <Status>{category}</Status>
        </div>
        <h2>{listing.title}</h2>
        <p>{listing.summary}</p>
        <dl className="demo-facts">
          <div>
            <dt>Campus zone</dt>
            <dd>{zone}</dd>
          </div>
          <div>
            <dt>Event date</dt>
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
    <Link className="demo-row demo-row-link" aria-label={label} href={href}>
      {children}
      <ArrowRightIcon className="demo-row-arrow" size={18} aria-hidden />
    </Link>
  )
}
