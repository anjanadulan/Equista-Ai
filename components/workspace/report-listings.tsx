import { Input } from "@/components/ui/text-controls"
import { ChoiceField } from "@/components/ui/choice-field"
import { SearchFilters } from "@/components/ui/search-filters"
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

export function SearchScreen({
  listings,
  hasMore,
  filters,
  categories,
  zones,
  canReport,
}: {
  listings: SafeListing[]
  hasMore: boolean
  filters: ListingFilters
  categories: TaxonomyItem[]
  zones: TaxonomyItem[]
  canReport: boolean
}) {
  const isFiltered = Boolean(
    filters.q || filters.kind || filters.category || filters.zone
  )
  return (
    <>
      <PageHeading
        title="Explore items"
        detail="Browse lost and found reports across campus."
        action={
          canReport && (
            <ActionLink href="/workspace/reports/new">
              <PlusIcon size={17} aria-hidden /> Report an item
            </ActionLink>
          )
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
          <form action="/workspace/search" method="get">
            <div className="demo-filters">
              <Field id="item-search" label="Keyword">
                <div className="demo-search-field">
                  <MagnifyingGlassIcon size={20} aria-hidden />
                  <Input
                    id="item-search"
                    name="q"
                    type="search"
                    placeholder="Try blue bottle"
                    defaultValue={filters.q}
                    maxLength={MAX_KEYWORD_LENGTH}
                  />
                </div>
              </Field>
              <Field id="item-type" label="Report type">
                <ChoiceField
                  id="item-type"
                  name="kind"
                  defaultValue={filters.kind}
                  options={[
                    { value: "", label: "All types" },
                    { value: "Lost", label: "Lost" },
                    { value: "Found", label: "Found" },
                  ]}
                />
              </Field>
              <Field id="item-category" label="Category">
                <ChoiceField
                  id="item-category"
                  name="category"
                  defaultValue={filters.category}
                  options={[
                    { value: "", label: "All categories" },
                    ...categories.map((item) => ({
                      value: item.id,
                      label: item.name,
                    })),
                  ]}
                />
              </Field>
              <Field id="item-zone" label="Campus zone">
                <ChoiceField
                  id="item-zone"
                  name="zone"
                  defaultValue={filters.zone}
                  options={[
                    { value: "", label: "All zones" },
                    ...zones.map((item) => ({
                      value: item.id,
                      label: item.name,
                    })),
                  ]}
                />
              </Field>
            </div>
            <div className="demo-form-actions">
              <Action type="submit">Search</Action>
              {(isFiltered || filters.invalid) && (
                <ActionLink href="/workspace/search" variant="plain">
                  Clear filters
                </ActionLink>
              )}
            </div>
          </form>
        </SearchFilters>
      </Panel>
      <section aria-labelledby="search-results-title">
        <div className="demo-section-title">
          <h2 id="search-results-title">Search results</h2>
        </div>
        {filters.invalid ? (
          <Feedback
            tone="error"
            title="Check your search filters"
            detail="Choose valid filters and use up to 120 characters for the keyword."
          />
        ) : listings.length ? (
          <div className="demo-gallery">
            {listings.map((listing) => (
              <ItemCard
                key={listing.id}
                listing={listing}
                href={"/workspace/search/" + listing.id}
              />
            ))}
          </div>
        ) : (
          <Feedback
            title="No items found"
            detail={
              filters.page > 1
                ? "This page has no results."
                : isFiltered
                  ? "Try a different keyword or clear the filters."
                  : "New campus reports will appear here."
            }
          />
        )}
        {!filters.invalid && (hasMore || filters.page > 1) && (
          <nav className="demo-form-actions" aria-label="Search result pages">
            {filters.page > 1 && (
              <ActionLink
                variant="secondary"
                href={searchHref(filters, filters.page - 1)}
              >
                Previous page
              </ActionLink>
            )}
            {hasMore && (
              <ActionLink
                variant="secondary"
                href={searchHref(filters, filters.page + 1)}
              >
                Next page
              </ActionLink>
            )}
          </nav>
        )}
      </section>
    </>
  )
}

export function ListingScreen({
  listing,
  owned,
  startClaimHref,
}: {
  listing: SafeListing
  owned: boolean
  startClaimHref?: string
}) {
  return (
    <>
      <Link className="demo-back" href="/workspace/search">
        <ArrowLeftIcon size={16} aria-hidden /> Explore items
      </Link>
      <PageHeading
        title="Item details"
        action={
          startClaimHref ? (
            <ActionLink href={startClaimHref}>Start claim</ActionLink>
          ) : (
            owned && (
              <ActionLink
                href={"/workspace/reports/" + listing.id}
                variant="secondary"
              >
                Open my report
              </ActionLink>
            )
          )
        }
      />
      <ItemDetails listing={listing} />
    </>
  )
}
