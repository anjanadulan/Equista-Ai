import { getTranslator } from "@/lib/i18n/server"
import { Input } from "@/components/ui/text-controls"
import { ChoiceField } from "@/components/ui/choice-field"
import { SearchFilters } from "@/components/ui/search-filters"
import { MotionList } from "@/components/ui/motion-list"
import Form from "next/form"
import Link from "next/link"
import {
  ArrowLeftIcon,
  MagnifyingGlassIcon,
  PlusIcon,
} from "@phosphor-icons/react/dist/ssr"

import type { TaxonomyItem } from "@/lib/workspace/model"
import { MAX_KEYWORD_LENGTH } from "@/lib/reports/model"
import type { ListingFilters, SafeListing } from "@/lib/reports/model"

import {
  Action,
  ActionLink,
  Feedback,
  Field,
  ItemCard,
  ItemDetails,
  PageHeading,
  Panel,
} from "./ui"

function searchHref(filters: ListingFilters, page: number) {
  const query = new URLSearchParams()
  for (const field of ["q", "kind", "category", "zone"] as const) {
    if (filters[field]) query.set(field, filters[field])
  }
  if (page > 1) query.set("page", String(page))
  return "/workspace/search" + (query.size ? "?" + query : "")
}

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
  const { t } = await getTranslator()
  const isFiltered = Boolean(
    filters.q || filters.kind || filters.category || filters.zone
  )
  return (
    <>
      <PageHeading
        title={t("search.exploreItems")}
        detail={t("search.browseLostAndFoundReportsAcrossCampus")}
        action={
          <ActionLink href="/workspace/reports/new">
            <PlusIcon size={17} aria-hidden /> {" "}{t("search.reportAnItem")}
          </ActionLink>
        }
      />
      <Panel>
        <SearchFilters
          activeCount={
            [filters.q, filters.kind, filters.category, filters.zone].filter(
              Boolean
            ).length
          }
        >
          <Form action="/workspace/search" key={searchHref(filters, 1)} className="eq-filter-toolbar">
            <div className="eq-filters">
              <Field id="item-search" label={t("search.keyword")}>
                <div className="eq-search-field">
                  <MagnifyingGlassIcon size={20} aria-hidden />
                  <Input
                    id="item-search"
                    name="q"
                    type="search"
                    placeholder={t("search.tryBlueBottle")}
                    defaultValue={filters.q}
                    maxLength={MAX_KEYWORD_LENGTH}
                  />
                </div>
              </Field>
              <Field id="item-type" label={t("search.reportType")}>
                <ChoiceField
                  id="item-type"
                  name="kind"
                  defaultValue={filters.kind}
                  options={[
                    { value: "", label: t("search.allTypes") },
                    { value: "Lost", label: t("search.lost") },
                    { value: "Found", label: t("search.found") },
                  ]}
                />
              </Field>
              <Field id="item-category" label={t("search.category")}>
                <ChoiceField
                  id="item-category"
                  name="category"
                  defaultValue={filters.category}
                  options={[
                    { value: "", label: t("search.allCategories") },
                    ...categories.map((item) => ({
                      value: item.id,
                      label: item.name,
                    })),
                  ]}
                />
              </Field>
              <Field id="item-zone" label={t("search.campusZone")}>
                <ChoiceField
                  id="item-zone"
                  name="zone"
                  defaultValue={filters.zone}
                  options={[
                    { value: "", label: t("search.allZones") },
                    ...zones.map((item) => ({
                      value: item.id,
                      label: item.name,
                    })),
                  ]}
                />
              </Field>
            </div>
            <div className="eq-form-actions">
              <Action type="submit">{t("search.search")}</Action>
              {(isFiltered || filters.invalid) && (
                <ActionLink href="/workspace/search" variant="plain">
                  {t("search.clearFilters")}
                </ActionLink>
              )}
            </div>
          </Form>
        </SearchFilters>
      </Panel>
      <section aria-labelledby="search-results-title">
        <div className="eq-section-title">
          <h2 id="search-results-title">{t("search.searchResults")}</h2>
        </div>
        {filters.invalid ? (
          <Feedback
            tone="error"
            title={t("search.checkYourSearchFilters")}
            detail={t("search.chooseValidFiltersAndUseUpTo")}
          />
        ) : (
          <MotionList
            className="eq-gallery"
            empty={
              <Feedback
                title={t("search.noItemsFound")}
                detail={
                  filters.page > 1
                    ? t("search.thisPageHasNoResults")
                    : isFiltered
                      ? t("search.tryADifferentKeywordOrClearThe")
                      : t("search.newCampusReportsWillAppearHere")
                }
              />
            }
          >
            {listings.map((listing) => (
              <ItemCard
                key={listing.id}
                listing={listing}
                href={"/workspace/search/" + listing.id}
              />
            ))}
          </MotionList>
        )}
        {!filters.invalid && (hasMore || filters.page > 1) && (
          <nav className="eq-form-actions" aria-label={t("search.searchResultPages")}>
            {filters.page > 1 && (
              <ActionLink
                variant="secondary"
                href={searchHref(filters, filters.page - 1)}
              >
                {t("search.previousPage")}
              </ActionLink>
            )}
            {hasMore && (
              <ActionLink
                variant="secondary"
                href={searchHref(filters, filters.page + 1)}
              >
                {t("search.nextPage")}
              </ActionLink>
            )}
          </nav>
        )}
      </section>
    </>
  )
}

export async function ListingScreen({
  listing,
  owned,
  startClaimHref,
}: {
  listing: SafeListing
  owned: boolean
  startClaimHref?: string
}) {
  const { t } = await getTranslator()
  return (
    <>
      <Link className="eq-back" href="/workspace/search">
        <ArrowLeftIcon size={16} aria-hidden /> {" "}{t("search.exploreItems")}
      </Link>
      <PageHeading
        title={t("search.itemDetails")}
        action={
          startClaimHref ? (
            <ActionLink href={startClaimHref}>{t("search.startClaim")}</ActionLink>
          ) : (
            owned && (
              <ActionLink
                href={"/workspace/reports/" + listing.id}
                variant="secondary"
              >
                {t("search.openMyReport")}
              </ActionLink>
            )
          )
        }
      />
      <ItemDetails listing={listing} />
    </>
  )
}
