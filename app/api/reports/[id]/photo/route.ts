import { readViewer } from "@/lib/auth/viewer"
import { getMatchedCurrentPhoto } from "@/lib/matching/repository"
import { getReportPhoto, photoSigningSecret } from "@/lib/reports/blob"
import { issuePhotoGrant, verifyPhotoGrant } from "@/lib/reports/photo-grant"
import { getOwnedCurrentPhoto } from "@/lib/reports/repository"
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

  const photo =
    (await getOwnedCurrentPhoto(viewer.id, id, revision)) ??
    (await getMatchedCurrentPhoto(viewer.id, id, revision))
  if (!photo) return unavailable()
  const secret = photoSigningSecret()
  if (!secret) return unavailable(503)

  const scope = { ownerId: viewer.id, reportId: id, revision }
  const grant = query.get("grant")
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
    return new Response(blob.stream, {
      headers: { ...privateHeaders, "Content-Type": photo.contentType },
    })
  } catch {
    return unavailable(503)
  }
}
