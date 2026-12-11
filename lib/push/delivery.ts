// Type-only imports keep this module free of runtime relative imports. The server
// wrapper injects sendWebPush, so tests can load this file directly.
import type { PushConfig } from "./config"
import type { PushResult } from "./web-push"

export const PUSH_INBOX_PATH = "/workspace/inbox"

export type PushLease = {
  notificationId: string
  subscriptionId: string
  leaseToken: string
  endpoint: string
  p256dh: string
  auth: string
  title: string
}

export type PushCounts = {
  enabled: boolean
  sent: number
  retry: number
  failed: number
  gone: number
  lost: number
}

export type PushSender = (
  subscription: { endpoint: string; p256dh: string; auth: string },
  payload: string,
  config: PushConfig
) => Promise<PushResult>

// The payload is the fixed notification title and the inbox path. It never includes
// body text, evidence, names, addresses or report details.
export function buildPushPayload(title: string) {
  return JSON.stringify({
    title: title.trim().slice(0, 80) || "EquistaAI",
    url: PUSH_INBOX_PATH,
  })
}

export async function runPushDeliveries({
  config,
  lease,
  finish,
  send,
}: {
  config: PushConfig
  lease: () => Promise<PushLease[]>
  finish: (item: PushLease, result: PushResult) => Promise<boolean>
  send: PushSender
}): Promise<PushCounts> {
  const counts: PushCounts = { enabled: true, sent: 0, retry: 0, failed: 0, gone: 0, lost: 0 }
  const leases = await lease()

  const settled = await Promise.allSettled(
    leases.map(async (item) => {
      let result: PushResult
      try {
        result = await send(
          { endpoint: item.endpoint, p256dh: item.p256dh, auth: item.auth },
          buildPushPayload(item.title),
          config
        )
      } catch {
        result = "retry"
      }
      const finished = await finish(item, result)
      return finished ? result : "lost"
    })
  )

  for (const outcome of settled) {
    if (outcome.status === "rejected") counts.lost += 1
    else if (outcome.value === "lost") counts.lost += 1
    else counts[outcome.value] += 1
  }
  return counts
}
