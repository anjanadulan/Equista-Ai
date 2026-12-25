import Link from "next/link"
import {
  ArrowLeftIcon,
  CameraIcon,
  ClipboardTextIcon,
  HandHeartIcon,
  PackageIcon,
  SealCheckIcon,
  SortDescendingIcon,
  TranslateIcon,
  XIcon,
} from "@phosphor-icons/react/dist/ssr"

import { getTranslator } from "@/lib/i18n/server"
import type { Translator } from "@/lib/i18n/messages"
import type { ListingFilters, SafeListing } from "@/lib/reports/model"
import { localizePhotoOnly } from "@/lib/reports/photo-first"
import type { TaxonomyItem } from "@/lib/workspace/model"
import { ItemRow, ListingFacts } from "./browse-card"
import { BrowseFilters, BrowseSearch } from "./browse-controls"
import styles from "./browse.module.css"
import { StepExplainer } from "./dashboard-layout"
import { searchHref } from "./search-href"
import { ActionLink, Callout, EmptyState, FilterTabs, ItemArt, Status } from "./ui"

/** One search per script, so people can see that any of them works. */
const examples = ["blue bottle", "kalu bag", "කුඩය", "கண்ணாடி"]

const options = (items: TaxonomyItem[]) => items.map(({ id, name }) => ({ value: id, label: name }))
const nameOf = (items: TaxonomyItem[], id: string) => items.find((item) => item.id === id)?.name

export async function SearchScreen({
  listings,
  hasMore,
  filters,
  categories,
  zones,
}: {
  listings: SafeListing[]
  hasMore: boolean
  filters: ListingFilters
  categories: TaxonomyItem[]
  zones: TaxonomyItem[]
}) {
  const translator = await getTranslator()
  const { t } = translator
  const chips = [
    filters.q && { field: "q", label: "“" + filters.q + "”" },
    filters.category && { field: "category", label: nameOf(categories, filters.category) ?? t("search.category") },
    filters.zone && { field: "zone", label: nameOf(zones, filters.zone) ?? t("search.campusZone") },
  ].filter((chip) => chip !== "")
  const kinds = [
    { value: "", label: t("search.kindAll") },
    { value: "Found", label: t("search.found") },
    { value: "Lost", label: t("search.lost") },
  ] as const

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div>
          <h1>{t("search.exploreItems")}</h1>
          <p>{t("search.browseDetail")}</p>
        </div>
        <div className={styles.searchRow}>
          <BrowseSearch filters={filters} />
          <ActionLink href="/workspace/search?mode=photo" variant="secondary" className={styles.photoLink}>
            <CameraIcon size={22} weight="duotone" aria-hidden /> {t("search.withPhoto")}
          </ActionLink>
        </div>
        <div className={styles.languages}>
          <p id="item-search-languages">
            <TranslateIcon size={20} aria-hidden /> {t("search.languageHint")}
          </p>
          {!filters.q && (
            <ul aria-label={t("search.examples")}>
              {examples.map((example) => (
                <li key={example}><Link href={searchHref({ q: example })}>{example}</Link></li>
              ))}
            </ul>
          )}
        </div>
      </header>

      <div className={styles.toolbar}>
        <FilterTabs
          label={t("search.kindSwitch")}
          current={filters.kind}
          tabs={kinds.map((tab) => ({ ...tab, href: searchHref({ ...filters, kind: tab.value }) }))}
        />
        <BrowseFilters filters={filters} categories={options(categories)} zones={options(zones)} />
      </div>

      <section className={styles.results} aria-labelledby="search-results-title">
        <div className={styles.resultsHead}>
          <h2 id="search-results-title" aria-live="polite">
            {filters.invalid
              ? t("search.searchResults")
              : hasMore || filters.page > 1
                ? t("common.pageNumber", { number: filters.page })
                : t("search.itemCount", { count: listings.length })}
          </h2>
          {listings.length > 1 && (
            <p>
              <SortDescendingIcon size={18} aria-hidden />
              {t(filters.q ? "search.sortBest" : "search.sortNewest")}
            </p>
          )}
        </div>

        {chips.length > 0 && !filters.invalid && (
          <ul className={styles.chips} aria-label={t("search.activeFilters")}>
            {chips.map(({ field, label }) => (
              <li key={field}>
                <Link
                  href={searchHref({ ...filters, [field]: "" })}
                  aria-label={t("search.removeFilter", { name: label })}
                  scroll={false}
                >
                  <span>{label}</span> <XIcon size={16} weight="bold" aria-hidden />
                </Link>
              </li>
            ))}
            {chips.length > 1 && (
              <li><Link className={styles.clear} href={searchHref({ kind: filters.kind })}>{t("search.clearAll")}</Link></li>
            )}
          </ul>
        )}

        {filters.invalid ? (
          <Callout
            tone="warning"
            title={t("search.checkYourSearchFilters")}
            action={<ActionLink href="/workspace/search" variant="secondary">{t("search.seeAll")}</ActionLink>}
          >
            {t("search.chooseValidFiltersAndUseUpTo")}
          </Callout>
        ) : listings.length ? (
          <ul className={styles.list}>
            {listings.map((listing) => (
              <li key={listing.id}><ItemRow listing={listing} translator={translator} /></li>
            ))}
          </ul>
        ) : (
          <NothingFound filters={filters} translator={translator} />
        )}

        {!filters.invalid && (hasMore || filters.page > 1) && (
          <nav className={styles.pages} aria-label={t("search.searchResultPages")}>
            {filters.page > 1 && (
              <ActionLink variant="secondary" href={searchHref(filters, filters.page - 1)}>
                {t("search.previousPage")}
              </ActionLink>
            )}
            {hasMore && (
              <ActionLink variant="secondary" href={searchHref(filters, filters.page + 1)}>
                {t("search.nextPage")}
              </ActionLink>
            )}
          </nav>
        )}
      </section>
    </div>
  )
}

