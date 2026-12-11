import "server-only"

import { getDatabase } from "@/lib/db"
import type { PushSubscriptionInput } from "./validation"

export type SaveResult = "saved" | "limit" | "unavailable"

export async function saveSubscription(
  profileId: string,
  subscription: PushSubscriptionInput
): Promise<SaveResult> {
  const [row] = await getDatabase()`
    SELECT equista.save_push_subscription(
      ${profileId}, ${subscription.endpoint}, ${subscription.p256dh}, ${subscription.auth}
    ) AS result
  `
  return row.result as SaveResult
}

export async function removeSubscription(profileId: string, endpoint: string) {
  const [row] = await getDatabase()`
    SELECT equista.delete_push_subscription(${profileId}, ${endpoint}) AS removed
  `
  return row.removed === true
}
