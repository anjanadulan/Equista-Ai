import "server-only"

import { after } from "next/server"

import { checkListing, type ListingReason } from "@/lib/language/listing-rules"
import { flagListing } from "./repository"

const ENDPOINT = "https://api.openai.com/v1/moderations"
const TIMEOUT_MS = 3_000

/** OpenAI's categories in the words we show to staff. */
function reasonFor(category: string): ListingReason {
  if (category.startsWith("sexual")) return "sexual"
  if (/^violence|threatening$|^illicit\/violent$/.test(category)) return "threat"
  return /^(?:harassment|hate)$/.test(category) ? "insult" : "other"
}

/** What OpenAI's moderation model finds in the public text. Null when it finds nothing or fails. */
export async function secondOpinion(
  key: string,
  { title, summary }: { title: string; summary: string },
  request: typeof fetch = fetch
): Promise<{ version: string; reasons: ListingReason[] } | null> {
  try {
    const response = await request(ENDPOINT, {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "omni-moderation-latest", input: title + "\n" + summary }),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(String(response.status))
    const { model, results } = await response.json()
    const { flagged, categories } = results[0]
    if (flagged !== true) return null
    const reasons = Object.keys(categories).filter((name) => categories[name] === true).map(reasonFor)
    return {
      version: String(model).toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 60),
      reasons: reasons.length ? [...new Set(reasons)] : ["other"],
    }
  } catch {
    console.warn(JSON.stringify({ event: "listing_second_opinion_failed" }))
    return null
  }
}

/**
 * Asks after the response is sent, so nobody waits for it. Only for text our rules passed: a
 * listing with a possible name or number in it never leaves our server.
 */
export function kickSecondOpinion(
  id: string,
  revision: number | null,
  text: { title: string; summary: string }
) {
  const key = process.env.OPENAI_API_KEY?.trim()
  if (!key || revision === null || checkListing(text).outcome !== "clear") return
  const ask = async () => {
    const opinion = await secondOpinion(key, text)
    if (opinion) await flagListing(id, revision, opinion.version, opinion.reasons)
  }
  try {
    after(() => ask().catch(() => {}))
  } catch {
    void ask().catch(() => {})
  }
}
