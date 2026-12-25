import { createHmac, timingSafeEqual } from "node:crypto"

type PhotoScope = {
  viewerId: string
  reportId: string
  revision: number
  /** A grant for the blurred preview never opens the clear photo. */
  variant: "clear" | "preview"
}

function signature(scope: PhotoScope, expires: string, secret: string) {
  return createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "equista-report-photo-v2",
        scope.viewerId,
        scope.reportId,
        scope.revision,
        scope.variant,
        expires,
      ])
    )
    .digest("base64url")
}

export function issuePhotoGrant(
  scope: PhotoScope,
  secret: string,
  now = Date.now()
) {
  const expires = String(now + 5 * 60_000)
  return expires + "." + signature(scope, expires, secret)
}

export function verifyPhotoGrant(
  grant: string,
  scope: PhotoScope,
  secret: string,
  now = Date.now()
) {
  const match = /^(\d{1,16})\.([\w-]{43})$/.exec(grant)
  if (!match || Number(match[1]) <= now) return false
  return timingSafeEqual(
    Buffer.from(match[2]),
    Buffer.from(signature(scope, match[1], secret))
  )
}
