import { PHOTO_FIRST_CATEGORY, PHOTO_FIRST_ZONE, PHOTO_FIRST_TITLE, PHOTO_FIRST_SUMMARY } from "./photo-first.ts"
import { JINA_EMBEDDING_VERSION } from "../matching/model.ts"
import { MAX_KEYWORD_LENGTH, MAX_PHOTO_BYTES, PHOTO_TYPES } from "./model.ts"
import type {
  ListingFilters,
  PhotoMode,
  ReportError,
  SearchParams,
} from "./model.ts"

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const localTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
const contactPattern =
  /[\w.%+-]+@[\w.-]+\.[a-z]{2,}|(?:https?:\/\/|www\.)\S+|(?<!\w)(?:\+?94[ .-]?|0)[1-9](?:[ .-]?\d){8}(?!\w)/i
const campusClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Colombo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
})

export function isReportId(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value)
}

export function positiveInteger(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value)) return null
  const number = Number(value)
  return number <= 2_147_483_647 ? number : null
}

export function toCampusInput(value: string | Date): string {
  const parts = Object.fromEntries(
    campusClock
      .formatToParts(new Date(value))
      .map(({ type, value }) => [type, value])
  )
  return (
    parts.year.padStart(4, "0") +
    "-" +
    parts.month +
    "-" +
    parts.day +
    "T" +
    parts.hour +
    ":" +
    parts.minute
  )
}

export function parseCampusTime(value: string, now = new Date()) {
  if (!localTimePattern.test(value)) return null
  const nominal = Date.parse(value + "Z")
  if (!Number.isFinite(nominal)) return null
  const campusNominal = Date.parse(toCampusInput(new Date(nominal)) + "Z")
  const parsed = new Date(2 * nominal - campusNominal)
  return toCampusInput(parsed) === value && parsed <= now
    ? parsed.toISOString()
    : null
}

export function photoInputError(file: File) {
  if (
    !PHOTO_TYPES.some((type) => file.type === type) ||
    file.size === 0 ||
    file.size > MAX_PHOTO_BYTES
  ) {
    return "Choose a JPEG, PNG, or WebP photo up to 4 MiB."
  }
}

export function parseReportInput(data: FormData, now = new Date(), { photoFirstFound = false } = {}) {
  const read = (key: string) => {
    const value = data.get(key)
    return typeof value === "string" ? value.trim() : ""
  }
  const id = read("id")
  const revision = read("revision")
  const expectedRevision = revision ? positiveInteger(revision) : null
  const kind = read("kind")
  const photoFirst = photoFirstFound && kind === "Found" && !revision
  const title = photoFirst ? PHOTO_FIRST_TITLE : read("title")
  const summary = photoFirst ? PHOTO_FIRST_SUMMARY : read("summary")
  const details = photoFirst ? "" : read("details")
  const categoryId = photoFirst ? PHOTO_FIRST_CATEGORY : read("categoryId")
  const zoneId = photoFirst ? PHOTO_FIRST_ZONE : read("zoneId")
  const eventAt = photoFirst ? now.toISOString() : parseCampusTime(read("eventAt"), now)
  const upload = data.get("photo")
  const file =
    upload instanceof File && (upload.name || upload.size) ? upload : undefined
  const photoMode: PhotoMode = file
    ? "replace"
    : read("removePhoto") === "1"
      ? "remove"
      : "keep"
  const photoMatchingApproved =
    file || read("photoApprovalPresent") === "1"
      ? read("photoApproval") === JINA_EMBEDDING_VERSION
      : null
  const fields: NonNullable<ReportError["fields"]> = {}

  if (!isReportId(id)) fields.id = "Reload the form and try again."
  if (revision && expectedRevision === null)
    fields.revision = "Reload the form and try again."
  if (kind !== "Lost" && kind !== "Found") fields.kind = "Choose Lost or Found."
  if (!title || title.length > 90)
    fields.title = "Enter an item name up to 90 characters."
  else if (title.includes("\0"))
    fields.title = "Remove the invalid character from the item name."
  else if (contactPattern.test(title))
    fields.title = "Keep contact details out of the item name."
  if (!summary || summary.length > 240)
    fields.summary = "Enter a public summary up to 240 characters."
  else if (summary.includes("\0"))
    fields.summary = "Remove the invalid character from the public summary."
  else if (contactPattern.test(summary))
    fields.summary = "Keep contact details out of the public summary."
  if (details.length > 1200) fields.details = "Use up to 1,200 characters."
  else if (details.includes("\0"))
    fields.details = "Remove the invalid character from the private details."
  if (!isReportId(categoryId) || (kind === "Lost" && categoryId === PHOTO_FIRST_CATEGORY))
    fields.categoryId = "Choose a category."
  if (!isReportId(zoneId)) fields.zoneId = "Choose a campus zone."
  if (!eventAt)
    fields.eventAt = "Enter a valid campus date and time in the past."
  if (file) {
    const error = photoInputError(file)
    if (error) fields.photo = error
  }

  if (photoFirst && !fields.photo) {
    if (!file) fields.photo = "Add a photo of the found item."
    else if (!photoMatchingApproved) fields.photo = "Confirm this item-only photo can be used for matching."
  }

  if (
    Object.keys(fields).length ||
    !eventAt ||
    (kind !== "Lost" && kind !== "Found")
  ) {
    return {
      ok: false,
      error: { message: "Check the highlighted fields and try again.", fields },
    } as const
  }
  return {
    ok: true,
    value: {
      id,
      expectedRevision,
      kind,
      title,
      summary,
      details,
      categoryId,
      zoneId,
      eventAt,
      file,
      photoMode,
      photoMatchingApproved,
    },
  } as const
}

export function parseSearchInput(raw: SearchParams): ListingFilters {
  let invalid = false
  function read(key: string) {
    const value = raw[key]
    if (Array.isArray(value)) invalid = true
    return typeof value === "string" ? value.trim() : ""
  }

  const q = read("q")
  const kind = read("kind")
  const category = read("category")
  const zone = read("zone")
  const page = read("page")
  const pageNumber = page ? positiveInteger(page) : 1

  if (
    q.length > MAX_KEYWORD_LENGTH ||
    q.includes("\0") ||
    (kind && kind !== "Lost" && kind !== "Found") ||
    (category && !isReportId(category)) ||
    (zone && !isReportId(zone)) ||
    !pageNumber ||
    pageNumber > 100_000
  )
    invalid = true

  return {
    q: q.slice(0, MAX_KEYWORD_LENGTH),
    kind: kind === "Lost" || kind === "Found" ? kind : "",
    category: isReportId(category) ? category : "",
    zone: isReportId(zone) ? zone : "",
    page: pageNumber && pageNumber <= 100_000 ? pageNumber : 1,
    invalid,
  }
}
