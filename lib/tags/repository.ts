import "server-only"

import { randomUUID } from "node:crypto"
import { getDatabase } from "@/lib/db"
import { listingCheck } from "@/lib/reports/repository"
import { deriveTagCode, hashTagCode } from "./code"

export type OwnedTag = {
  id: string
  label: string
  categoryName: string
  note: string
  active: boolean
  wasFound: boolean
  listingId: string | null
}

export type TagActionState = {
  /** The error is about the label, so it is shown there. */
  onLabel?: boolean
  error?: string
  saved?: boolean
  reportId?: string
}

export const tagsPath = "/workspace/tags"

function tagSecret() {
  const configured = process.env.TAG_CODE_SECRET ?? ""
  if (!/^[A-Za-z0-9_-]{43}$/.test(configured)) {
    throw new Error("TAG_CODE_SECRET must be a base64url-encoded 32-byte key.")
  }
  return Buffer.from(configured, "base64url")
}

export function tagScanUrl(code: string) {
  const origin = new URL(process.env.APP_ORIGIN ?? "")
  const local = process.env.NODE_ENV !== "production" &&
    origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
  if ((!local && origin.protocol !== "https:") || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) {
    throw new Error("APP_ORIGIN must be an HTTPS origin.")
  }
  const url = new URL("/t/" + code, origin).href
  if (new TextEncoder().encode(url).length > 106)
    throw new Error("APP_ORIGIN is too long for a printable tag.")
  return url
}

export async function registerTag(
  actorId: string,
  input: { label: string; categoryId: string; note: string } | { replaces: string }
) {
  const id = randomUUID()
  const code = deriveTagCode(id, tagSecret())
  tagScanUrl(code)
  const replace = "replaces" in input
  const [row] = await getDatabase()`
    SELECT equista.register_item_tag(
      ${actorId}, ${id}, ${hashTagCode(code)}, ${replace ? null : input.label},
      ${replace ? null : input.categoryId}, ${replace ? null : input.note},
      ${replace ? input.replaces : null}
    ) AS result
  `
  return { id, result: row.result as string }
}

export async function deactivateTag(actorId: string, id: string) {
  const [row] = await getDatabase()`
    SELECT equista.deactivate_item_tag(${actorId}, ${id}) AS ok
  `
  return row.ok === true
}

export async function listOwnedTags(actorId: string) {
  const rows = await getDatabase()`
    SELECT tag.id, tag.label, category.name AS "categoryName", tag.private_note AS note,
      tag.deactivated_at IS NULL AS active, latest.report_id IS NOT NULL AS "wasFound",
      CASE WHEN latest.status = 'Open' AND NOT latest.hidden THEN latest.report_id END AS "listingId"
    FROM equista.item_tags tag
    JOIN equista.categories category ON category.id = tag.category_id
    LEFT JOIN LATERAL (
      SELECT link.report_id, report.status, report.hidden
      FROM equista.item_tag_found_reports link
      JOIN equista.reports report ON report.id = link.report_id
      WHERE link.tag_id = tag.id ORDER BY link.created_at DESC, link.report_id LIMIT 1
    ) AS latest ON true
    WHERE tag.owner_id = ${actorId}
    ORDER BY tag.created_at DESC, tag.id
  `
  return rows as OwnedTag[]
}

export async function getPrintableTag(actorId: string, id: string) {
  const [row] = await getDatabase()`
    SELECT code_hash FROM equista.item_tags
    WHERE id = ${id} AND owner_id = ${actorId} AND deactivated_at IS NULL
  `
  if (!row) return null
  const code = deriveTagCode(id, tagSecret())
  if (hashTagCode(code) !== row.code_hash) return null
  return { code, url: tagScanUrl(code) }
}

export async function scanTag(actorId: string, code: string) {
  const [row] = await getDatabase()`
    SELECT label, category_name AS "categoryName"
    FROM equista.scan_item_tag(${actorId}, ${hashTagCode(code)})
  `
  return (row as { label: string; categoryName: string } | undefined) ?? null
}

export async function isTagActive(code: string) {
  const [row] = await getDatabase()`
    SELECT EXISTS (
      SELECT 1 FROM equista.item_tags tag
      JOIN equista.profiles owner ON owner.id = tag.owner_id AND owner.deleted_at IS NULL
      WHERE tag.code_hash = ${hashTagCode(code)} AND tag.deactivated_at IS NULL
    ) AS active
  `
  return row.active === true
}

export async function reportTagFound(
  actorId: string,
  code: string,
  input: { zoneId: string; eventAt: string; custody: "desk" | "finder"; message: string }
) {
  // The public text is the label its owner chose. Everything the finder writes stays private.
  const label = (await scanTag(actorId, code))?.label ?? ""
  const check = listingCheck({ title: label, summary: "" })
  const [row] = await getDatabase()`
    WITH saved AS MATERIALIZED (
      SELECT result, report_id FROM equista.report_item_tag_found(
        ${actorId}, ${hashTagCode(code)}, ${input.zoneId}, ${input.eventAt}, ${input.custody}, ${input.message}
      )
    )
    SELECT result, report_id AS "reportId",
      CASE WHEN result = 'saved' THEN equista.record_listing_check(report_id, 1, ${check}::jsonb) END AS checked
    FROM saved
  `
  return { ...row, label } as { result: string; reportId: string | null; label: string }
}
