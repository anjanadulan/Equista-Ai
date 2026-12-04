"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireViewer } from "@/lib/auth/viewer"
import { getDatabase } from "@/lib/db"
import { consumeRateLimit } from "@/lib/rate-limit"
import { isReportId } from "@/lib/reports/validation"
import { isThanksPreset } from "./model"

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
  const [row] =
    await getDatabase()`SELECT equista.send_return_thanks(${actor.id},${claim},${preset}) AS saved`
  if (!row.saved) redirect(route + "?thanks=unavailable")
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
export async function saveWatch(form: FormData) {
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
    redirect(inbox + "?watch=invalid#campus-watch")
  const limit = await consumeRateLimit(actor.id, "watch_save")
  if (!limit.ok) redirect(inbox + "?watch=invalid#campus-watch")
  const [row] =
    await getDatabase()`SELECT equista.save_campus_watch(${actor.id},${category},${zone},${from},${to}) AS saved`
  if (!row.saved) redirect(inbox + "?watch=invalid#campus-watch")
  revalidatePath(inbox)
  redirect(
    inbox + (category || zone ? "?watch=saved" : "?watch=off") + "#campus-watch"
  )
}
export async function stopWatch() {
  const actor = await requireViewer(inbox, "Reporter")
  const limit = await consumeRateLimit(actor.id, "watch_save")
  if (!limit.ok) redirect(inbox + "?watch=invalid#campus-watch")
  await getDatabase()`SELECT equista.save_campus_watch(${actor.id},NULL,NULL,NULL,NULL)`
  revalidatePath(inbox)
  redirect(inbox + "?watch=off#campus-watch")
}
export async function dismissWatch(id: string) {
  const actor = await requireViewer(inbox, "Reporter")
  if (isReportId(id))
    await getDatabase()`SELECT equista.dismiss_watch_suggestion(${actor.id},${id})`
  revalidatePath(inbox)
  redirect(inbox + "#campus-watch")
}
