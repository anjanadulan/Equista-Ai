import type { Translator } from "./messages.ts"
import type { ThanksPreset } from "../community/model.ts"

const notificationKeys = {
  claim_approved: "claimApproved",
  claim_revoked: "claimRevoked",
  claim_rejected: "claimRejected",
  claim_withdrawn: "claimWithdrawn",
  handover_incomplete: "handoverIncomplete",
  report_hidden: "reportHidden",
  report_restored: "reportRestored",
  report_retention_reminder: "reportRetentionReminder",
  tag_found: "tagFound",
} as const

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
    }
  }
  if (entry.kind === "claim_submitted") {
    const target = link.startsWith("/workspace/review/")
      ? "reviewClaim"
      : "foundClaim"
    return {
      title: t(`inbox.events.${target}.title`),
      body: t(`inbox.events.${target}.body`),
    }
  }
  if (entry.kind === "handover_completed") {
    const target = link.startsWith("/workspace/reports/")
      ? "reportedItemReturned"
      : "handoverCompleted"
    return {
      title: t(`inbox.events.${target}.title`),
      body: t(`inbox.events.${target}.body`),
    }
  }
  if (entry.kind === "match") {
    return { title: entry.title, body: t("inbox.events.possibleMatch") }
  }
  if (entry.kind === "return_thanks") {
    return {
      title: t("inbox.events.privateThanks"),
      body: entry.preset ? t(`inbox.thanks.${entry.preset}`) : entry.body,
    }
  }
  return { title: entry.title, body: entry.body }
}
