import "server-only"

import { deleteSubscriptionRow, saveSubscriptionRow, type SaveResult } from "./repository"
import type { PushSubscriptionInput } from "./validation"

export type { SaveResult }

export async function saveSubscription(
  profileId: string,
  subscription: PushSubscriptionInput
): Promise<SaveResult> {
  return saveSubscriptionRow(profileId, subscription)
}

export async function removeSubscription(profileId: string, endpoint: string) {
  return deleteSubscriptionRow(profileId, endpoint)
}
