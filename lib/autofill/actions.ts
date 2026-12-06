"use server"

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto"

import { readViewer } from "@/lib/auth/viewer"
import { getDatabase } from "@/lib/db"
import { consumeRateLimit } from "@/lib/rate-limit"
import { rateLimitMessage } from "@/lib/rate-limit-policy"
import { isReportId } from "@/lib/reports/validation"
import type { AutofillOutcome, AutofillSuggestion } from "./model"
import { suggestPhotoDetails } from "./provider"

const fallback =
  "Photo suggestions are unavailable right now. You can still fill in the report."
const tokenLifetime = 24 * 60 * 60 * 1000

function sign(key: string, actor: string, id: string, expires: string) {
  return createHmac("sha256", key)
    .update(`equista:report-autofill:v1:${actor}:${id}:${expires}`)
    .digest("hex")
}

export async function suggestReportDetails(
  data: FormData
): Promise<
  | { ok: true; suggestion: AutofillSuggestion; receipt: string | null }
  | { ok: false; message: string }
> {
  const started = performance.now()
  const fail = (outcome: string, message = fallback) => {
    console.info("report_autofill", {
      outcome,
      durationMs: Math.round(performance.now() - started),
    })
    return { ok: false as const, message }
  }
  try {
    const { viewer } = await readViewer()
    const file = data.get("photo")
    if (
      !viewer ||
      !(file instanceof File) ||
      data.get("itemOnlyConsent") !== "yes"
    )
      return fail("unavailable")
    const apiKey = process.env.OPENAI_API_KEY?.trim()
    if (!apiKey) return fail("unconfigured")
    const limit = await consumeRateLimit(viewer.id, "report_autofill")
    if (!limit.ok)
      return fail("rate_limited", rateLimitMessage(limit.retryAfterSeconds))

    const sql = getDatabase()
    const categories = (await sql`
      SELECT id, name FROM equista.categories WHERE retired_at IS NULL ORDER BY name, id
    `) as { id: string; name: string }[]
    const result = await suggestPhotoDetails(file, categories, {
      apiKey,
      model: process.env.OPENAI_VISION_MODEL,
    })
    if (result.code === "sensitive")
      return {
        ok: false,
        message:
          "Retake the photo with only the item in view. Keep faces, identity cards, documents and screens with personal information out of the photo.",
      }
    if (result.code === "invalid_photo")
      return {
        ok: false,
        message:
          "Choose a valid still JPEG, PNG or WebP photo up to 4 MiB and 20 megapixels, or enter details yourself.",
      }
    if (result.code !== "suggested") return { ok: false, message: fallback }

    const id = randomUUID()
    const expires = String(Date.now() + tokenLifetime)
    let receipt: string | null = null
    try {
      await sql`INSERT INTO equista.report_autofill_outcomes (id) VALUES (${id})`
      receipt = [id, expires, sign(apiKey, viewer.id, id, expires)].join(".")
    } catch {
      console.info("report_autofill", {
        outcome: "metrics_unavailable",
        durationMs: Math.round(performance.now() - started),
      })
    }
    return { ok: true, suggestion: result.suggestion, receipt }
  } catch {
    return fail("unavailable")
  }
}

export async function recordAutofillOutcome(
  receipt: string,
  outcome: AutofillOutcome
) {
  if (
    typeof receipt !== "string" ||
    receipt.length > 116 ||
    (outcome !== "accepted-unchanged" &&
      outcome !== "edited" &&
      outcome !== "rejected")
  )
    return
  const [id, expires, mac, extra] = receipt.split(".")
  if (
    extra !== undefined ||
    !isReportId(id) ||
    !/^\d{13}$/.test(expires) ||
    Number(expires) < Date.now() ||
    !/^[0-9a-f]{64}$/.test(mac)
  )
    return
  const started = performance.now()
  try {
    const { viewer } = await readViewer()
    const apiKey = process.env.OPENAI_API_KEY?.trim()
    if (!viewer || !apiKey) return
    const expected = sign(apiKey, viewer.id, id, expires)
    if (!timingSafeEqual(Buffer.from(mac, "hex"), Buffer.from(expected, "hex")))
      return
    const sql = getDatabase()
    await sql`
      UPDATE equista.report_autofill_outcomes SET outcome = ${outcome}
      WHERE id = ${id} AND outcome IS NULL
    `
  } catch {
    console.info("report_autofill", {
      outcome: "metrics_unavailable",
      durationMs: Math.round(performance.now() - started),
    })
  }
}
