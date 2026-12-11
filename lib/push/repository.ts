import "server-only"

import { getDatabase } from "@/lib/db"

export type SaveResult = "saved" | "limit" | "unavailable"

export async function saveSubscriptionRow(
  profileId: string,
  subscription: { endpoint: string; p256dh: string; auth: string }
): Promise<SaveResult> {
  const [row] = await getDatabase()`
    SELECT equista.save_push_subscription(
      ${profileId}, ${subscription.endpoint}, ${subscription.p256dh}, ${subscription.auth}
    ) AS result
  `
  return row.result as SaveResult
}

export async function deleteSubscriptionRow(profileId: string, endpoint: string) {
  const [row] = await getDatabase()`
    SELECT equista.delete_push_subscription(${profileId}, ${endpoint}) AS removed
  `
  return row.removed === true
}
