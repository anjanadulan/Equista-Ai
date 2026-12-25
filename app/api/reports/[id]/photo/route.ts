import { readViewer } from "@/lib/auth/viewer"
import { getReportPhotoAccess } from "@/lib/ownership/repository"
import { getReportPhoto, photoSigningSecret } from "@/lib/reports/blob"
import { issuePhotoGrant, verifyPhotoGrant } from "@/lib/reports/photo-grant"
import { blurredPreview } from "@/lib/reports/photo-preview"
import { isReportId, positiveInteger } from "@/lib/reports/validation"

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
}

function unavailable(status = 404) {
  return new Response(null, { status, headers: privateHeaders })
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const query = new URL(request.url).searchParams
  const revision = positiveInteger(query.get("revision"))
  if (!isReportId(id) || !revision) return unavailable()
  const { viewer } = await readViewer()
  if (!viewer) return unavailable()

  const grant = query.get("grant")
  const photo = await getReportPhotoAccess(viewer.id, id, revision, {
    opened: grant !== null,
  })
  if (!photo) return unavailable()
  const secret = photoSigningSecret()
  if (!secret) return unavailable(503)

  const scope = {
    viewerId: viewer.id,
    reportId: id,
    revision,
    variant: photo.variant,
  }
  if (grant === null) {
    const redirectQuery = new URLSearchParams({
      revision: String(revision),
      grant: issuePhotoGrant(scope, secret),
    })
    return new Response(null, {
      status: 307,
      headers: {
        ...privateHeaders,
        Location: "/api/reports/" + id + "/photo?" + redirectQuery,
      },
    })
  }
  if (!verifyPhotoGrant(grant, scope, secret)) return unavailable()

  try {
    const blob = await getReportPhoto(photo.objectKey)
    if (blob?.statusCode !== 200 || !blob.stream) return unavailable()
    if (photo.variant === "clear")
      return new Response(blob.stream, {
        headers: { ...privateHeaders, "Content-Type": photo.contentType },
      })
    const preview = await blurredPreview(
      Buffer.from(await new Response(blob.stream).arrayBuffer())
    )
    return new Response(new Uint8Array(preview), {
      headers: { ...privateHeaders, "Content-Type": "image/webp" },
    })
  } catch {
    return unavailable(503)
  }
}
