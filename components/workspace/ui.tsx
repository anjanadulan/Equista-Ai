"use client"

import { displayValue } from "@/lib/i18n/labels"
import type { Locale } from "@/lib/i18n/locale"
import { useTranslator } from "@/lib/i18n/client"
import Image from "next/image"
import Link from "next/link"
import { dateText } from "@/lib/workspace/dates"
import {
  ArrowRightIcon,
  CheckCircleIcon,
  CheckIcon,
  CircleNotchIcon,
  CompassIcon,
  EyeSlashIcon,
  ImageBrokenIcon,
  InfoIcon,
  LockSimpleIcon,
  ProhibitIcon,
  SealCheckIcon,
  WarningCircleIcon,
  WarningIcon,
} from "@phosphor-icons/react"
import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from "react"
import type { Listing, TaxonomyItem } from "@/lib/workspace/model"
import type { OwnedReport, SafeListing } from "@/lib/reports/model"
import type { OwnershipBand } from "@/lib/ownership/model"
import { cn } from "@/lib/utils"
import { localizePhotoOnly, PHOTO_FIRST_TITLE } from "@/lib/reports/photo-first"
import { reportPhotoSrc } from "./report-photo-src"
import { itemPicture, photoOnlyPicture } from "./item-picture"
import { EmptyArt, type EmptyArtKind } from "./public-art"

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
    "Handed over": "green",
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

export function FormHeader({ title, description, icon }: {
  title: string
  description?: string
  icon?: ReactNode
}) {
  return (
    <header className="eq-form-header">
      {icon && <span className="eq-form-header-icon" aria-hidden>{icon}</span>}
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
    </header>
  )
}

export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="eq-form-section">
      <h3>{title}</h3>
      <div className="eq-form-grid">{children}</div>
    </section>
  )
}

