import "server-only"

import {
  finishNotificationPush,
  leasePushDeliveries,
} from "@/lib/notifications/repository"
import { pushConfigFromEnv } from "@/lib/push/config"
import { runPushDeliveries, type PushLease } from "@/lib/push/delivery"
import { sendWebPush, type PushResult } from "@/lib/push/web-push"

// No-op unless VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are all set.
// Leases happen only after configuration is confirmed, so pending rows wait for setup.
export async function deliverNotificationPushes() {
  const config = pushConfigFromEnv(process.env)
  if (!config) return { enabled: false, sent: 0, retry: 0, failed: 0, gone: 0, lost: 0 }

  return runPushDeliveries({
    config,
    send: sendWebPush,
    lease: async () => {
      const rows = await leasePushDeliveries()
      return rows.map(
        (row): PushLease => ({
          notificationId: row.out_notification_id,
          subscriptionId: row.out_subscription_id,
          leaseToken: row.out_lease_token,
          endpoint: row.out_endpoint,
          p256dh: row.out_p256dh,
          auth: row.out_auth,
          title: row.out_title,
        })
      )
    },
    finish: async (item, result: PushResult) =>
      finishNotificationPush(item.notificationId, item.subscriptionId, item.leaseToken, result),
  })
}
