import { displayValue } from "@/lib/i18n/labels"
import { getTranslator } from "@/lib/i18n/server"
import type { MessageKey } from "@/lib/i18n/messages"
import Link from "next/link"
import {
  ArrowRightIcon,
  CalendarBlankIcon,
  IdentificationCardIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/dist/ssr"
import { CLAIM_STATUSES } from "@/lib/claims/model"
import type { ClaimSummary } from "@/lib/claims/model"
import type { OwnershipBand } from "@/lib/ownership/model"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import { dateText } from "@/lib/workspace/dates"
import type { ClaimStatus } from "@/lib/workspace/model"
import { personInitials } from "./operations"
import {
  ActionLink,
  EmptyState,
  ItemArt,
  PageHeading,
  Status,
  Tag,
  type PastelTone,
} from "./ui"
import type { ClaimItem } from "./claims-data"
import { WorkflowFilters, WorkflowPagination } from "./workflow-list"
import styles from "./claims.module.css"

export const claimTones: Record<ClaimStatus, PastelTone> = {
  Pending: "orange",
  Approved: "mint",
  Rejected: "pink",
  Withdrawn: "lavender",
  "Handed over": "mint",
}

const bandLabels = {
  strong: { segments: 3, label: "ui.evidenceStrong" },
  mixed: { segments: 2, label: "ui.evidenceMixed" },
  weak: { segments: 1, label: "ui.evidenceWeak" },
  none: { segments: 0, label: "ui.evidenceNone" },
} as const satisfies Record<OwnershipBand, { segments: number; label: MessageKey }>

const claimantNow = {
  Pending: "claiming.nowPending",
  Approved: "claiming.nowApproved",
  Rejected: "claiming.nowRejected",
  Withdrawn: "claiming.nowWithdrawn",
  "Handed over": "claiming.nowReturned",
} as const satisfies Record<ClaimStatus, MessageKey>

/** Filter value that shows every status. The queue opens on the claims that need a decision. */
export const ALL_CLAIMS = "all"

export function claimStatusFilter(raw: string | string[] | undefined) {
  return CLAIM_STATUSES.find((status) => status === raw) ?? null
}

/** Strength of evidence in words. For staff only: a claimant must never see it. */
export async function BandNote({ band }: { band: OwnershipBand }) {
  const { t } = await getTranslator()
  const { segments, label } = bandLabels[band]
  return (
    <span className={styles.band} data-band={band}>
      <span aria-hidden>
        {[0, 1, 2].map((index) => <i key={index} data-on={index < segments || undefined} />)}
      </span>
      {t(label)}
    </span>
  )
}

/** Rules approved it and no custodian has confirmed it yet. */
const automatic = ({ instant }: ClaimSummary) => instant === "open" || instant === "contested"

export async function ClaimRow({
  claim,
  staff = false,
}: {
  claim: ClaimSummary
  staff?: boolean
}) {
  const { t, locale } = await getTranslator()
  return (
    <Link
      className="eq-row eq-row-link"
      prefetch={false}
      href={(staff ? "/workspace/review/" : "/workspace/claims/") + claim.id}
    >
      <span className="eq-row-icon tone-blue">
        <IdentificationCardIcon size={21} aria-hidden />
      </span>
      <span className="eq-row-text">
        <strong>{claim.title}</strong>
        <small>
          {staff && claim.claimantName + " · "}
          {dateText(claim.at, false, "Asia/Colombo", locale)}
        </small>
      </span>
      <span className="eq-tags">
        {automatic(claim) ? <Tag>{t("reviewing.instantTitle")}</Tag> : <Status>{claim.status}</Status>}
        {staff &&
          claim.reviewConflict &&
          (claim.status === "Pending" || claim.status === "Approved") && (
            <Status>{t("claims.needsAnotherCustodian")}</Status>
          )}
      </span>
    </Link>
  )
}

export async function ClaimsScreen({
  claims,
  items,
  status,
  page,
  hasMore,
  staff = false,
}: {
  claims: ClaimSummary[]
  items: Map<string, ClaimItem>
  status: ClaimStatus | null
  page: number
  hasMore: boolean
  staff?: boolean
}) {
  const translator = await getTranslator()
  const { t } = translator
  const path = staff ? "/workspace/review" : "/workspace/claims"
  const filters: { value: ClaimStatus | null; label: string }[] = staff
    ? [
        { value: "Pending", label: t("reviewing.toCheck") },
        { value: "Approved", label: t("reviewing.toHandOver") },
        { value: "Handed over", label: displayValue(translator, "Handed over") },
        { value: "Rejected", label: displayValue(translator, "Rejected") },
        { value: "Withdrawn", label: displayValue(translator, "Withdrawn") },
        { value: null, label: t("reviewing.everything") },
      ]
    : [
        { value: null, label: t("claiming.allClaims") },
        ...CLAIM_STATUSES.map((value) => ({ value, label: displayValue(translator, value) })),
      ]
  const filterValue = (value: ClaimStatus | null) => value ?? (staff ? ALL_CLAIMS : null)
  // Nothing to filter yet, so a first-time claimant sees only what to do next.
  const firstTime = !staff && status === null && page === 1 && claims.length === 0

  return (
    <>
      <PageHeading
        title={t(staff ? "claims.reviewQueue" : "claims.myClaims")}
        detail={t(staff ? "reviewing.listDetail" : "claiming.listDetail")}
      />
      {!firstTime && (
        <WorkflowFilters
          path={path}
          active={filterValue(status)}
          items={filters.map(({ value, label }) => ({ value: filterValue(value), label }))}
        />
      )}
      {claims.length > 0 ? (
        <ul className={styles.list}>
          {claims.map((claim) => (
            <li key={claim.id}>
              <ClaimCard claim={claim} item={items.get(claim.id)} staff={staff} path={path} />
            </li>
          ))}
        </ul>
      ) : staff ? (
        <EmptyState
          art="done"
          title={t(status === "Pending" ? "reviewing.emptyTitle" : "claiming.emptyFilter")}
          detail={t(status === "Pending" ? "reviewing.emptyDetail" : "reviewing.emptyFilterDetail")}
        />
      ) : (
        <EmptyState
          title={t(firstTime ? "claiming.emptyTitle" : "claiming.emptyFilter")}
          detail={t(firstTime ? "claiming.emptyDetail" : "claiming.emptyFilterDetail")}
          action={firstTime ? (
            <ActionLink href="/workspace/search?kind=Found">{t("claims.findItems")}</ActionLink>
          ) : undefined}
        />
      )}
      <WorkflowPagination path={path} filter={filterValue(status)} page={page} hasMore={hasMore} />
    </>
  )
}

async function ClaimCard({ claim, item, staff, path }: {
  claim: ClaimSummary
  item: ClaimItem | undefined
  staff: boolean
  path: string
}) {
  const translator = await getTranslator()
  const { t, locale } = translator
  const open = claim.status === "Pending" || claim.status === "Approved"
  const needsAnother = staff && claim.reviewConflict && open
  const found = item && localizePhotoOnly(item.item, t)
  return (
    <article className={styles.row}>
      <div className={styles.thumb}>
        {item && <ItemArt listing={item.item} photo={item.photo} />}
      </div>
      <div className={styles.copy}>
        <h2>
          <Link href={path + "/" + claim.id} prefetch={false}>{found?.title ?? claim.title}</Link>
        </h2>
        {staff ? (
          <p className={styles.person}>
            <span className="eq-avatar eq-pastel-lavender" aria-hidden>{personInitials(claim.claimantName)}</span>
            {t("reviewing.claimedBy", { name: claim.claimantName })}
          </p>
        ) : (
          <p>{t(claimantNow[claim.status])}</p>
        )}
        <p className={styles.meta}>
          <span>
            <CalendarBlankIcon size={16} aria-hidden />
            <time dateTime={new Date(claim.at).toISOString()}>{dateText(claim.at, false, "Asia/Colombo", locale)}</time>
          </span>
          {staff && open && item && item.rivals > 0 && (
            <strong>
              <UsersThreeIcon size={17} weight="fill" aria-hidden />
              {t("reviewing.rivals", { count: item.rivals })}
            </strong>
          )}
        </p>
      </div>
      <div className={styles.side}>
        {staff && claim.band && <BandNote band={claim.band} />}
        <span className={styles.tags}>
          {automatic(claim)
            ? <Tag tone={claim.instant === "contested" ? "orange" : "lavender"}>{t("reviewing.instantTitle")}</Tag>
            : <Tag tone={claimTones[claim.status]}>{displayValue(translator, claim.status)}</Tag>}
          {needsAnother && <Tag tone="pink">{t("claims.needsAnotherCustodian")}</Tag>}
        </span>
        <span className={styles.go} aria-hidden>
          {staff && (claim.status === "Pending" || claim.instant === "contested") && !needsAnother ? t("reviewing.check") : t("reviewing.open")}
          <ArrowRightIcon size={16} />
        </span>
      </div>
    </article>
  )
}
