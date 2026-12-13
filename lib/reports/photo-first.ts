export const PHOTO_FIRST_CATEGORY = "a5994d55-e296-4bb8-82e4-25ce8aefce10"
export const PHOTO_FIRST_ZONE = "a5994d55-e296-4bb8-82e4-25ce8aefce11"
/** Name seeded for PHOTO_FIRST_ZONE in db/migrations/0013_photo_first_matching.sql. */
export const PHOTO_FIRST_ZONE_NAME = "Location not provided"
/** Built-in rows that photo-only Found reports use. They are never offered as a choice. */
export const SYSTEM_TAXONOMY_IDS: ReadonlySet<string> = new Set([PHOTO_FIRST_CATEGORY, PHOTO_FIRST_ZONE])
export const PHOTO_FIRST_CATEGORY_SLUG = "photo-first-uncategorized"
export const PHOTO_FIRST_TITLE = "Found item"
export const PHOTO_FIRST_SUMMARY = "Photo submitted for matching. No item description or location was provided."

type PhotoOnlyText = "reports.photoOnlyTitle" | "reports.photoOnlySummary" | "reports.photoOnlyCategory" | "reports.photoOnlyZone"

/**
 * Photo-only Found reports store fixed English placeholders. Swap them for translated
 * display text; every other listing is returned unchanged.
 */
export function localizePhotoOnly<
  T extends { title: string; summary?: string | null; categoryName?: string; zoneName?: string },
>(listing: T, t: (key: PhotoOnlyText) => string): T {
  if (listing.title !== PHOTO_FIRST_TITLE || listing.summary !== PHOTO_FIRST_SUMMARY) return listing
  return {
    ...listing,
    title: t("reports.photoOnlyTitle"),
    summary: t("reports.photoOnlySummary"),
    ...("categoryName" in listing && { categoryName: t("reports.photoOnlyCategory") }),
    ...("zoneName" in listing && { zoneName: t("reports.photoOnlyZone") }),
  }
}