export function FormActions({ children }: { children: ReactNode }) {
  return <div className="eq-form-actions eq-form-footer">{children}</div>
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
    const firstInvalid = feedback.current
      ?.closest("form")
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (firstInvalid instanceof HTMLFieldSetElement) {
      firstInvalid.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus()
    } else {
      firstInvalid?.focus()
    }
  }, [error])
  if (error)
    return (
      <p ref={feedback} className="eq-form-error" role="alert">
        <WarningCircleIcon size={18} aria-hidden />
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
  optional,
}: {
  id: string
  label: string
  hint?: string
  error?: string
  children: ReactNode
  wide?: boolean
  /** Shows a decorative marker. Pass `required` to the control too, which sets the native and ARIA state. */
  required?: boolean
  optional?: boolean
}) {
  const { t } = useTranslator()
  let showRequired = required ?? false
  const controls = Children.map(children, (child) => {
    if (
      !isValidElement<{ id?: string; required?: boolean; "aria-describedby"?: string }>(child) ||
      child.props.id !== id
    ) return child
    showRequired ||= required === undefined && Boolean(child.props.required)
    const a11y = fieldA11y(id, error, Boolean(hint))
    const descriptions = new Set(
      [child.props["aria-describedby"], a11y["aria-describedby"]].filter(Boolean).join(" ").split(/\s+/).filter(Boolean)
    )
    return cloneElement(child, {
      "aria-describedby": [...descriptions].join(" ") || undefined,
      ...(error ? { "aria-invalid": true } : {}),
    })
  })
  return (
    <div className={"eq-field" + (wide ? " eq-field-wide" : "")}>
      <div className="eq-field-heading">
        <label htmlFor={id}>
          {label}
          {showRequired && <span className="eq-field-required" aria-hidden> *</span>}
        </label>
        {optional && !showRequired && <small>{t("forms.optional")}</small>}
      </div>
      {controls}
      {error && (
        <small className="eq-field-error" id={id + "-error"}>
          <WarningCircleIcon size={16} aria-hidden />
          {error}
        </small>
      )}
      {hint && <small id={id + "-hint"}>{hint}</small>}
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

/** A report photo the viewer may see. "preview" is the blurred version for a matched person. */
export type ReportPhoto = {
  reportId: string
  revision: number
  variant?: "clear" | "preview" | null
}

function BottleGlyph() {
  return (
    <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path data-fill fill="currentColor" d="M100 60v18c0 14-20 20-20 42v96a16 16 0 0 0 16 16h64a16 16 0 0 0 16-16v-96c0-22-20-28-20-42V60Z" />
      <path d="M96 24h64v36H96ZM80 136h96M80 184h96" />
    </svg>
  )
}

function EarbudsGlyph() {
  return (
    <svg viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {[undefined, "translate(256 0) scale(-1 1)"].map((transform) => (
        <g key={transform ?? "left"} transform={transform}>
          <path data-fill fill="currentColor" d="M70 44c26 0 44 18 44 44v110a14 14 0 0 1-14 14h-4a14 14 0 0 1-14-14v-66H70a44 44 0 0 1 0-88Z" />
          <path d="M56 74a20 20 0 0 0 0 28M82 184h32" />
        </g>
      ))}
    </svg>
  )
}

/** The report's photo, or a line icon of what the title says the item is. */
export function ItemArt({
  listing,
  large = false,
  photo,
  comparing = false,
}: {
  listing: DisplayListing
  large?: boolean
  photo?: ReportPhoto | null
  /** People compare real photos here, so a missing one says "No photo" instead of showing an icon. */
  comparing?: boolean
}) {
  const { t } = useTranslator()
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null)
  const photoSrc = photo ? reportPhotoSrc(photo) : null
  const showPhoto = photoSrc && photoSrc !== failedPhoto
  large ||= comparing
  if (showPhoto) {
    return (
      <div className={cn("eq-item-art eq-item-photo", large && "eq-item-art-large")}>
        <Image
          src={photoSrc}
          alt={large ? t("reports.privateReportPhoto") : ""}
          width={large ? 640 : 176}
          height={large ? 480 : 176}
          referrerPolicy="no-referrer"
          onError={() => setFailedPhoto(photoSrc)}
          unoptimized
        />
        {photo?.variant === "preview" && (
          <span className="eq-photo-lock" title={t("ui.photoBlurred")}>
            <LockSimpleIcon size={14} weight="fill" aria-hidden />
            <span className="eq-sr-only">{t("ui.photoBlurred")}</span>
          </span>
        )}
      </div>
    )
  }
  if (comparing) {
    return (
      <div className="eq-item-art eq-item-art-large eq-item-no-photo">
        <ImageBrokenIcon size={34} aria-hidden /> {t("ui.noPhoto")}
      </div>
    )
  }
  const photoOnly = listing.title === PHOTO_FIRST_TITLE || listing.title === t("reports.photoOnlyTitle")
  const picture = photoOnly
    ? photoOnlyPicture
    : itemPicture(listing.title, "categoryName" in listing ? listing.categoryName : listing.categoryId)
  return (
    <div className={cn("eq-item-art", `eq-pastel-${picture.tone}`, large && "eq-item-art-large")}>
      <span className="eq-item-glyph" aria-hidden>
        {picture.icon === "earbuds" ? <EarbudsGlyph />
          : picture.icon === "bottle" ? <BottleGlyph />
          : <picture.icon weight="duotone" />}
      </span>
    </div>
  )
}

export function ItemDetails({
  listing,
  categories = [],
  zones = [],
  photo,
}: {
  listing: DisplayListing
  categories?: TaxonomyItem[]
  zones?: TaxonomyItem[]
  photo?: ReportPhoto | null
}) {
  const { locale, t } = useTranslator()
  listing = localizePhotoOnly(listing, t)
  const { category, zone } = listingLabels(listing, categories, zones, t("labels.other"))
  const date = listingDate(listing, true, locale)
  return (
    <Panel className="eq-item-details">
      {photo?.variant === "preview" ? (
        <BlurredPhoto
          src={reportPhotoSrc(photo)}
          alt={t("matches.blurredPhotoAlt")}
          caption={t("matches.blurredWhy")}
        />
      ) : (
        <ItemArt listing={listing} photo={photo} large />
      )}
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

export function SectionHeader({ id, title, detail, action }: {
  /** Put the same id in `aria-labelledby` of the section it names. */
  id?: string
  title: string
  detail?: string
  action?: ReactNode
}) {
  return (
    <header className="eq-section-header">
      <div>
        <h2 id={id}>{title}</h2>
        {detail && <p>{detail}</p>}
      </div>
      {action}
    </header>
  )
}

/** Views of one list: links when the choice is in the address, buttons with `onSelect` when it is not. */
export function FilterTabs({ label, current, tabs, onSelect }: {
  /** Names the group, for example "Filter results". */
  label: string
  /** The `value` of the open tab. */
  current: string
  tabs: readonly { value: string; label: string; count?: number; href?: string }[]
  onSelect?: (value: string) => void
}) {
  const { number } = useTranslator()
  const Group = onSelect ? "div" : "nav"
  return (
    <Group className="eq-tabs" role={onSelect && "group"} aria-label={label}>
      {tabs.map((tab) => {
        const active = tab.value === current
        const content = <>{tab.label}{tab.count !== undefined && <span>{number(tab.count)}</span>}</>
        return tab.href ? (
          <Link key={tab.value} href={tab.href} aria-current={active ? "page" : undefined} scroll={false}>
            {content}
          </Link>
        ) : (
          <button key={tab.value} type="button" aria-pressed={active} onClick={() => onSelect?.(tab.value)}>
            {content}
          </button>
        )
      })}
    </Group>
  )
}

/** A quiet link with an arrow, for the action slot of SectionHeader and Callout. */
export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="eq-more-link">
      {children}
      <ArrowRightIcon size={16} aria-hidden />
    </Link>
  )
}

/**
 * Horizontal steps. `current` is the zero-based index of the step in progress;
 * pass `steps.length` when every step is done. When there is no room for all labels,
 * only the current one is shown and screen readers still get the full list.
 */
export function Stepper({ steps, current, label, size = "regular" }: {
  steps: readonly string[]
  current: number
  /** Names the list, for example "Report steps". */
  label: string
  size?: "regular" | "small"
}) {
  const { t } = useTranslator()
  const shown = Math.min(current, steps.length - 1)
  return (
    <ol className="eq-stepper" data-size={size} aria-label={label}>
      {steps.map((step, index) => {
        const state = index < current ? "done" : index === current ? "current" : "upcoming"
        return (
          <li
            key={step}
            data-state={state}
            data-shown={index === shown || undefined}
            aria-current={state === "current" ? "step" : undefined}
          >
            <span className="eq-stepper-dot" aria-hidden>
              {state === "done" ? <CheckIcon size={size === "small" ? 11 : 15} weight="bold" /> : size === "small" ? null : index + 1}
            </span>
            <span className="eq-stepper-label">
              {size === "regular" && (
                <span className="eq-stepper-count" aria-hidden>
                  {t("ui.stepOf", { current: index + 1, total: steps.length })}{": "}
                </span>
              )}
              {step}
              <span className="eq-sr-only">, {t(state === "done" ? "ui.done" : state === "current" ? "ui.current" : "ui.upcoming")}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

const calloutIcons = { info: InfoIcon, success: CheckCircleIcon, warning: WarningIcon }

/** Pass `live` when the callout appears after an action, so it is announced. */
export function Callout({ tone = "info", title, children, action, icon, live = false }: {
  tone?: "info" | "success" | "warning"
  title: string
  children?: ReactNode
  action?: ReactNode
  icon?: ReactNode
  live?: boolean
}) {
  const Icon = calloutIcons[tone]
  return (
    <div className="eq-callout" data-tone={tone} role={live ? (tone === "warning" ? "alert" : "status") : undefined}>
      <span className="eq-callout-icon" aria-hidden>{icon ?? <Icon size={22} weight="fill" />}</span>
      <div className="eq-callout-copy">
        <strong>{title}</strong>
        {children && <div>{children}</div>}
      </div>
      {action && <div className="eq-callout-action">{action}</div>}
    </div>
  )
}

export function EmptyState({ title, detail, art = "search", action, compact = false }: {
  title: string
  detail?: string
  art?: EmptyArtKind
  /** The next thing to do, usually an ActionLink. */
  action?: ReactNode
  compact?: boolean
}) {
  return (
    <div className="eq-empty" data-compact={compact || undefined}>
      <EmptyArt kind={art} className="eq-empty-art" />
      <div className="eq-empty-copy">
        <h3>{title}</h3>
        {detail && <p>{detail}</p>}
      </div>
      {action}
    </div>
  )
}

/** Fieldset for ChoiceCard radios that share one `name`. */
export function ChoiceGroup({ legend, hint, error, columns = 2, children }: {
  legend: string
  hint?: string
  error?: string
  columns?: 1 | 2 | 3
  children: ReactNode
}) {
  const id = useId()
  return (
    <fieldset
      className="eq-choice-group"
      aria-invalid={error ? true : undefined}
      aria-describedby={[hint && id + "-hint", error && id + "-error"].filter(Boolean).join(" ") || undefined}
    >
      <legend>{legend}</legend>
      {hint && <p id={id + "-hint"} className="eq-choice-hint">{hint}</p>}
      <div className="eq-choice-grid" data-columns={columns}>{children}</div>
      {error && (
        <small className="eq-field-error" id={id + "-error"}>
          <WarningCircleIcon size={16} aria-hidden />
          {error}
        </small>
      )}
    </fieldset>
  )
}

/** A native radio shown as a large card. Extra props such as `defaultChecked` go to the input. */
export function ChoiceCard({ title, detail, icon, tone = "lavender", className, ...input }: Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "title" | "type" | "children"
> & {
  name: string
  value: string
  title: string
  detail?: string
  icon?: ReactNode
  tone?: PastelTone
}) {
  return (
    <label className={cn("eq-choice-card", `eq-pastel-${tone}`, className)}>
      {icon && <span className="eq-choice-card-icon" aria-hidden>{icon}</span>}
      <span className="eq-choice-card-copy">
        <strong>{title}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <input {...input} type="radio" />
    </label>
  )
}

export type TimelineEntry = {
  id: string
  title: string
  detail?: ReactNode
  /** Already formatted for the reader's language. */
  at?: string
  state: "done" | "current" | "upcoming" | "stopped"
}

export function Timeline({ entries, label }: { entries: readonly TimelineEntry[]; label: string }) {
  const { t } = useTranslator()
  return (
    <ol className="eq-timeline" aria-label={label}>
      {entries.map(({ id, title, detail, at, state }) => (
        <li key={id} data-state={state} aria-current={state === "current" ? "step" : undefined}>
          <span className="eq-timeline-dot" aria-hidden>
            {state === "done" && <CheckIcon size={13} weight="bold" />}
            {state === "stopped" && <ProhibitIcon size={14} weight="bold" />}
          </span>
          <div className="eq-timeline-copy">
            <strong>{title}<span className="eq-sr-only">, {t(`ui.${state}`)}</span></strong>
            {at && <small>{at}</small>}
            {detail && <div>{detail}</div>}
          </div>
        </li>
      ))}
    </ol>
  )
}

const bands = {
  strong: { segments: 3, label: "ui.evidenceStrong", icon: SealCheckIcon },
  mixed: { segments: 2, label: "ui.evidenceMixed", icon: InfoIcon },
  weak: { segments: 1, label: "ui.evidenceWeak", icon: WarningIcon },
  none: { segments: 0, label: "ui.evidenceNone", icon: InfoIcon },
} as const

/** Strength of evidence as words and three segments. Never a number, because it is not a probability. */
export function BandMeter({ band, label, detail }: {
  band: OwnershipBand
  /** Replaces the default words, for example "Strong match". */
  label?: string
  detail?: string
}) {
  const { t } = useTranslator()
  const { segments, label: words, icon: Icon } = bands[band]
  return (
    <div className="eq-band" data-band={band}>
      <div className="eq-band-head">
        <Icon size={20} weight="fill" aria-hidden />
        <strong>{label ?? t(words)}</strong>
      </div>
      <span className="eq-band-track" aria-hidden>
        {[0, 1, 2].map((index) => <span key={index} data-on={index < segments || undefined} />)}
      </span>
      {detail && <p>{detail}</p>}
    </div>
  )
}

/**
 * Frame for a photo that has been blurred before it left the server. It adds the lock
 * badge and caption only; it does not hide anything itself, so never give it the original.
 */
export function BlurredPhoto({ src, alt, caption, badge, className, children }: {
  src?: string
  alt: string
  caption?: ReactNode
  badge?: string
  className?: string
  /** Use instead of `src` to fill the slot with your own image element. */
  children?: ReactNode
}) {
  const { t } = useTranslator()
  const [failed, setFailed] = useState<string | null>(null)
  const image = src && failed !== src
  return (
    <figure className={cn("eq-blurred", className)}>
      <div className="eq-blurred-slot">
        {children ?? (image ? (
          <Image
            src={src}
            alt={alt}
            width={640}
            height={480}
            referrerPolicy="no-referrer"
            onError={() => setFailed(src)}
            unoptimized
          />
        ) : (
          <span className="eq-blurred-fallback" role="img" aria-label={alt}>
            <EyeSlashIcon size={38} weight="duotone" aria-hidden />
          </span>
        ))}
        <span className="eq-blurred-badge">
          <LockSimpleIcon size={14} weight="fill" aria-hidden />
          {badge ?? t("ui.photoBlurred")}
        </span>
      </div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  )
}