function NothingFound({ filters, translator: { t } }: { filters: ListingFilters; translator: Translator }) {
  const finder = filters.kind === "Lost"
  const narrowed = Boolean(filters.q || filters.kind || filters.category || filters.zone || filters.page > 1)
  return (
    <EmptyState
      title={
        filters.q
          ? t("search.nothingFor", { query: filters.q })
          : t(narrowed ? "search.nothingWithFilters" : "search.nothingYet")
      }
      detail={t(finder ? "search.foundKeepLooking" : "search.lostKeepLooking")}
      action={
        <div className={styles.emptyActions}>
          <ActionLink href={"/workspace/reports/new?kind=" + (finder ? "Found" : "Lost")}>
            {t(finder ? "dash.foundAction" : "dash.lostAction")}
          </ActionLink>
          {narrowed && (
            <ActionLink href="/workspace/search" variant="secondary">{t("search.seeAll")}</ActionLink>
          )}
        </div>
      }
    />
  )
}

export async function ListingScreen({
  listing: stored,
  owned,
  claimId,
  startClaimHref,
}: {
  listing: SafeListing
  owned: boolean
  /** The viewer already has an active claim on this item. */
  claimId: string | null
  startClaimHref?: string
}) {
  const translator = await getTranslator()
  const { t } = translator
  const listing = localizePhotoOnly(stored, t)
  const found = listing.kind === "Found"
  return (
    <div className={styles.page}>
      <Link className="eq-back" href="/workspace/search">
        <ArrowLeftIcon size={16} aria-hidden /> {t("search.exploreItems")}
      </Link>
      <article className={styles.itemHead}>
        <ItemArt listing={stored} />
        <div className={styles.itemCopy}>
          <span className={styles.tags}>
            <Status>{listing.kind}</Status>
            <Status translate={false}>{listing.categoryName}</Status>
          </span>
          <h1>{listing.title}</h1>
          <p>{listing.summary}</p>
          <ListingFacts listing={listing} translator={translator} />
        </div>
      </article>
      {owned ? (
        <div className={`${styles.band} eq-pastel-lavender`}>
          <div><strong>{t("search.ownReport")}</strong></div>
          <ActionLink href={"/workspace/reports/" + listing.id}>{t("search.openMyReport")}</ActionLink>
        </div>
      ) : claimId ? (
        <div className={`${styles.band} eq-pastel-lavender`}>
          <div><strong>{t("search.alreadyClaimed")}</strong>{t("search.alreadyClaimedDetail")}</div>
          <ActionLink href={"/workspace/claims/" + claimId}>{t("search.openMyClaim")}</ActionLink>
        </div>
      ) : startClaimHref ? (
        <div className={`${styles.band} eq-pastel-mint`}>
          <ActionLink href={startClaimHref}>
            <SealCheckIcon size={20} weight="fill" aria-hidden /> {t("search.thisIsMine")}
          </ActionLink>
          <div>{t("search.photoHiddenHere")}</div>
        </div>
      ) : found ? (
        <div className={`${styles.band} eq-pastel-orange`}>
          <div><strong>{t("search.notClaimable")}</strong>{t("search.notClaimableDetail")}</div>
        </div>
      ) : (
        <div className={`${styles.band} eq-pastel-mint`}>
          <ActionLink href="/workspace/reports/new?kind=Found">
            <HandHeartIcon size={20} weight="duotone" aria-hidden /> {t("search.foundIt")}
          </ActionLink>
          <div>{t("search.foundItDetail")}</div>
        </div>
      )}
      {found && startClaimHref && !claimId && (
        <StepExplainer
          title={t("search.howClaim")}
          steps={[
            { title: t("search.claimStep1"), detail: t("search.claimStep1Detail"), icon: <ClipboardTextIcon size={28} weight="duotone" />, tone: "lavender" },
            { title: t("search.claimStep2"), detail: t("search.claimStep2Detail"), icon: <SealCheckIcon size={28} weight="duotone" />, tone: "orange" },
            { title: t("search.claimStep3"), detail: t("search.claimStep3Detail"), icon: <PackageIcon size={28} weight="duotone" />, tone: "mint" },
          ]}
        />
      )}
    </div>
  )
}
