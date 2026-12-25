// Pure policy data and messages. Kept free of `server-only` so tests can import it directly.
// The database-backed limiter lives in lib/rate-limit.ts.

import type { Translator } from "./i18n/messages.ts"

export type RateLimitRule = { limit: number; seconds: number }

export const RATE_LIMIT_POLICIES = {
  report_create: [{ limit: 10, seconds: 3600 }],
  report_update: [{ limit: 30, seconds: 3600 }],
  photo_upload: [{ limit: 20, seconds: 3600 }],
  photo_search: [{ limit: 10, seconds: 3600 }],
  photo_assist: [{ limit: 20, seconds: 3600 }],
  claim_submit: [
    { limit: 5, seconds: 3600 },
    { limit: 15, seconds: 86400 },
  ],
  claim_withdraw: [{ limit: 10, seconds: 3600 }],
  ownership_details: [{ limit: 30, seconds: 3600 }],
  return_thanks: [{ limit: 10, seconds: 3600 }],
  watch_save: [{ limit: 20, seconds: 3600 }],
  // Generous on purpose: staff decisions must not be blocked during a busy review.
  staff_decision: [{ limit: 120, seconds: 3600 }],
  tag_create: [{ limit: 20, seconds: 86400 }],
  tag_found_report: [{ limit: 10, seconds: 3600 }],
  desk_custody: [{ limit: 120, seconds: 3600 }],
  handover_regenerate: [{ limit: 15, seconds: 3600 }],
  analytics_export: [{ limit: 20, seconds: 3600 }],
  data_export: [{ limit: 3, seconds: 3600 }],
} satisfies Record<string, readonly RateLimitRule[]>

export type RateLimitAction = keyof typeof RATE_LIMIT_POLICIES

export function rateLimitBucket(action: RateLimitAction, rule: RateLimitRule) {
  return `${action}:${rule.seconds}`
}

// Windows are aligned to 2000-01-01 UTC in SQL (date_bin). That origin is a multiple of
// one day in epoch seconds, so the same alignment can be computed here for Retry-After.
export function retryAfterSeconds(seconds: number, nowMs: number) {
  const elapsed = Math.floor(nowMs / 1000) % seconds
  return Math.max(1, seconds - elapsed)
}

export function rateLimitMessage(retryAfter: number, t?: Translator["t"]) {
  const minutes = Math.max(1, Math.ceil(retryAfter / 60))
  if (t) return t("errors.rateLimited", { count: minutes })
  return `You've done that a lot recently. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`
}
