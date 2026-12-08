import "server-only"

import { consumeRateLimitBucket } from "@/lib/platform/repository"
import {
  RATE_LIMIT_POLICIES,
  rateLimitBucket,
  retryAfterSeconds,
} from "@/lib/rate-limit-policy"
import type { RateLimitAction } from "@/lib/rate-limit-policy"

export type RateLimitResult =
  { ok: true } | { ok: false; retryAfterSeconds: number }

// Checks every rule for the action in order and counts the attempt in each window.
// Fails open: if the database call throws, the action proceeds and a warning is logged.
// The limiter must never block the app because of its own failure. Only the error code is
// logged, never the actor id or the message text.
export async function consumeRateLimit(
  actorId: string,
  action: RateLimitAction
): Promise<RateLimitResult> {
  const now = Date.now()
  try {
    for (const rule of RATE_LIMIT_POLICIES[action]) {
      const bucket = rateLimitBucket(action, rule)
      const ok = await consumeRateLimitBucket(actorId, bucket, rule.limit, rule.seconds)
      if (!ok)
        return {
          ok: false,
          retryAfterSeconds: retryAfterSeconds(rule.seconds, now),
        }
    }
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? String(error.code)
        : "unknown"
    console.warn(`Rate limit check skipped for ${action} (${code}).`)
  }
  return { ok: true }
}
