import { createHmac, timingSafeEqual } from "node:crypto"

type PhotoScope = { ownerId: string; reportId: string; revision: number }

function signature(scope: PhotoScope, expires: string, secret: string) {
  return createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "equista-report-photo-v1",
        scope.ownerId,
        scope.reportId,
        scope.revision,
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
