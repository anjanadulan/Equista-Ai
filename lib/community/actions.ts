"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireViewer } from "@/lib/auth/viewer"
import { consumeRateLimit } from "@/lib/rate-limit"
import { isReportId } from "@/lib/reports/validation"
import { isThanksPreset } from "./model"
import {
  clearCampusWatch,
  dismissWatchSuggestion,
  saveCampusWatch,
  sendReturnThanks,
} from "./repository"

const inbox = "/workspace/inbox"
export async function sendThanks(claim: string, form: FormData) {
  const route = isReportId(claim) ? "/workspace/claims/" + claim : "/workspace/claims"
  const actor = await requireViewer(route, "Reporter")
  const preset = form.get("preset")
  if (!isReportId(claim) || !isThanksPreset(preset))
    redirect(route + "?thanks=unavailable")
  // Rate-limited attempts reuse the existing "unavailable" notice: these actions redirect and have no message channel.
  const limit = await consumeRateLimit(actor.id, "return_thanks")
  if (!limit.ok) redirect(route + "?thanks=unavailable")
  const saved = await sendReturnThanks(actor.id, claim, preset)
  if (!saved) redirect(route + "?thanks=unavailable")
  revalidatePath(route)
  revalidatePath(inbox)
  redirect(route + "#private-thanks")
}

function topic(form: FormData, key: string) {
  const raw = form.get(key)
  return raw === "" ? null : isReportId(raw) ? raw : false
}
function hour(form: FormData, key: string) {
  const raw = form.get(key)
  return raw === ""
    ? null
    : typeof raw === "string" && /^(?:[0-9]|1[0-9]|2[0-3])$/.test(raw)
      ? Number(raw)
      : false
}
function finishWatch(status: "saved" | "off" | "invalid", returnResult: boolean) {
  if (returnResult) return status
  redirect(inbox + "?watch=" + status + "#campus-watch")
}

export async function saveWatch(form: FormData, returnResult = false) {
  const actor = await requireViewer(inbox, "Reporter")
  const category = topic(form, "category"),
    zone = topic(form, "zone")
  const from = hour(form, "quietFrom"),
    to = hour(form, "quietTo")
  if (
    category === false ||
    zone === false ||
    from === false ||
    to === false ||
    (from === null) !== (to === null) ||
    (from !== null && from === to)
  )
    return finishWatch("invalid", returnResult)
  const limit = await consumeRateLimit(actor.id, "watch_save")
  if (!limit.ok) return finishWatch("invalid", returnResult)
  const saved = await saveCampusWatch(actor.id, category, zone, from, to)
  if (!saved) return finishWatch("invalid", returnResult)
  revalidatePath(inbox)
  return finishWatch(category || zone ? "saved" : "off", returnResult)
}
export async function stopWatch(returnResult = false) {
  const actor = await requireViewer(inbox, "Reporter")
  const limit = await consumeRateLimit(actor.id, "watch_save")
  if (!limit.ok) return finishWatch("invalid", returnResult)
  const cleared = await clearCampusWatch(actor.id)
  if (returnResult && !cleared) return "invalid"
  revalidatePath(inbox)
  return finishWatch("off", returnResult)
}
export async function dismissWatch(id: string, returnResult = false) {
  const actor = await requireViewer(inbox, "Reporter")
  const dismissed = isReportId(id) && await dismissWatchSuggestion(actor.id, id)
  revalidatePath(inbox)
  if (returnResult) return dismissed
  redirect(inbox + "#campus-watch")
}
