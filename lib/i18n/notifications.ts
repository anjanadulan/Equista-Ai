import type { Translator } from "./messages.ts"
import type { ThanksPreset } from "../community/model.ts"

const notificationKeys = {
  claim_approved: "claimApproved",
  claim_approved_wait: "claimApprovedWait",
  claim_revoked: "claimRevoked",
  claim_rejected: "claimRejected",
  claim_withdrawn: "claimWithdrawn",
  claim_contested: "claimContested",
  handover_incomplete: "handoverIncomplete",
  item_ready: "itemReady",
  item_wanted: "itemWanted",
  report_held: "reportHeld",
  report_hidden: "reportHidden",
  report_restored: "reportRestored",
  report_retention_reminder: "reportRetentionReminder",
  tag_found: "tagFound",
} as const

/** What happened, what to do about it, and the label of the link that does it. */
export function inboxCopy(
  { t }: Translator,
  entry: {
    kind: string
    title: string
    body: string | null
    href: string | null
    preset: ThanksPreset | null
  }
) {
  const link = entry.href ?? ""
  let key: keyof typeof notificationKeys | null = null
  if (Object.hasOwn(notificationKeys, entry.kind))
    key = entry.kind as keyof typeof notificationKeys
  if (key) {
    const message = notificationKeys[key]
    return {
      title: t(`inbox.events.${message}.title`),
      body: t(`inbox.events.${message}.body`),
      action: t(`inbox.events.${message}.action`),
    }
  }
  if (entry.kind === "claim_submitted") {
    const target = link.startsWith("/workspace/review/")
      ? "reviewClaim"
      : "foundClaim"
    return {
      title: t(`inbox.events.${target}.title`),
      body: t(`inbox.events.${target}.body`),
      action: t(`inbox.events.${target}.action`),
    }
  }
  if (entry.kind === "handover_completed") {
    const target = link.startsWith("/workspace/reports/")
      ? "reportedItemReturned"
      : "handoverCompleted"
    return {
      title: t(`inbox.events.${target}.title`),
      body: t(`inbox.events.${target}.body`),
      action: t(`inbox.events.${target}.action`),
    }
  }
  if (entry.kind === "match") {
    return {
      title: entry.title,
      body: t("inbox.events.possibleMatch"),
      action: t("inbox.openSuggestion"),
    }
  }
  if (entry.kind === "return_thanks") {
    return {
      title: t("inbox.events.privateThanks"),
      body: entry.preset ? t(`inbox.thanks.${entry.preset}`) : entry.body,
      action: t("inbox.open"),
    }
  }
  return { title: entry.title, body: entry.body, action: t("inbox.open") }
}
